from types import SimpleNamespace
from unittest.mock import Mock, patch

from django.contrib.auth.models import AnonymousUser, User
from django.test import TestCase, override_settings
from django.urls import resolve
from rest_framework.test import APIClient

from .models import GenerationTask, Mockup, MockupLayer
from .serializers import MockupListSerializer, MockupSerializer, PublicMockupSerializer
from .views import process_generation_task


@override_settings(R2_CUSTOM_DOMAIN='cdn.example.test')
class MockupSerializerTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.owner = User.objects.create_user(username='owner', email='owner@example.test')
        cls.viewer = User.objects.create_user(username='viewer', email='viewer@example.test')
        cls.mockup = Mockup.objects.create(
            creator=cls.owner, tags=['shirt'], status='approved', is_public=True,
            base_image_path='base/shirt.webp', medium_base_image_path='base/medium.webp',
            upscaled_base_image_path='base/large.webp', thumbnail_path='thumbs/shirt.webp',
            preview_thumbnail_path='previews/shirt.webp', seo_title='Shirt',
        )
        cls.layer = MockupLayer.objects.create(
            mockup=cls.mockup, mask_image_path='masks/shirt.png',
            original_mask_image_path='masks/original.png', displacement_map_path='maps/shirt.png',
            config_json={'placement': 'fit'},
        )
        cls.mockup.favorites.add(cls.owner)

    def serialize(self, serializer_class, user=None):
        context = {'request': SimpleNamespace(user=user)} if user is not None else {}
        return serializer_class(self.mockup, context=context).data

    def test_read_serializers_preserve_shared_urls_and_nested_layers(self):
        for serializer_class in (MockupSerializer, MockupListSerializer, PublicMockupSerializer):
            with self.subTest(serializer=serializer_class.__name__):
                data = self.serialize(serializer_class)
                for name, path in {
                    'base_image': 'base/shirt.webp', 'medium_base_image': 'base/medium.webp',
                    'upscaled_base_image': 'base/large.webp', 'thumbnail': 'thumbs/shirt.webp',
                    'preview_thumbnail': 'previews/shirt.webp',
                }.items():
                    self.assertEqual(data[f'{name}_url'], f'https://cdn.example.test/{path}')
                self.assertEqual(data['creator_username'], 'owner')
                self.assertEqual(data['layers'][0]['mask_image_url'], 'https://cdn.example.test/masks/shirt.png')
                self.assertEqual(data['layers'][0]['original_mask_image_url'], 'https://cdn.example.test/masks/original.png')
                self.assertEqual(data['layers'][0]['config_json'], {'placement': 'fit'})

    def test_favorite_state_is_specific_to_the_request_user(self):
        for serializer_class in (MockupSerializer, MockupListSerializer, PublicMockupSerializer):
            for user, expected in ((self.owner, True), (self.viewer, False), (AnonymousUser(), False), (None, False)):
                with self.subTest(serializer=serializer_class.__name__, user=user):
                    self.assertEqual(self.serialize(serializer_class, user)['is_favorited'], expected)

    def test_optional_paths_remain_null_and_public_fields_stay_distinct(self):
        self.mockup.medium_base_image_path = None
        self.mockup.preview_thumbnail_path = ''
        for serializer_class in (MockupSerializer, MockupListSerializer, PublicMockupSerializer):
            data = self.serialize(serializer_class)
            self.assertIsNone(data['medium_base_image_url'])
            self.assertIsNone(data['preview_thumbnail_url'])
        self.assertNotIn('is_public', self.serialize(PublicMockupSerializer))
        self.assertIn('is_public', self.serialize(MockupSerializer))
        self.assertIn('seo_title', self.serialize(MockupListSerializer))
        self.assertNotIn('seo_title', self.serialize(MockupSerializer))

    def test_detail_updates_still_accept_paths_but_ignore_read_only_fields(self):
        serializer = MockupSerializer(self.mockup, data={
            'base_image_path': 'base/replacement.webp', 'base_image_url': 'https://untrusted.test/image',
            'creator_username': 'someone-else', 'auto_mask_status': 'completed',
        }, partial=True, context={'request': SimpleNamespace(data={})})
        self.assertTrue(serializer.is_valid(), serializer.errors)
        with patch('apps.mockups.serializers.delete_object') as delete:
            serializer.save()
        self.mockup.refresh_from_db()
        self.assertEqual(self.mockup.base_image_path, 'base/replacement.webp')
        self.assertEqual(self.mockup.creator, self.owner)
        self.assertEqual(self.mockup.auto_mask_status, 'idle')
        delete.assert_called_once_with('base/shirt.webp')

    def test_authentication_routes_still_use_dj_rest_auth(self):
        self.assertEqual(resolve('/api/auth/login/').func.view_class.__module__, 'dj_rest_auth.views')
        self.assertEqual(resolve('/api/auth/user/').func.view_class.__module__, 'dj_rest_auth.views')


