import io
import tempfile
from datetime import timedelta
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlparse

import requests
from cryptography.fernet import Fernet
from django.contrib.auth.models import User
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import CommandError, call_command
from django.test import TestCase, override_settings
from django.utils import timezone
from PIL import Image
from rest_framework.exceptions import APIException, ValidationError
from rest_framework.test import APIClient

from .ai import generate_suggestions, resolve_attributes
from .assets import add_asset
from .etsy import EtsyClient, EtsyError, decrypt, encrypt, request_json
from .jobs import process_next_job
from .models import EtsyConnection, ListingDraft, OAuthAttempt, ListingAIUsage
from .validation import validate_properties

KEY = Fernet.generate_key().decode()
ETSY_SETTINGS = dict(ETSY_API_KEY='test-key', ETSY_SHARED_SECRET='test-secret', ETSY_TOKEN_ENCRYPTION_KEY=KEY,
                     ETSY_REDIRECT_URI='http://testserver/api/commerce/etsy/callback/', DEBUG=True,
                     GOOGLE_GEMINI_API_KEY='test-ai', ETSY_PRIVATE_BUCKET_NAME='')
DETAILS = {'title': 'Botanical printable art', 'description': 'Digital download. One PNG file. No physical item.',
           'price': '4.50', 'quantity': 999, 'taxonomy_id': 7, 'who_made': 'i_did', 'when_made': '2020_2026',
           'tags': ['printable art'], 'materials': ['PNG'], 'properties': [], 'should_auto_renew': False, 'is_supply': False}


def image_upload(name='design.png', color='green'):
    output = io.BytesIO()
    Image.new('RGBA', (100, 100), color).save(output, 'PNG')
    return SimpleUploadedFile(name, output.getvalue(), content_type='image/png')


