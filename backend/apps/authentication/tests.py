from django.contrib.auth.models import User
from django.test import Client, TestCase, override_settings
from allauth.account.models import EmailAddress


@override_settings(ALLOWED_HOSTS=['api.vizu.ink'], CSRF_TRUSTED_ORIGINS=['https://vizu.ink'])
class LoginCsrfTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user('csrf-user', email='csrf@example.com', password='test-password')
        EmailAddress.objects.create(user=self.user, email=self.user.email, primary=True, verified=True)
        self.client = Client(enforce_csrf_checks=True, HTTP_HOST='api.vizu.ink')
        self.client.force_login(self.user)

    def login_request(self, token=None, origin='https://vizu.ink'):
        headers = {'HTTP_ORIGIN': origin}
        if token:
            headers['HTTP_X_CSRFTOKEN'] = token
        return self.client.post('/api/auth/login/', {'email': self.user.email, 'password': 'test-password'},
                                content_type='application/json', secure=True, **headers)

    def test_existing_session_can_login_through_frontend_proxy(self):
        response = self.client.get('/api/auth/csrf/', secure=True)
        self.assertIn('no-store', response['Cache-Control'])
        token = response.json()['csrfToken']
        self.assertEqual(self.login_request(token).status_code, 200)

    def test_existing_session_still_requires_token(self):
        self.assertEqual(self.login_request().status_code, 403)

    def test_untrusted_origin_still_rejected(self):
        token = self.client.get('/api/auth/csrf/', secure=True).json()['csrfToken']
        self.assertEqual(self.login_request(token, 'https://evil.example').status_code, 403)