@override_settings(ROOT_URLCONF='apps.mockups.urls', R2_CUSTOM_DOMAIN='cdn.example.test')
class TemplateAccessTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.owner = User.objects.create_user(username='template-owner')
        cls.other = User.objects.create_user(username='other-owner')
        cls.owned = []
        cls.hidden = []
        for creator, collection in ((cls.owner, cls.owned), (cls.other, cls.hidden)):
            for status, is_public in (('pending', True), ('rejected', True), ('approved', False)):
                collection.append(Mockup.objects.create(
                    creator=creator, status=status, is_public=is_public,
                    tags=['shirt'], base_image_path='base/shirt.webp',
                ))
        cls.published = Mockup.objects.create(creator=cls.other, status='approved', is_public=True)
        cls.layer = MockupLayer.objects.create(
            mockup=cls.owned[0], mask_image_path='masks/shirt.png',
            config_json={'transform': {'placement': 'auto'}},
        )

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(self.owner)

    def listed_ids(self, **params):
        response = self.client.get('/mockups/', params)
        self.assertEqual(response.status_code, 200)
        data = response.data
        return {item['id'] for item in (data['results'] if isinstance(data, dict) else data)}

    def test_owner_can_load_own_unpublished_templates_without_list_flags(self):
        for mockup in self.owned:
            with self.subTest(status=mockup.status, is_public=mockup.is_public):
                response = self.client.get(f'/mockups/{mockup.pk}/')
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.data['base_image_url'], 'https://cdn.example.test/base/shirt.webp')
        response = self.client.get(f'/mockups/{self.owned[0].pk}/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['layers'][0]['mask_image_url'], 'https://cdn.example.test/masks/shirt.png')
        self.assertEqual(response.data['layers'][0]['config_json'], self.layer.config_json)

    def test_owner_can_add_and_remove_favorites_before_approval(self):
        for mockup in self.owned:
            with self.subTest(status=mockup.status, is_public=mockup.is_public):
                url = f'/mockups/{mockup.pk}/toggle_favorite/'
                added = self.client.post(url)
                self.assertEqual(added.status_code, 200)
                self.assertTrue(added.data['is_favorited'])
                self.assertTrue(mockup.favorites.filter(pk=self.owner.pk).exists())
                removed = self.client.post(url)
                self.assertEqual(removed.status_code, 200)
                self.assertFalse(removed.data['is_favorited'])

    def test_favorites_include_own_pending_templates_without_exposing_other_owners(self):
        for mockup in [*self.owned, *self.hidden, self.published]:
            mockup.favorites.add(self.owner)
        self.assertEqual(self.listed_ids(favorites_only='true'), {m.pk for m in [*self.owned, self.published]})

    def test_default_public_list_stays_approved_and_include_mine_is_owner_scoped(self):
        self.assertEqual(self.listed_ids(), {self.published.pk})
        self.assertEqual(self.listed_ids(include_mine='true'), {m.pk for m in [*self.owned, self.published]})

    def test_other_users_cannot_read_or_favorite_unpublished_templates(self):
        for mockup in self.hidden:
            for query in ('', '?include_mine=true', '?favorites_only=true'):
                with self.subTest(mockup=mockup.pk, query=query):
                    self.assertEqual(self.client.get(f'/mockups/{mockup.pk}/{query}').status_code, 404)
                    self.assertEqual(self.client.post(f'/mockups/{mockup.pk}/toggle_favorite/{query}').status_code, 404)
            self.assertFalse(mockup.favorites.filter(pk=self.owner.pk).exists())

    def test_anonymous_access_stays_public_only(self):
        self.client = APIClient()
        self.assertEqual(self.listed_ids(include_mine='true'), {self.published.pk})
        self.assertEqual(self.client.get(f'/mockups/{self.published.pk}/').status_code, 200)
        for mockup in [*self.owned, *self.hidden]:
            self.assertEqual(self.client.get(f'/mockups/{mockup.pk}/?include_mine=true').status_code, 404)
        response = self.client.post(f'/mockups/{self.published.pk}/toggle_favorite/')
        self.assertIn(response.status_code, (401, 403))

    def test_approved_public_templates_still_work_for_other_users(self):
        self.assertEqual(self.client.get(f'/mockups/{self.published.pk}/').status_code, 200)
        response = self.client.post(f'/mockups/{self.published.pk}/toggle_favorite/')
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data['is_favorited'])


@override_settings(RUNWARE_API_KEY='test-runware-key', TURNSTILE_SECRET_KEY='test-turnstile-key')
class GenerationTaskTests(TestCase):
    @patch('apps.mockups.views.requests.post')
    def test_generation_submits_serializable_payload_and_completes(self, post):
        task = GenerationTask.objects.create(prompt='shirt', refactored_prompt='shirt on a table')
        post.side_effect = [
            Mock(json=Mock(return_value={'success': True})),
            Mock(status_code=200, json=Mock(return_value={'data': [{'imageURL': 'https://images.example.test/shirt.webp'}]})),
        ]
        process_generation_task(task.id, task.prompt, 'test-token', '127.0.0.1', skip_enhancement=True)
        task.refresh_from_db()
        self.assertEqual(task.status, 'COMPLETED', task.error_message)
        self.assertEqual(task.image_url, 'https://images.example.test/shirt.webp')
        self.assertIs(post.call_args.kwargs['json'][0]['includeCost'], True)
        self.assertEqual(post.call_args.kwargs['json'][0]['positivePrompt'], task.refactored_prompt)
        self.assertEqual(post.call_args.kwargs['json'][0]['model'], 'openai:gpt-image@2.6-flare')

    @patch('apps.mockups.views.requests.post')
    def test_provider_error_is_saved_for_frontend_with_model_and_stage(self, post):
        task = GenerationTask.objects.create(prompt='shirt', refactored_prompt='shirt on a table')
        post.side_effect = [
            Mock(json=Mock(return_value={'success': True})),
            Mock(status_code=400, json=Mock(return_value={'errors': [{
                'message': 'Invalid model', 'code': 'invalidModel', 'parameter': 'model',
            }]})),
        ]
        process_generation_task(task.id, task.prompt, 'test-token', '127.0.0.1', skip_enhancement=True)
        task.refresh_from_db()
        self.assertEqual(task.status, 'FAILED')
        for expected in ('Invalid model', 'base image', 'openai:gpt-image@2.6-flare', 'HTTP 400'):
            self.assertIn(expected, task.error_message)
