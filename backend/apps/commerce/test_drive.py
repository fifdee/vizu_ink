import hashlib
import io
import json
import tempfile
from datetime import timedelta
from urllib.parse import parse_qs, urlparse
from unittest.mock import Mock, patch

from django.contrib.auth.models import User
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone
from pypdf import PdfReader
from rest_framework.test import APIClient
from rest_framework.exceptions import APIException

from . import drive
from .assets import add_asset
from .delivery_pdf import build_delivery_pdf
from .drive_delivery import prepare_delivery
from .jobs import send_listing
from .models import GoogleDriveConnection, GoogleDriveOAuthAttempt, ListingDraft, ListingAsset, EtsyConnection
from .tests import ETSY_SETTINGS, DETAILS, KEY, image_upload

SETTINGS = {**ETSY_SETTINGS, 'GOOGLE_DRIVE_CLIENT_ID': 'drive-client', 'GOOGLE_DRIVE_CLIENT_SECRET': 'drive-secret',
            'GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY': KEY, 'GOOGLE_DRIVE_REDIRECT_URI': 'http://testserver/api/commerce/drive/callback/'}


@override_settings(**SETTINGS)
class DriveTests(TestCase):
    def setUp(self):
        cache.clear()
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        storage = override_settings(STORAGES={'commerce': {'BACKEND': 'django.core.files.storage.FileSystemStorage', 'OPTIONS': {'location': self.tmp.name}}})
        storage.enable(); self.addCleanup(storage.disable)
        self.user = User.objects.create_user('drive-seller')
        self.client = APIClient(); self.client.force_authenticate(self.user)
        self.conn = GoogleDriveConnection.objects.create(user=self.user, account_id='google-owner', email='seller@example.com',
            access_token=drive.encrypt('secret-access'), refresh_token=drive.encrypt('secret-refresh'), expires_at=timezone.now() + timedelta(hours=1))
        self.shop = EtsyConnection.objects.create(user=self.user, shop_id=100, etsy_user_id=10, shop_name='Łąka Studio', currency='USD',
            access_token='unused', refresh_token='unused', expires_at=timezone.now() + timedelta(hours=1))
        self.draft = ListingDraft.objects.create(user=self.user, title=DETAILS['title'], details=DETAILS.copy(), currency='USD',
            rights_confirmed=True, video_enabled=False, delivery_method='google_drive', etsy_shop_id=100)
        self.url = f'/api/commerce/listings/{self.draft.pk}/'
        self.digital = add_asset(self.draft, image_upload(), 'digital')
        self.photo = add_asset(self.draft, image_upload('photo.png'), 'image')

    def test_oauth_browser_binding_pkce_scope_and_replay(self):
        start = self.client.post('/api/commerce/drive/connect/').data['url']
        state = parse_qs(urlparse(start).query)['state'][0]
        response = self.client.get(start)
        query = parse_qs(urlparse(response.url).query)
        self.assertEqual(query['scope'], [drive.SCOPE])
        self.assertEqual(query['code_challenge_method'], ['S256'])
        foreign = APIClient()
        self.assertIn('expired', foreign.get('/api/commerce/drive/callback/', {'state': state, 'code': 'code'}).url)
        self.assertEqual(GoogleDriveOAuthAttempt.objects.count(), 1)
        token = {'access_token': 'new-access', 'refresh_token': 'new-refresh', 'expires_in': 3600, 'scope': drive.SCOPE}
        with patch('apps.commerce.drive.token_request', return_value=token), patch.object(drive.DriveClient, 'request', return_value={'user': {'permissionId': 'google-owner', 'emailAddress': 'seller@example.com'}}):
            response = self.client.get('/api/commerce/drive/callback/', {'state': state, 'code': 'code'})
        self.assertIn('connected', response.url)
        self.assertFalse(GoogleDriveOAuthAttempt.objects.exists())
        self.assertIn('expired', self.client.get('/api/commerce/drive/callback/', {'state': state, 'code': 'code'}).url)
        self.conn.refresh_from_db()
        self.assertEqual(drive.decrypt(self.conn.access_token), 'new-access')
        self.assertNotIn('access_token', self.client.get('/api/commerce/drive/').data)

    def test_disconnect_preserves_files_and_blocks_running_delivery(self):
        self.draft.status = 'submitting'; self.draft.save()
        self.assertEqual(self.client.delete('/api/commerce/drive/').status_code, 409)
        self.draft.status = 'complete'; self.draft.save()
        self.assertEqual(self.client.delete('/api/commerce/drive/').status_code, 204)
        self.conn.refresh_from_db()
        self.assertFalse(self.conn.connected)
        self.assertEqual(self.conn.refresh_token, '')
        self.assertTrue(self.draft.assets.filter(pk=self.digital.pk).exists())

    def test_refresh_is_encrypted_and_disconnected_accounts_cannot_refresh(self):
        self.conn.expires_at = timezone.now() - timedelta(seconds=1); self.conn.save()
        with patch('apps.commerce.drive.token_request', return_value={'access_token': 'refreshed', 'expires_in': 3600}) as request:
            self.assertEqual(drive.DriveClient(self.conn).token(), 'refreshed')
        request.assert_called_once_with(grant_type='refresh_token', refresh_token='secret-refresh')
        self.conn.refresh_from_db(); self.assertNotEqual(self.conn.access_token, 'refreshed')
        self.conn.connected = False; self.conn.save()
        with self.assertRaises(drive.DriveError): drive.DriveClient(self.conn).token()

    def test_large_originals_and_more_than_five_files_allowed_only_for_drive(self):
        large = SimpleUploadedFile('large.zip', b'x' * (21 * 1024 * 1024))
        asset = add_asset(self.draft, large, 'digital')
        self.assertEqual(asset.size, 21 * 1024 * 1024)
        for i in range(5): add_asset(self.draft, SimpleUploadedFile(f'file-{i}.svg', f'<svg>{i}</svg>'.encode()), 'digital')
        response = self.client.patch(self.url, {'revision': 1, 'delivery_method': 'etsy'}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.draft.assets.filter(kind='digital').count(), 7)

    def fake_drive(self):
        client = Mock()
        client.reserve_id.side_effect = ['root-id', 'folder-id', 'file-id']
        client.link.side_effect = lambda value, **kwargs: f'https://drive.google.com/{value}'
        return client

    def test_switch_from_etsy_preserves_downloads_previews_and_details_after_reopening(self):
        from .ai_inputs import input_signature
        self.draft.delivery_method = 'etsy'
        self.draft.save()
        archive = io.BytesIO()
        import zipfile
        with zipfile.ZipFile(archive, 'w') as bundle:
            bundle.writestr('original.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>')
        response = self.client.post(self.url + 'assets/', {'kind': 'digital', 'file': SimpleUploadedFile('original.zip', archive.getvalue(), content_type='application/zip')}, format='multipart')
        self.assertEqual(response.status_code, 201)
        preview = add_asset(self.draft, image_upload('preview.png'), 'reference', source=self.digital, source_path='design.png')
        self.draft.refresh_from_db()
        before = list(self.draft.assets.values('id', 'file', 'checksum', 'source_id', 'source_path', 'rank'))
        signature = input_signature(self.draft)
        details = self.draft.details.copy()
        self.draft.rights_confirmed = True
        self.draft.save(update_fields=['rights_confirmed'])
        reopened = self.client.get(self.url).data
        response = self.client.patch(self.url, {'revision': reopened['revision'], 'delivery_method': 'google_drive'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.draft.refresh_from_db()
        self.assertEqual(list(self.draft.assets.values('id', 'file', 'checksum', 'source_id', 'source_path', 'rank')), before)
        self.assertEqual(self.draft.details, details)
        self.assertFalse(self.draft.rights_confirmed)
        self.assertNotEqual(input_signature(self.draft), signature)
        reopened = self.client.get(self.url).data
        self.assertEqual(reopened['delivery_method'], 'google_drive')
        self.assertEqual(len(reopened['assets']), 4)
        self.assertTrue(self.draft.assets.filter(pk=preview.pk).exists())
        with self.draft.assets.get(name='original.zip').file.open('rb') as file:
            self.assertEqual(file.read(), archive.getvalue())

    def test_switch_after_etsy_draft_creation_is_explicitly_rejected(self):
        self.draft.delivery_method = 'etsy'
        self.draft.etsy_listing_id = 1234
        self.draft.save()
        response = self.client.patch(self.url, {'revision': self.draft.revision, 'delivery_method': 'google_drive'}, format='json')
        self.assertEqual(response.status_code, 409)
        self.draft.refresh_from_db()
        self.assertEqual(self.draft.delivery_method, 'etsy')

    def test_delivery_is_resumable_and_pdf_has_correct_links_and_shop(self):
        client = self.fake_drive()
        with patch('apps.commerce.drive_delivery.DriveClient', return_value=client):
            pdf = prepare_delivery(self.draft, self.shop, Mock())
            again = prepare_delivery(self.draft, self.shop, Mock())
        self.assertEqual(pdf.pk, again.pk)
        self.assertEqual(client.reserve_id.call_count, 3)
        self.assertEqual(self.draft.assets.filter(kind='delivery').count(), 1)
        reader = PdfReader(pdf.file.open('rb'))
        text = ''.join(page.extract_text() for page in reader.pages)
        self.assertIn('Łąka Studio', text); self.assertIn('Thank you', text)
        links = [a.get_object()['/A']['/URI'] for p in reader.pages for a in p.get('/Annots', [])]
        self.assertIn('https://drive.google.com/file-id', links)
        self.assertIn('https://drive.google.com/folder-id', links)
        self.assertEqual(self.client.delete(f'{self.url}assets/{self.digital.pk}/').status_code, 409)
        self.conn.account_id = 'other-account'; self.conn.save()
        with self.assertRaises(drive.DriveError): prepare_delivery(self.draft, self.shop, Mock())

    def test_lost_upload_response_keeps_ids_for_retry(self):
        client = self.fake_drive(); client.upload.side_effect = [drive.DriveError('connection lost'), None]
        with patch('apps.commerce.drive_delivery.DriveClient', return_value=client):
            with self.assertRaises(drive.DriveError): prepare_delivery(self.draft, self.shop, Mock())
            self.assertFalse(self.draft.assets.filter(kind='delivery').exists())
            prepare_delivery(self.draft, self.shop, Mock())
        self.assertEqual(client.reserve_id.call_count, 3)

    def test_chunked_upload_checks_full_original_bytes_and_recovers_completed_upload(self):
        self.digital.drive_file_id = 'upload-id'
        original = self.digital.file.read(); self.digital.file.close()
        complete = {'id': 'upload-id', 'size': self.digital.size, 'md5Checksum': hashlib.md5(original).hexdigest(), 'appProperties': {'sha256': self.digital.checksum}}
        client = drive.DriveClient(self.conn)
        client.request = Mock(side_effect=[None, Mock(headers={'Location': 'https://www.googleapis.com/upload/drive/v3/files?upload_id=test'}), Mock(status_code=200), complete])
        client.upload(self.digital, 'folder', Mock())
        self.assertEqual(client.request.call_args_list[2].kwargs['data'], original)
        client.request = Mock(return_value=complete)
        client.upload(self.digital, 'folder', Mock())
        self.assertEqual(client.request.call_count, 1)
        complete['size'] = 1
        with self.assertRaises(drive.DriveError): client.upload(self.digital, 'folder', Mock())

    def test_upload_address_cannot_leak_token_to_another_host(self):
        with patch('apps.commerce.drive.requests.request') as request:
            with self.assertRaises(drive.DriveError): drive.DriveClient(self.conn).request('PUT', 'https://untrusted.example/upload')
        request.assert_not_called()

    def test_etsy_receives_pdf_and_images_but_not_original_files(self):
        # Files uploaded before changing delivery mode must also be replaced by the PDF on Etsy.
        self.draft.delivery_method = 'etsy'; self.draft.save()
        response = self.client.patch(self.url, {'revision': self.draft.revision, 'delivery_method': 'google_drive'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.draft.refresh_from_db()
        self.draft.rights_confirmed = True; self.draft.save()
        files, images, uploads = [], [], []
        def etsy(method, path, **kwargs):
            if method == 'POST' and path.endswith('/listings'): return {'listing_id': 200}
            if path == '/listings/200': return {'shop_id': 100, 'state': 'draft', 'listing_type': 'download'}
            if path.endswith('/files'):
                if method == 'POST':
                    name, content, mime = kwargs['files']['file']; uploads.append((name, content.read(), mime))
                    files.append({'listing_file_id': 300, 'filename': name})
                    return files[-1]
                return {'results': files}
            if path.endswith('/images'):
                if method == 'POST': images.append({'listing_image_id': 400, 'rank': 1}); return images[-1]
                return {'results': images}
            return {}
        with patch('apps.commerce.drive_delivery.DriveClient', return_value=self.fake_drive()), patch('apps.commerce.jobs.EtsyClient.request', side_effect=etsy), patch('apps.commerce.validation.taxonomy_nodes', return_value=[{'id': 7}]), patch('apps.commerce.validation.taxonomy_properties', return_value=[]):
            send_listing(self.draft)
            send_listing(self.draft)
        self.assertEqual(len(uploads), 1)
        self.assertEqual(uploads[0][0], 'Your-downloads.pdf'); self.assertTrue(uploads[0][1].startswith(b'%PDF'))
        self.digital.refresh_from_db(); self.assertIsNone(self.digital.etsy_id)

    def test_uncertain_etsy_creation_never_creates_duplicate_after_drive_preparation(self):
        self.draft.checkpoint = 'creating'
        EtsyConnection.objects.filter(user=self.draft.user).update(connected=False)
        with patch('apps.commerce.drive_delivery.prepare_delivery') as prepare, patch('apps.commerce.validation.taxonomy_nodes', return_value=[{'id': 7}]), patch('apps.commerce.validation.taxonomy_properties', return_value=[]):
            with self.assertRaises(APIException) as error: send_listing(self.draft)
        self.assertTrue(error.exception.uncertain)
        prepare.assert_not_called()

    def test_large_pdf_handles_long_names_and_all_clickable_links(self):
        pdf = build_delivery_pdf('Łąka <Studio> & Friends', 'A very long product title ' * 5,
            [{'name': f'{i}-' + 'long-filename-' * 5 + '.zip', 'url': f'https://drive.google.com/uc?id={i}&export=download'} for i in range(25)], 'https://drive.google.com/drive/folders/folder')
        reader = PdfReader(io.BytesIO(pdf))
        self.assertGreater(len(reader.pages), 1)
        self.assertEqual(sum(len(p.get('/Annots', [])) for p in reader.pages), 26)
        self.assertIn('Łąka <Studio> & Friends', reader.pages[0].extract_text())

    def test_direct_upload_is_owner_scoped_and_idempotent(self):
        from .models import DriveProductUpload
        from .storage import private_storage
        from django.core.files.base import ContentFile
        content = b'large-product'
        s3 = Mock(); s3.generate_presigned_url.return_value = 'https://private-r2.example/upload'
        with patch('apps.commerce.direct_uploads.client', return_value=s3):
            response = self.client.post(self.url + 'drive-upload/', {'name': 'bundle.zip', 'size': len(content)}, format='json')
        self.assertEqual(response.status_code, 200)
        upload = DriveProductUpload.objects.get(pk=response.data['id'])
        other = User.objects.create_user('other-drive-user')
        foreign = APIClient(); foreign.force_authenticate(other)
        endpoint = self.url + f'drive-upload/{upload.pk}/complete/'
        self.assertEqual(foreign.post(endpoint).status_code, 404)
        def copy_object(**kwargs):
            storage = private_storage()
            storage.delete(kwargs['Key'])
            storage.save(kwargs['Key'], ContentFile(content))
        s3.copy_object.side_effect = copy_object
        s3.head_object.return_value = {'ContentLength': len(content)}
        with patch('apps.commerce.direct_uploads.client', return_value=s3):
            response = self.client.post(endpoint)
            again = self.client.post(endpoint)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['id'], again.data['id'])
        self.assertEqual(s3.copy_object.call_count, 1)
        self.assertEqual(ListingAsset.objects.get(pk=response.data['id']).checksum, hashlib.sha256(content).hexdigest())
        self.draft.refresh_from_db(); self.assertFalse(self.draft.rights_confirmed)

    def test_etsy_mode_cannot_bypass_limits_with_direct_upload(self):
        self.draft.delivery_method = 'etsy'; self.draft.save()
        with patch('apps.commerce.direct_uploads.client') as client:
            response = self.client.post(self.url + 'drive-upload/', {'name': 'big.zip', 'size': 40 * 1024 * 1024}, format='json')
        self.assertEqual(response.status_code, 409)
        client.assert_not_called()

    def test_missing_scope_and_denial_do_not_link_drive(self):
        for token in [None, {'access_token': 'new', 'refresh_token': 'new', 'scope': 'openid'}]:
            start = self.client.post('/api/commerce/drive/connect/').data['url']
            state = parse_qs(urlparse(start).query)['state'][0]
            self.client.get(start)
            with patch('apps.commerce.drive.token_request', return_value=token) as exchange:
                response = self.client.get('/api/commerce/drive/callback/', {'state': state, **({'code': 'code'} if token else {'error': 'access_denied'})})
            self.assertNotIn('connected', response.url)
            if token is None: exchange.assert_not_called()
            self.assertFalse(GoogleDriveOAuthAttempt.objects.exists())