@override_settings(**ETSY_SETTINGS)
class CommerceTests(TestCase):
    def setUp(self):
        cache.clear()
        self.tmp = tempfile.TemporaryDirectory()
        self.storage_override = override_settings(STORAGES={'commerce': {'BACKEND': 'django.core.files.storage.FileSystemStorage', 'OPTIONS': {'location': self.tmp.name}}})
        self.storage_override.enable()
        self.addCleanup(self.tmp.cleanup)
        self.addCleanup(self.storage_override.disable)
        self.user = User.objects.create_user('seller', password='test-password')
        self.other = User.objects.create_user('other', password='test-password')
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        self.connection = EtsyConnection.objects.create(user=self.user, shop_id=100, etsy_user_id=10, shop_name='TestShop', currency='USD',
            access_token=encrypt('10.access'), refresh_token=encrypt('10.refresh'), expires_at=timezone.now() + timedelta(hours=1))
        self.draft = ListingDraft.objects.create(user=self.user, title=DETAILS['title'], details=DETAILS.copy(), currency='USD', rights_confirmed=True, video_enabled=False)
        self.url = f'/api/commerce/listings/{self.draft.pk}/'
        self.nodes = patch('apps.commerce.validation.taxonomy_nodes', return_value=[{'id': 7, 'name': 'Art > Prints'}])
        self.properties = patch('apps.commerce.validation.taxonomy_properties', return_value=[])
        self.ai_nodes = patch('apps.commerce.ai.taxonomy_nodes', return_value=[{'id': 7, 'name': 'Art > Prints'}])
        self.ai_nodes.start()
        self.addCleanup(self.ai_nodes.stop)
        self.nodes.start()
        self.properties.start()
        self.addCleanup(self.nodes.stop)
        self.addCleanup(self.properties.stop)

    def product_assets(self):
        self.digital = add_asset(self.draft, image_upload(), 'digital')
        self.photo = add_asset(self.draft, image_upload('photo.png'), 'image')
        self.reference = add_asset(self.draft, image_upload('reference.png'), 'reference')

    def test_listing_thumbnail_follows_gallery_order_and_excludes_product_files(self):
        self.product_assets()
        second = add_asset(self.draft, image_upload('second-photo.png', color='blue'), 'image')
        empty = ListingDraft.objects.create(user=self.user)
        ListingDraft.objects.create(user=self.other)
        response = self.client.get('/api/commerce/listings/')
        self.assertEqual(response.status_code, 200)
        summaries = {row['id']: row for row in response.data}
        self.assertEqual(len(summaries), 2)
        self.assertEqual(summaries[str(self.draft.id)]['thumbnail_asset_id'], str(self.photo.id))
        self.assertIsNone(summaries[str(empty.id)]['thumbnail_asset_id'])
        reordered = self.client.patch(self.url, {'revision': self.draft.revision,
            'image_order': [str(second.id), str(self.photo.id)]}, format='json')
        self.assertEqual(reordered.status_code, 200, reordered.data)
        summaries = {row['id']: row for row in self.client.get('/api/commerce/listings/').data}
        self.assertEqual(summaries[str(self.draft.id)]['thumbnail_asset_id'], str(second.id))

    def test_listing_thumbnail_uses_prefetched_assets(self):
        from .serializers import DraftSummarySerializer
        self.product_assets()
        drafts = list(ListingDraft.objects.filter(user=self.user).prefetch_related('assets'))
        with self.assertNumQueries(0):
            data = DraftSummarySerializer(drafts, many=True).data
        self.assertEqual(data[0]['thumbnail_asset_id'], str(self.photo.id))

    def test_connection_response_never_exposes_tokens(self):
        response = self.client.get('/api/commerce/etsy/')
        self.assertEqual(response.data['shop']['shop_id'], 100)
        self.assertNotIn('access', str(response.data))
        self.assertNotIn('refresh', str(response.data))
        self.assertNotEqual(self.connection.access_token, '10.access')
        self.assertEqual(decrypt(self.connection.access_token), '10.access')

    def test_oauth_uses_pkce_browser_binding_and_single_use_state(self):
        response = self.client.post('/api/commerce/etsy/connect/')
        state = parse_qs(urlparse(response.data['url']).query)['state'][0]
        attempt = OAuthAttempt.objects.get(user=self.user)
        self.assertNotEqual(attempt.state_hash, state)
        verifier = decrypt(attempt.verifier)
        self.assertGreaterEqual(len(verifier), 43)
        bridge = self.client.get(response.data['url'])
        params = parse_qs(urlparse(bridge.url).query)
        self.assertEqual(params['scope'], ['shops_r listings_r listings_w'])
        self.assertEqual(params['code_challenge_method'], ['S256'])
        self.assertNotIn(verifier, bridge.url)
        self.assertTrue(bridge.cookies['vizu_etsy_oauth']['httponly'])
        foreign_browser = APIClient()
        rejected = foreign_browser.get('/api/commerce/etsy/callback/', {'state': state, 'code': 'code'})
        self.assertIn('expired', rejected.url)
        self.assertTrue(OAuthAttempt.objects.filter(pk=attempt.pk).exists())
        token = {'access_token': '10.new', 'refresh_token': '10.rotated', 'expires_in': 3600}
        with patch('apps.commerce.views.exchange_token', return_value=token) as exchange, patch('apps.commerce.views.EtsyClient.request', return_value={'shop_id': 100, 'user_id': 10, 'shop_name': 'TestShop', 'currency_code': 'USD'}):
            result = self.client.get('/api/commerce/etsy/callback/', {'state': state, 'code': 'code'})
            self.assertIn('connected', result.url)
            exchange.assert_called_once_with(grant_type='authorization_code', redirect_uri=ETSY_SETTINGS['ETSY_REDIRECT_URI'], code='code', code_verifier=verifier)
            replay = self.client.get('/api/commerce/etsy/callback/', {'state': state, 'code': 'code'})
            self.assertIn('expired', replay.url)
            self.assertEqual(exchange.call_count, 1)

    def test_denied_oauth_consumes_state(self):
        start = self.client.post('/api/commerce/etsy/connect/').data['url']
        state = parse_qs(urlparse(start).query)['state'][0]
        self.client.get(start)
        result = self.client.get('/api/commerce/etsy/callback/', {'state': state, 'error': 'access_denied'})
        self.assertIn('cancelled', result.url)
        self.assertFalse(OAuthAttempt.objects.filter(user=self.user).exists())

    def test_expired_oauth_is_rejected_without_calling_etsy(self):
        self.client.post('/api/commerce/etsy/connect/')
        OAuthAttempt.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
        with patch('apps.commerce.views.exchange_token') as exchange:
            self.client.get('/api/commerce/etsy/callback/', {'state': 'bad', 'code': 'code'})
            exchange.assert_not_called()

    def test_refresh_rotates_encrypted_tokens_and_uses_required_header(self):
        self.connection.expires_at = timezone.now() - timedelta(seconds=1)
        self.connection.save()
        with patch('apps.commerce.etsy.exchange_token', return_value={'access_token': '10.new', 'refresh_token': '10.rotated', 'expires_in': 3600}), patch('apps.commerce.etsy.request_json', return_value={}) as request:
            EtsyClient(self.connection).request('GET', '/users/10/shops')
        headers = request.call_args.kwargs['headers']
        self.assertEqual(headers['x-api-key'], 'test-key:test-secret')
        self.assertEqual(headers['Authorization'], 'Bearer 10.new')
        self.connection.refresh_from_db()
        self.assertEqual(decrypt(self.connection.refresh_token), '10.rotated')

    def test_private_assets_and_drafts_are_owner_scoped(self):
        self.product_assets()
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.assertEqual(self.client.get(f'{self.url}assets/{self.digital.id}/content/').status_code, 404)
        self.assertEqual(self.client.delete(f'{self.url}assets/{self.photo.id}/').status_code, 404)
        self.assertEqual(self.client.post(f'{self.url}submit/', {}, format='json').status_code, 404)
        self.assertEqual(self.client.get('/api/commerce/listings/').data, [])
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.url).status_code, 401)

    def test_private_file_response_and_serialization(self):
        self.product_assets()
        data = self.client.get(self.url).data
        self.assertNotIn('file', data['assets'][0])
        self.assertNotIn('url', data['assets'][0])
        response = self.client.get(f'{self.url}assets/{self.digital.pk}/content/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Cache-Control'], 'private, no-store')
        self.assertIn('attachment', response['Content-Disposition'])
        response.close()

    @override_settings(DEBUG=False)
    def test_production_upload_cannot_fall_back_to_local_or_public_bucket(self):
        result = self.client.post(f'{self.url}assets/', {'kind': 'digital', 'file': image_upload()}, format='multipart')
        self.assertEqual(result.status_code, 500)
        self.assertFalse(self.draft.assets.exists())

    def test_upload_limits_unsupported_formats_and_fake_images(self):
        for file, kind in [(SimpleUploadedFile('design.svg', b'<svg/>'), 'digital'), (SimpleUploadedFile('fake.png', b'not an image'), 'image')]:
            self.assertEqual(self.client.post(f'{self.url}assets/', {'kind': kind, 'file': file}, format='multipart').status_code, 400)
        with patch('apps.commerce.assets.MAX_FILE_SIZE', 5):
            self.assertEqual(self.client.post(f'{self.url}assets/', {'kind': 'digital', 'file': SimpleUploadedFile('large.txt', b'123456')}, format='multipart').status_code, 400)
        for index in range(5):
            add_asset(self.draft, SimpleUploadedFile(f'file-{index}.txt', str(index).encode()), 'digital')
        self.assertEqual(self.client.post(f'{self.url}assets/', {'kind': 'digital', 'file': image_upload()}, format='multipart').status_code, 400)

    def test_asset_names_are_safe_and_duplicates_rejected(self):
        first = self.client.post(f'{self.url}assets/', {'kind': 'digital', 'file': image_upload('My design!.png')}, format='multipart')
        self.assertEqual(first.data['name'], 'My_design.png')
        self.assertEqual(self.client.post(f'{self.url}assets/', {'kind': 'digital', 'file': image_upload('another.png')}, format='multipart').status_code, 400)
        self.draft.refresh_from_db()
        self.assertFalse(self.draft.rights_confirmed)

    def test_revision_prevents_stale_edits_and_rights_reset_on_changes(self):
        result = self.client.patch(self.url, {'revision': 1, 'details': {'title': 'New title'}, 'rights_confirmed': True}, format='json')
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.data['title'], 'New title')
        self.assertFalse(result.data['rights_confirmed'])
        self.assertEqual(result.data['revision'], 2)
        stale = self.client.patch(self.url, {'revision': 1, 'details': {'title': 'Stale edit'}}, format='json')
        self.assertEqual(stale.status_code, 409)
        confirmed = self.client.patch(self.url, {'revision': 2, 'rights_confirmed': True}, format='json')
        self.assertTrue(confirmed.data['rights_confirmed'])

    def test_partial_save_preserves_other_listing_fields(self):
        result = self.client.patch(self.url, {'revision': 1, 'details': {'price': '7.25'}}, format='json')
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.data['details']['description'], DETAILS['description'])
        self.draft.refresh_from_db()
        self.assertEqual(self.draft.details['price'], '7.25')

    def test_listing_validation_rejects_invalid_tags_and_made_to_order(self):
        for details in [{'tags': ['x' * 21]}, {'tags': ['art', 'ART']}, {'tags': ['#tag']}, {'title': 'x' * 141}, {'when_made': 'made_to_order'}, {'quantity': 0}]:
            self.assertEqual(self.client.patch(self.url, {'revision': 1, 'details': details}, format='json').status_code, 400)

    def test_required_taxonomy_attributes_use_real_values_and_units(self):
        definitions = [{'property_id': 1, 'display_name': 'Color', 'supports_attributes': True, 'is_required': True,
                        'possible_values': [{'value_id': 2, 'name': 'Green', 'scale_id': None}], 'scales': []}]
        with patch('apps.commerce.validation.taxonomy_properties', return_value=definitions):
            for values in [[], [{'property_id': 1, 'value_ids': [99], 'values': ['Invented']}]]:
                with self.assertRaises(ValidationError):
                    validate_properties(7, values)
            result = validate_properties(7, [{'property_id': 1, 'value_ids': [2], 'values': ['Wrong name']}])
            self.assertEqual(result[0]['values'], ['Green'])

    def test_submission_requires_complete_review_and_shop_currency(self):
        self.assertEqual(self.client.post(f'{self.url}submit/', {'revision': 1}, format='json').status_code, 400)
        self.product_assets()
        self.draft.rights_confirmed = False
        self.draft.save()
        self.assertEqual(self.client.post(f'{self.url}submit/', {'revision': 1}, format='json').status_code, 400)
        self.draft.rights_confirmed, self.draft.currency = True, 'EUR'
        self.draft.save()
        self.assertEqual(self.client.post(f'{self.url}submit/', {'revision': 1}, format='json').status_code, 400)

    def test_submission_is_idempotently_queued_and_frozen(self):
        self.product_assets()
        first = self.client.post(f'{self.url}submit/', {'revision': 1}, format='json')
        self.assertEqual(first.status_code, 202)
        second = self.client.post(f'{self.url}submit/', {'revision': 1}, format='json')
        self.assertEqual(second.status_code, 200)
        self.assertEqual(second.data['revision'], first.data['revision'])
        self.assertEqual(self.client.patch(self.url, {'revision': 2, 'details': {'price': '1.00'}}, format='json').status_code, 409)
        self.assertEqual(self.client.delete(self.url).status_code, 409)
        self.assertEqual(self.client.delete('/api/commerce/etsy/').status_code, 409)

    def fake_etsy(self):
        uploaded_files, uploaded_images = [], []

        def request(method, path, **kwargs):
            if method == 'POST' and path.endswith('/listings'):
                return {'listing_id': 200}
            if method == 'GET' and path == '/listings/200':
                return {'shop_id': 100, 'state': 'draft', 'listing_type': 'download'}
            if path.endswith('/files'):
                if method == 'POST':
                    uploaded_files.append({'listing_file_id': 300, 'filename': kwargs['data']['name']})
                    return uploaded_files[-1]
                return {'results': uploaded_files}
            if path.endswith('/images'):
                if method == 'POST':
                    uploaded_images.append({'listing_image_id': 400, 'rank': kwargs['data']['rank']})
                    return uploaded_images[-1]
                return {'results': uploaded_images}
            if method in ('PUT', 'PATCH'):
                return {}
            raise AssertionError((method, path))
        return request

    def test_worker_creates_complete_digital_draft_without_publishing_or_reference_uploads(self):
        self.product_assets()
        self.client.post(f'{self.url}submit/', {'revision': 1}, format='json')
        with patch('apps.commerce.jobs.EtsyClient.request', side_effect=self.fake_etsy()) as request:
            self.assertTrue(process_next_job())
            self.assertFalse(process_next_job())
        self.draft.refresh_from_db()
        self.assertEqual(self.draft.status, 'complete')
        self.assertEqual(self.draft.etsy_listing_id, 200)
        self.assertEqual(self.draft.assets.exclude(kind='reference').filter(etsy_id__isnull=False).count(), 2)
        calls = request.call_args_list
        creation = next(call for call in calls if call.args == ('POST', '/shops/100/listings'))
        self.assertEqual(creation.kwargs['data']['type'], 'download')
        self.assertNotIn('shipping_profile_id', creation.kwargs['data'])
        self.assertNotIn('state', creation.kwargs['data'])
        self.assertEqual(len([call for call in calls if call.args[0] == 'POST']), 3)
        self.assertFalse(any('active' in str(call) for call in calls))

    def test_final_verification_rejects_wrong_type_state_or_shop(self):
        self.product_assets()
        for final in (
            {'shop_id': 100, 'state': 'draft', 'listing_type': 'physical'},
            {'shop_id': 100, 'state': 'draft', 'listing_type': 'both'},
            {'shop_id': 100, 'state': 'draft'},
            {'shop_id': 100, 'state': 'draft', 'type': 'download'},
            {'shop_id': 100, 'state': 'active', 'listing_type': 'download'},
            {'shop_id': 999, 'state': 'draft', 'listing_type': 'download'},
        ):
            with self.subTest(final=final):
                self.draft.status, self.draft.etsy_listing_id, self.draft.etsy_shop_id = 'submitting', 200, 100
                self.draft.save()
                fake = self.fake_etsy()
                reads = 0
                def response(method, path, **kwargs):
                    nonlocal reads
                    if method == 'GET' and path == '/listings/200':
                        reads += 1
                        if reads == 2:
                            return final
                    return fake(method, path, **kwargs)
                with patch('apps.commerce.jobs.EtsyClient.request', side_effect=response):
                    process_next_job()
                self.draft.refresh_from_db()
                self.assertEqual(self.draft.status, 'attention')
                self.assertTrue(self.draft.error)

    def test_unknown_creation_is_never_automatically_retried(self):
        self.product_assets()
        self.client.post(f'{self.url}submit/', {'revision': 1}, format='json')
        with patch('apps.commerce.jobs.EtsyClient.request', side_effect=EtsyError('Unknown response', uncertain=True)) as request:
            process_next_job()
            process_next_job()
            self.assertEqual(request.call_count, 1)
        self.draft.refresh_from_db()
        self.assertEqual(self.draft.status, 'uncertain')
        self.assertEqual(self.client.post(f'{self.url}submit/', {'revision': self.draft.revision}, format='json').status_code, 409)

    def test_resume_recovers_uploaded_files_without_duplicates(self):
        self.product_assets()
        self.draft.status, self.draft.etsy_listing_id, self.draft.etsy_shop_id = 'attention', 200, 100
        self.draft.error = 'Etsy has not confirmed a digital draft. Review it in Shop Manager.'
        self.draft.checkpoint = 'verifying'
        self.draft.save()
        self.assertEqual(self.client.post(f'{self.url}submit/', {'revision': self.draft.revision}, format='json').status_code, 202)
        fake = self.fake_etsy()
        fake('POST', '/shops/100/listings/200/files', data={'name': self.digital.name})
        fake('POST', '/shops/100/listings/200/images', data={'rank': self.photo.rank})
        with patch('apps.commerce.jobs.EtsyClient.request', side_effect=fake) as request:
            process_next_job()
        self.draft.refresh_from_db()
        self.assertEqual(self.draft.status, 'complete')
        self.assertEqual(self.draft.etsy_listing_id, 200)
        self.assertEqual(self.draft.error, '')
        self.assertFalse(any(call.args[0] == 'POST' for call in request.call_args_list))

    def test_stale_worker_marks_for_review_instead_of_replaying_post(self):
        self.draft.status, self.draft.checkpoint = 'submitting', 'creating'
        self.draft.locked_at = timezone.now() - timedelta(minutes=11)
        self.draft.save()
        with patch('apps.commerce.jobs.send_listing') as send:
            self.assertFalse(process_next_job())
            send.assert_not_called()
        self.draft.refresh_from_db()
        self.assertEqual(self.draft.status, 'uncertain')

    def test_reconciliation_requires_matching_shop_and_content(self):
        self.draft.status, self.draft.etsy_shop_id = 'uncertain', 100
        self.draft.save()
        remote = {'shop_id': 999, 'state': 'draft', 'title': self.draft.title, 'description': DETAILS['description']}
        with patch('apps.commerce.views.EtsyClient.request', return_value=remote):
            self.assertEqual(self.client.post(f'{self.url}reconcile/', {'listing_id': 200}, format='json').status_code, 400)
        remote['shop_id'] = 100
        with patch('apps.commerce.views.EtsyClient.request', return_value=remote):
            response = self.client.post(f'{self.url}reconcile/', {'listing_id': 200}, format='json')
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.data['etsy_listing_id'], 200)

    def test_ai_queue_fills_form_and_preserves_unsuggested_product_facts(self):
        self.user.profile.role = "community"
        self.user.profile.save()
        self.product_assets()
        response = self.client.post(f'{self.url}suggest/')
        self.assertEqual(response.status_code, 202)
        with patch('apps.commerce.jobs.generate_suggestions', return_value={'details': {'title': 'AI suggestion'}, 'warnings': ['Review the estimate.']}):
            process_next_job()
        self.draft.refresh_from_db()
        self.assertEqual(self.draft.status, 'editing')
        self.assertEqual(self.draft.title, 'AI suggestion')
        self.assertEqual(self.draft.details['title'], 'AI suggestion')
        self.assertEqual(self.draft.details['who_made'], DETAILS['who_made'])
        self.assertEqual(self.draft.details['when_made'], DETAILS['when_made'])
        self.assertFalse(self.draft.rights_confirmed)
        self.assertEqual(self.draft.step, 4)
        self.assertEqual(self.draft.ai_suggestions['details']['title'], 'AI suggestion')

    def test_mockup_tagging_prioritizes_canonical_products_and_normalizes_tags(self):
        import json
        from apps.mockups.views import generate_tags_with_gemini
        mockup = Mock(base_image_path='base.png')
        provider = Mock()
        provider.models.generate_content.return_value.text = json.dumps({
            'products': ['T-SHIRT', 'mug', 'unknown'], 'tags': [' White ', 'Mug', None, 'portrait'],
            'seo_title': 'Shirt and mug', 'seo_description': 'White shirt and mug mockup.',
        })
        storage = Mock()
        storage.get_object.return_value = {'Body': io.BytesIO(b'fixture')}
        with patch('apps.mockups.views.Mockup.objects.get', return_value=mockup), patch('apps.mockups.views.boto3.client', return_value=storage), patch('google.genai.Client', return_value=provider):
            result = generate_tags_with_gemini(1)
        self.assertEqual(result['tags'], ['t-shirt', 'mug', 'white', 'portrait'])
        self.assertEqual(mockup.tags, result['tags'])
        mockup.save.assert_called_once()
        mockup.reset_mock()
        mockup.seo_title, mockup.seo_description, mockup.slug = 'Existing title', 'Existing description', 'existing-url'
        storage.get_object.return_value = {'Body': io.BytesIO(b'fixture')}
        with patch('apps.mockups.views.Mockup.objects.get', return_value=mockup), patch('apps.mockups.views.boto3.client', return_value=storage), patch('google.genai.Client', return_value=provider):
            generate_tags_with_gemini(1, update_seo=False)
        mockup.save.assert_called_once_with(update_fields=['tags'])
        self.assertEqual((mockup.seo_title, mockup.seo_description, mockup.slug), ('Existing title', 'Existing description', 'existing-url'))

    def test_automatic_ai_stays_on_mockups_and_reuses_unchanged_input(self):
        from .ai_inputs import input_signature
        self.product_assets()
        self.draft.step = 2
        self.draft.save()
        signature = input_signature(self.draft)
        response = self.client.post(f'{self.url}suggest/', {'automatic': True}, format='json')
        self.assertEqual(response.status_code, 202)
        result = {'details': {'title': 'AI title'}, 'mockup_tags': ['frame'], 'input_signature': signature}
        with patch('apps.commerce.jobs.generate_suggestions', return_value=result):
            process_next_job()
        self.draft.refresh_from_db()
        self.assertEqual(self.draft.step, 2)
        self.assertEqual(self.draft.ai_suggestions['mockup_tags'], ['frame'])
        count = ListingAIUsage.objects.count()
        response = self.client.post(f'{self.url}suggest/', {'automatic': True}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(ListingAIUsage.objects.count(), count)
        self.draft.product_notes = 'Now intended for a t-shirt'
        self.draft.save()
        self.assertNotEqual(input_signature(self.draft), signature)
        response = self.client.post(f'{self.url}suggest/', {'automatic': True}, format='json')
        self.assertEqual(response.status_code, 202)

    def test_failed_ai_keeps_existing_form_values(self):
        self.user.profile.role = "community"
        self.user.profile.save()
        self.product_assets()
        before = self.draft.details.copy()
        self.client.post(f'{self.url}suggest/')
        with patch('apps.commerce.jobs.generate_suggestions', side_effect=APIException('Provider unavailable')):
            process_next_job()
        self.draft.refresh_from_db()
        self.assertEqual(self.draft.status, 'attention')
        self.assertEqual(self.draft.details, before)
        self.assertEqual(self.draft.title, DETAILS['title'])

    def connect_other_to_same_shop(self):
        self.client.force_authenticate(self.other)
        start = self.client.post('/api/commerce/etsy/connect/').data['url']
        state = parse_qs(urlparse(start).query)['state'][0]
        self.client.get(start)
        token = {'access_token': '10.new', 'refresh_token': '10.rotated', 'expires_in': 3600}
        with patch('apps.commerce.views.exchange_token', return_value=token), patch('apps.commerce.views.EtsyClient.request', return_value={'shop_id': 100, 'user_id': 10, 'shop_name': 'TestShop', 'currency_code': 'USD'}):
            return self.client.get('/api/commerce/etsy/callback/', {'state': state, 'code': 'code'})

    def test_disconnected_shop_can_be_linked_by_another_user(self):
        self.client.delete('/api/commerce/etsy/')
        result = self.connect_other_to_same_shop()
        self.assertIn('etsy=connected', result.url)
        self.assertTrue(EtsyConnection.objects.get(user=self.other).connected)
        self.connection.refresh_from_db()
        self.assertFalse(self.connection.connected)
        self.assertEqual(self.connection.access_token, '')
        self.assertEqual(ListingDraft.objects.get(pk=self.draft.pk).user_id, self.user.id)
        self.assertEqual(self.client.get(self.url).status_code, 404)

    def test_active_shop_cannot_be_linked_by_another_user(self):
        result = self.connect_other_to_same_shop()
        self.assertIn('already-linked', result.url)
        self.assertFalse(EtsyConnection.objects.filter(user=self.other).exists())
        self.connection.refresh_from_db()
        self.assertTrue(self.connection.connected)

    def test_gallery_accepts_twenty_images_but_not_twenty_one(self):
        for number in range(20):
            result = self.client.post(f'{self.url}assets/', {'kind': 'image', 'file': image_upload(f'photo-{number}.png', (number * 10, 50, 100))}, format='multipart')
            self.assertEqual(result.status_code, 201)
        result = self.client.post(f'{self.url}assets/', {'kind': 'image', 'file': image_upload('extra.png')}, format='multipart')
        self.assertEqual(result.status_code, 400)
        self.assertEqual(self.draft.assets.filter(kind='image').count(), 20)

    def test_five_step_wizard_accepts_review_and_rejects_out_of_range_steps(self):
        for step in (3, 4, 5):
            self.draft.refresh_from_db()
            response = self.client.patch(self.url, {'revision': self.draft.revision, 'step': step}, format='json')
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.data['step'], step)
        self.draft.refresh_from_db()
        response = self.client.patch(self.url, {'revision': self.draft.revision, 'step': 6}, format='json')
        self.assertEqual(response.status_code, 400)

    def test_video_step_migration_preserves_existing_draft_pages(self):
        from importlib import import_module
        from types import SimpleNamespace
        from django.apps import apps
        from django.db import connection

        migration = import_module('apps.commerce.migrations.0009_listing_video_step')
        drafts = [ListingDraft.objects.create(user=self.user, step=step) for step in (1, 2, 3, 4)]
        editor = SimpleNamespace(connection=connection)
        migration.add_video_step(apps, editor)
        for draft, expected in zip(drafts, (1, 2, 4, 5)):
            draft.refresh_from_db()
            self.assertEqual(draft.step, expected)
        video_draft = ListingDraft.objects.create(user=self.user, step=3)
        migration.remove_video_step(apps, editor)
        for draft, expected in zip(drafts, (1, 2, 3, 4)):
            draft.refresh_from_db()
            self.assertEqual(draft.step, expected)
        video_draft.refresh_from_db()
        self.assertEqual(video_draft.step, 2)

    def test_disconnect_clears_credentials_but_keeps_shop_and_drafts(self):
        self.assertEqual(self.client.delete('/api/commerce/etsy/').status_code, 204)
        self.connection.refresh_from_db()
        self.assertFalse(self.connection.connected)
        self.assertEqual(self.connection.access_token, '')
        self.assertEqual(self.connection.refresh_token, '')
        self.assertTrue(ListingDraft.objects.filter(pk=self.draft.pk).exists())

    def test_incomplete_remote_draft_can_correct_metadata_but_not_files(self):
        self.draft.status, self.draft.etsy_listing_id = 'attention', 200
        self.draft.save()
        result = self.client.post(f'{self.url}edit/', {'revision': 1}, format='json')
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.data['step'], 4)
        self.assertFalse(result.data['rights_confirmed'])
        blocked = self.client.patch(self.url, {'revision': result.data['revision'], 'step': 3}, format='json')
        self.assertEqual(blocked.status_code, 409)
        saved = self.client.patch(self.url, {'revision': 2, 'details': {'title': 'Corrected title'}}, format='json')
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(self.client.post(f'{self.url}assets/', {'kind': 'digital', 'file': image_upload()}, format='multipart').status_code, 409)
        self.assertEqual(self.client.patch(self.url, {'revision': 3, 'step': 1}, format='json').status_code, 409)

    def test_ai_uses_owned_image_bytes_and_valid_category_without_inventing_authorship(self):
        self.product_assets()
        vision = {'title': 'Botanical download', 'description': 'A digital image. No physical product.', 'price': 5.5,
                  'mockup_tags': ['frame', 'poster'], 'tags': ['botanical'], 'materials': ['SVG'], 'is_supply': True, 'taxonomy_id': 7, 'warnings': ['Confirm price.'],
                  'image_alt_texts': [{'id': str(self.photo.pk), 'text': 'A green square.'}]}
        client = Mock()
        import json
        client.models.generate_content.return_value = Mock(text=json.dumps(vision), usage_metadata=Mock(prompt_token_count=4000, candidates_token_count=900, thoughts_token_count=100, total_token_count=5000))
        with patch('apps.commerce.ai.genai.Client', return_value=client), patch('apps.commerce.ai.taxonomy_nodes', return_value=[{'id': 7, 'name': 'Art > Prints'}]), patch('apps.commerce.ai.taxonomy_properties', return_value=[]):
            suggestion = generate_suggestions(self.draft)
        self.assertEqual(suggestion['mockup_tags'], ['frame', 'poster'])
        self.assertNotIn('mockup_tags', suggestion['details'])
        self.assertEqual(suggestion['details']['price'], '5.50')
        self.assertEqual(suggestion['details']['taxonomy_id'], 7)
        self.assertNotIn('who_made', suggestion['details'])
        self.assertNotIn('when_made', suggestion['details'])
        self.assertNotIn('is_supply', suggestion['details'])
        self.assertEqual(suggestion['details']['materials'], ['PNG'])
        self.assertNotIn(self.digital.name, suggestion['details']['description'])
        self.assertIn('1 × PNG', suggestion['details']['description'])
        self.assertEqual(set(suggestion['details']['image_alt_texts']), {str(self.photo.pk)})
        contents = client.models.generate_content.call_args.kwargs['contents']
        self.assertEqual(sum(hasattr(part, 'inline_data') for part in contents), 2)
        self.assertIn('NOT physical objects', contents[0])
        self.assertNotIn('https://', contents[0])
        client.close.assert_called_once()
        self.assertEqual(client.models.generate_content.call_count, 1)
        self.assertGreaterEqual(suggestion['duration_ms'], 0)
        self.assertEqual(suggestion['usage']['prompt_token_count'], 4000)
        self.assertEqual(suggestion['usage']['thoughts_token_count'], 100)

    def test_original_filenames_never_reach_ai_or_category_selection(self):
        import json
        self.product_assets()
        vision = {'title': 'Botanical art', 'description': 'Green leaves. Digital download only.', 'tags': ['botanical'], 'taxonomy_id': 7, 'warnings': [], 'image_alt_texts': []}
        client = Mock()
        client.models.generate_content.return_value = Mock(text=json.dumps(vision), usage_metadata=None)
        self.draft.product_keywords = ['SVG', 'Watercolor', 'Clipart']
        prompts = []
        for filename in ['botanical.png', '6e2af714_random_773.png', 'commercial_license_300dpi_wedding_svg.png']:
            for asset in [self.digital, self.reference, self.photo]:
                asset.name = filename
                asset.save(update_fields=['name'])
            with patch('apps.commerce.ai.genai.Client', return_value=client), patch('apps.commerce.ai.taxonomy_nodes', return_value=[{'id': 7, 'name': 'Art > Prints'}]), patch('apps.commerce.ai.taxonomy_properties', return_value=[]):
                result = generate_suggestions(self.draft)
            contents = client.models.generate_content.call_args.kwargs['contents']
            text = '\n'.join(p for p in contents if isinstance(p, str))
            self.assertNotIn(filename, text)
            self.assertNotIn(filename, result['details']['description'])
            self.assertIn('Seller-selected intended uses (product data): ["Clipart"]', text)
            self.assertIn('Infer the design style from the product images themselves', text)
            self.assertIn('"format": "PNG"', text)
            self.assertNotIn('Watercolor', text)
            prompts.append(text)
        self.assertEqual(prompts[0], prompts[1])
        self.assertEqual(prompts[1], prompts[2])
        self.assertEqual(result['details']['materials'], ['PNG'])

    def test_database_failure_after_claim_does_not_requeue_the_job(self):
        from django.db import OperationalError
        self.draft.status = 'submitting'
        self.draft.save()
        with patch('apps.commerce.jobs.ListingDraft.objects.get', side_effect=OperationalError('connection lost')):
            with self.assertRaises(OperationalError):
                process_next_job()
        self.draft.refresh_from_db()
        self.assertIsNotNone(self.draft.locked_at)
        with patch('apps.commerce.jobs.send_listing') as send:
            self.assertFalse(process_next_job())
        send.assert_not_called()
        self.draft.locked_at = timezone.now() - timedelta(minutes=11)
        self.draft.save()
        self.assertFalse(process_next_job())
        self.draft.refresh_from_db()
        self.assertEqual(self.draft.status, 'uncertain')

    @override_settings(ETSY_API_KEY='')
    def test_unconfigured_worker_does_not_claim_or_modify_jobs(self):
        self.draft.status = 'analyzing'
        self.draft.save()
        with self.assertRaises(CommandError):
            call_command('commerce_worker', once=True)
        self.draft.refresh_from_db()
        self.assertEqual(self.draft.status, 'analyzing')
        self.assertIsNone(self.draft.locked_at)

    def test_ai_image_read_failure_is_reported_without_private_error_contents(self):
        self.product_assets()
        with patch('apps.commerce.ai.genai.Client'), patch('apps.commerce.ai.vision_image', side_effect=FileNotFoundError('private-filename-and-secret')), self.assertLogs('apps.commerce.ai', level='ERROR') as logs:
            with self.assertRaises(APIException) as failure:
                generate_suggestions(self.draft)
        self.assertIn('product images', str(failure.exception))
        self.assertIn('FileNotFoundError', str(logs.output))
        self.assertNotIn('private-filename-and-secret', str(logs.output) + str(failure.exception))

    def test_ai_reports_provider_failure_reason_without_exposing_payloads(self):
        self.product_assets()
        for code, expected in [(400, 'request format'), (403, 'denied access'), (404, 'model is unavailable'), (429, 'usage limit'), (503, 'temporarily unavailable')]:
            with self.subTest(code=code):
                error = RuntimeError('private-provider-payload')
                error.code = code
                client = Mock()
                client.models.generate_content.side_effect = error
                with patch('apps.commerce.ai.genai.Client', return_value=client), self.assertLogs('apps.commerce.ai') as logs:
                    with self.assertRaises(APIException) as failure:
                        generate_suggestions(self.draft)
                self.assertIn(expected, str(failure.exception))
                self.assertIn('listing text', str(failure.exception))
                self.assertNotIn('private-provider-payload', str(logs.output) + str(failure.exception))
                client.close.assert_called_once()

    def test_ai_timeout_is_actionable_and_closes_provider_client(self):
        self.product_assets()
        client = Mock()
        client.models.generate_content.side_effect = TimeoutError('private-provider-payload')
        with patch('apps.commerce.ai.genai.Client', return_value=client), self.assertLogs('apps.commerce.ai'):
            with self.assertRaises(APIException) as failure:
                generate_suggestions(self.draft)
        self.assertIn('did not respond in time', str(failure.exception))
        client.close.assert_called_once()

    def test_product_keywords_persist_and_require_fresh_review(self):
        response = self.client.patch(self.url, {'revision': 1, 'product_keywords': ['T-shirt', 'PNG']}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['product_keywords'], ['T-shirt', 'PNG'])
        self.assertFalse(response.data['rights_confirmed'])

    def test_download_image_can_be_used_for_ai_without_duplicate_reference(self):
        self.user.profile.role = "community"
        self.user.profile.save()
        add_asset(self.draft, image_upload(), 'digital')
        self.assertEqual(self.client.post(f'{self.url}suggest/').status_code, 202)
        client = Mock()
        client.models.generate_content.return_value = Mock(text='{"title":"Digital design","description":"PNG download, no physical item.","tags":["digital art"],"taxonomy_id":7,"warnings":[]}')
        with patch('apps.commerce.ai.genai.Client', return_value=client), patch('apps.commerce.ai.taxonomy_properties', return_value=[]):
            result = generate_suggestions(self.draft)
        self.assertEqual(result['details']['title'], 'Digital design')
        self.assertEqual(client.models.generate_content.call_count, 1)
        contents = client.models.generate_content.call_args.kwargs['contents']
        self.assertEqual(sum(hasattr(part, 'inline_data') for part in contents), 1)

    def test_attribute_matching_uses_only_etsy_values_and_respects_cardinality(self):
        definitions = [{'property_id': 1, 'display_name': 'Primary color', 'is_multivalued': False,
                        'possible_values': [{'value_id': 2, 'name': 'Yellow'}, {'value_id': 3, 'name': 'Blue'}]},
                       {'property_id': 4, 'display_name': 'Size', 'scales': [{'scale_id': 5}],
                        'possible_values': [{'value_id': 6, 'name': 'Large'}]}]
        result = resolve_attributes(definitions, {'Primary color': ['invented color', 'yellow', 'Blue'], 'Size': ['Large'], 'Invented attribute': ['test']})
        self.assertEqual(result, [{'property_id': 1, 'value_ids': [2], 'values': []}])

    def test_partial_ai_attributes_do_not_relax_submission_requirements(self):
        with patch('apps.commerce.validation.taxonomy_properties', return_value=[{'property_id': 1, 'display_name': 'Color', 'is_required': True, 'supports_attributes': True}]):
            self.assertEqual(validate_properties(7, [], require_all=False), [])
            with self.assertRaises(ValidationError):
                validate_properties(7, [])

    def test_completed_listing_can_be_removed_locally_without_deleting_from_etsy(self):
        self.product_assets()
        self.draft.status, self.draft.etsy_listing_id = 'complete', 200
        self.draft.save()
        with patch('apps.commerce.etsy.requests.request') as request:
            response = self.client.delete(self.url)
            self.assertEqual(response.status_code, 204)
            request.assert_not_called()
        self.assertFalse(ListingDraft.objects.filter(pk=self.draft.pk).exists())

    def test_malformed_ids_return_not_found_instead_of_a_server_error(self):
        self.assertEqual(self.client.post('/api/commerce/listings/not-a-uuid/submit/', {}, format='json').status_code, 404)


    def test_free_can_use_ten_successful_generations_then_is_blocked(self):
        self.product_assets()
        with patch('apps.commerce.jobs.generate_suggestions', return_value={'details': {'title': 'Valid AI title'}}):
            for _ in range(10):
                cache.clear()
                self.assertEqual(self.client.post(f'{self.url}suggest/').status_code, 202)
                process_next_job()
        quota = self.client.get('/api/commerce/etsy/').data['ai_quota']
        self.assertEqual(quota['used'], 10)
        self.assertEqual(quota['remaining'], 0)
        cache.clear()
        self.assertEqual(self.client.post(f'{self.url}suggest/').status_code, 403)
        self.draft.refresh_from_db()
        self.assertEqual(self.draft.status, 'editing')
        response = self.client.patch(self.url, {'revision': self.draft.revision, 'details': {'title': 'Manual title'}}, format='json')
        self.assertEqual(response.status_code, 200)

    def test_reservations_across_drafts_prevent_exceeding_ten(self):
        from .entitlements import reserve_listing_ai, listing_ai_quota
        for _ in range(9):
            ListingAIUsage.objects.create(user=self.user, month=timezone.now().date().replace(day=1), status='succeeded')
        reserve_listing_ai(self.draft)
        reserve_listing_ai(self.draft)  # Idempotent for the same queued job.
        self.assertEqual(listing_ai_quota(self.user)['reserved'], 1)
        another = ListingDraft.objects.create(user=self.user)
        with self.assertRaises(APIException):
            reserve_listing_ai(another)

    def test_failed_ai_refunds_reservation(self):
        self.product_assets()
        self.assertEqual(self.client.post(f'{self.url}suggest/').status_code, 202)
        with patch('apps.commerce.jobs.generate_suggestions', side_effect=APIException('Provider unavailable')):
            process_next_job()
        quota = self.client.get('/api/commerce/etsy/').data['ai_quota']
        self.assertEqual(quota['remaining'], 10)
        self.assertEqual(quota['used'], 0)
        self.assertEqual(quota['reserved'], 0)

    def test_month_reset_and_deleting_drafts_does_not_refund_usage(self):
        from .entitlements import listing_ai_quota
        month = timezone.now().date().replace(day=1)
        ListingAIUsage.objects.create(user=self.user, draft=self.draft, month=month, status='succeeded')
        ListingAIUsage.objects.create(user=self.user, month=month - timedelta(days=1), status='succeeded')
        self.draft.delete()
        self.assertEqual(listing_ai_quota(self.user)['used'], 1)
        self.assertEqual(listing_ai_quota(self.user)['remaining'], 9)
        with patch('apps.commerce.entitlements.timezone.now', return_value=timezone.now() + timedelta(days=32)):
            self.assertEqual(listing_ai_quota(self.user)['remaining'], 10)

    def test_paid_plans_are_not_limited_by_free_quota_and_expiry_restores_free_limit(self):
        from .entitlements import can_use_listing_ai
        for _ in range(10):
            ListingAIUsage.objects.create(user=self.user, month=timezone.now().date().replace(day=1), status='succeeded')
        for role in ['community', 'pro', 'admin']:
            self.user.profile.role = role
            self.user.profile.save()
            self.assertTrue(can_use_listing_ai(self.user))
        self.user.profile.role = 'pro'
        self.user.profile.subscription_end_date = timezone.now() - timedelta(days=1)
        self.user.profile.save()
        self.assertFalse(can_use_listing_ai(self.user))

    def test_stale_worker_releases_credit(self):
        from .entitlements import reserve_listing_ai, listing_ai_quota
        reserve_listing_ai(self.draft)
        self.draft.status = 'analyzing'
        self.draft.locked_at = timezone.now() - timedelta(minutes=11)
        self.draft.save()
        process_next_job()
        self.assertEqual(listing_ai_quota(self.user)['remaining'], 10)

    def test_worker_cannot_bypass_exhausted_quota(self):
        for _ in range(10):
            ListingAIUsage.objects.create(user=self.user, month=timezone.now().date().replace(day=1), status='succeeded')
        self.draft.status = 'analyzing'
        self.draft.save()
        with patch('apps.commerce.jobs.generate_suggestions') as generate:
            process_next_job()
            generate.assert_not_called()
    def test_linked_preview_keeps_original_bytes_and_is_deleted_with_source(self):
        self.product_assets()
        original = self.digital.file.read()
        response = self.client.post(f'{self.url}assets/', {'kind': 'reference', 'file': image_upload('converted.png'), 'source': str(self.digital.id), 'source_path': 'folder/design.svg'}, format='multipart')
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['source'], self.digital.id)
        self.digital.file.open('rb')
        self.assertEqual(self.digital.file.read(), original)
        preview = self.draft.assets.get(pk=response.data['id'])
        preview_path = preview.file.name
        storage = preview.file.storage
        with self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(self.client.delete(f'{self.url}assets/{self.digital.id}/').status_code, 204)
        self.assertFalse(self.draft.assets.filter(pk=preview.id).exists())
        self.assertFalse(storage.exists(preview_path))

    def test_preview_source_must_be_a_download_in_the_same_listing(self):
        self.product_assets()
        foreign = ListingDraft.objects.create(user=self.other)
        source = add_asset(foreign, image_upload(), 'digital')
        for source_id in [source.id, self.photo.id]:
            response = self.client.post(f'{self.url}assets/', {'kind': 'reference', 'file': image_upload('converted.png'), 'source': str(source_id)}, format='multipart')
            self.assertEqual(response.status_code, 404)

    def test_archive_inventory_persists_and_rejects_excessive_entries(self):
        self.product_assets()
        entries = [{'name': 'folder/art.svg', 'preview': True}, {'name': 'readme.txt', 'preview': False}]
        response = self.client.patch(f'{self.url}assets/{self.digital.id}/previews/', {'preview_entries': entries}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['preview_entries'], entries)
        response = self.client.patch(f'{self.url}assets/{self.digital.id}/previews/', {'preview_entries': entries * 51}, format='json')
        self.assertEqual(response.status_code, 400)



    def video_asset(self):
        from .video import gallery_signature
        with patch('apps.commerce.assets.inspect_video', return_value=(1080, 1080)):
            return add_asset(self.draft, SimpleUploadedFile('listing-preview.mp4', b'\x00\x00\x00\x18ftypisomtest-video'), 'video', source_path=gallery_signature(self.draft))

    def test_video_defaults_on_and_missing_or_stale_video_blocks_submission(self):
        from .video import gallery_signature
        self.assertTrue(ListingDraft.objects.create(user=self.user).video_enabled)
        self.product_assets()
        self.draft.video_enabled = True
        self.draft.save()
        self.assertEqual(self.client.post(f'{self.url}submit/', {'revision': 1}, format='json').status_code, 400)
        self.video_asset()
        first_signature = gallery_signature(self.draft)
        add_asset(self.draft, image_upload('other.png', 'blue'), 'image')
        self.assertNotEqual(first_signature, gallery_signature(self.draft))
        self.assertEqual(self.client.post(f'{self.url}submit/', {'revision': 1}, format='json').status_code, 400)

    def test_video_upload_replaces_atomically_and_rejects_stale_gallery(self):
        self.product_assets()
        first = self.video_asset()
        second = self.video_asset()
        self.assertNotEqual(first.pk, second.pk)
        self.assertEqual(self.draft.assets.filter(kind='video').count(), 1)
        with self.assertRaises(ValidationError):
            add_asset(self.draft, SimpleUploadedFile('wrong.mp4', b'bad'), 'video', source_path='outdated')
        self.assertTrue(self.draft.assets.filter(pk=second.pk).exists())

    def test_video_inspection_rejects_non_mp4_audio_and_wrong_duration(self):
        from .video import inspect_video
        import json
        with self.assertRaises(ValidationError):
            inspect_video(b'not an MP4')
        valid = {'streams': [{'codec_type': 'video', 'codec_name': 'h264', 'width': 1080, 'height': 1080}], 'format': {'duration': '7.008'}}
        raw = b'\x00\x00\x00\x18ftypisomtest'
        with patch('apps.commerce.video.subprocess.run', return_value=Mock(stdout=json.dumps(valid))):
            self.assertEqual(inspect_video(raw), (1080, 1080))
        for duration in ['0', '9', 'nan']:
            valid['format']['duration'] = duration
            with patch('apps.commerce.video.subprocess.run', return_value=Mock(stdout=json.dumps(valid))):
                with self.assertRaises(ValidationError):
                    inspect_video(raw)
        valid['format']['duration'] = '7'
        valid['streams'].append({'codec_type': 'audio'})
        with patch('apps.commerce.video.subprocess.run', return_value=Mock(stdout=json.dumps(valid))):
            with self.assertRaises(ValidationError):
                inspect_video(raw)

    def test_video_upload_recovers_lost_etsy_response_without_duplicate(self):
        from .jobs import send_listing
        self.product_assets()
        video = self.video_asset()
        self.draft.video_enabled = True
        self.draft.etsy_shop_id = 100
        self.draft.save()
        other_request = self.fake_etsy()
        videos = []
        def request(method, path, **kwargs):
            if path.endswith('/videos'):
                if method == 'POST':
                    self.assertEqual(path, '/shops/100/listings/200/videos')
                    self.assertIn('video', kwargs['files'])
                    videos.append({'video_id': 500, 'video_state': 'active'})
                    raise EtsyError('Response lost', uncertain=True)
                self.assertEqual(path, '/listings/200/videos')
                return {'results': videos}
            return other_request(method, path, **kwargs)
        with patch('apps.commerce.jobs.EtsyClient.request', side_effect=request) as api:
            with self.assertRaises(EtsyError):
                send_listing(self.draft)
            self.draft.refresh_from_db()
            send_listing(self.draft)
            send_listing(self.draft)
        video.refresh_from_db()
        self.assertEqual(video.etsy_id, 500)
        self.assertEqual(len([c for c in api.call_args_list if c.args[0] == 'POST' and c.args[1].endswith('/videos')]), 1)

    def test_processing_video_is_not_reuploaded_on_resume(self):
        from .jobs import send_listing
        self.product_assets()
        video = self.video_asset()
        video.etsy_id = 500
        video.video_upload_started = True
        video.save()
        self.draft.video_enabled = True
        self.draft.etsy_listing_id = 200
        self.draft.etsy_shop_id = 100
        self.draft.save()
        other_request = self.fake_etsy()
        def request(method, path, **kwargs):
            if path.endswith('/videos'):
                self.assertEqual(method, 'GET')
                return {'results': [{'video_id': 500, 'video_state': 'processing'}]}
            return other_request(method, path, **kwargs)
        with patch('apps.commerce.jobs.EtsyClient.request', side_effect=request):
            with self.assertRaises(EtsyError):
                send_listing(self.draft)

    def test_disabled_video_is_never_sent_to_etsy(self):
        from .jobs import send_listing
        self.product_assets()
        self.video_asset()
        self.draft.etsy_shop_id = 100
        self.draft.save()
        with patch('apps.commerce.jobs.EtsyClient.request', side_effect=self.fake_etsy()) as api:
            send_listing(self.draft)
        self.assertFalse(any(c.args[1].endswith('/videos') for c in api.call_args_list))


class EtsyTransportTests(TestCase):
    def test_timeouts_and_server_failures_are_uncertain_only_for_mutations(self):
        for method, uncertain in [('GET', False), ('POST', True)]:
            with patch('apps.commerce.etsy.requests.request', side_effect=requests.Timeout):
                with self.assertRaises(EtsyError) as caught:
                    request_json(method, 'https://api.etsy.com/test')
                self.assertEqual(caught.exception.uncertain, uncertain)
        with patch('apps.commerce.etsy.requests.request', return_value=Mock(status_code=503)):
            with self.assertRaises(EtsyError) as caught:
                request_json('POST', 'https://api.etsy.com/test')
            self.assertTrue(caught.exception.uncertain)

    def test_external_error_body_is_not_exposed(self):
        response = Mock(status_code=401, text='sensitive token and private request data')
        with patch('apps.commerce.etsy.requests.request', return_value=response):
            with self.assertRaises(EtsyError) as caught:
                request_json('GET', 'https://api.etsy.com/test')
            self.assertNotIn('sensitive', str(caught.exception))
