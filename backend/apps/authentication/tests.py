from django.contrib.auth.models import User
from django.test import Client, TestCase, override_settings
from allauth.account.models import EmailAddress
from django.core import mail


@override_settings(EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
                   ACCOUNT_RATE_LIMITS={}, ALLOWED_HOSTS=['testserver'])
class RegistrationTests(TestCase):
    def register(self, **overrides):
        data = {'email': 'new-seller@example.com', 'password1': 'Unique-Test-Pass!4729',
                'password2': 'Unique-Test-Pass!4729'}
        data.update(overrides)
        return self.client.post('/api/auth/registration/', data, content_type='application/json')

    def test_email_only_registration_creates_user_profile_and_sends_verification(self):
        response = self.register()
        self.assertEqual(response.status_code, 201, response.content)
        user = User.objects.get(email='new-seller@example.com')
        self.assertTrue(user.check_password('Unique-Test-Pass!4729'))
        self.assertTrue(user.username)
        self.assertEqual(user.profile.username, user.username)
        self.assertFalse(EmailAddress.objects.get(user=user).verified)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, [user.email])
        self.assertNotIn('access', response.json())

    def test_generated_usernames_are_unique_for_same_email_prefix(self):
        self.assertEqual(self.register().status_code, 201)
        response = self.register(email='new-seller@another.example.com')
        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(User.objects.values('username').distinct().count(), 2)

    def test_email_is_still_required(self):
        response = self.register(email='')
        self.assertEqual(response.status_code, 400)
        self.assertIn('email', response.json())
        self.assertNotIn('username', response.json())
        self.assertFalse(User.objects.exists())

    def test_mismatched_passwords_do_not_create_account(self):
        response = self.register(password2='Different-Test-Pass!4729')
        self.assertEqual(response.status_code, 400)
        self.assertIn('non_field_errors', response.json())
        self.assertFalse(User.objects.exists())

    def test_verified_email_cannot_be_registered_again(self):
        self.assertEqual(self.register().status_code, 201)
        EmailAddress.objects.update(verified=True)
        response = self.register()
        self.assertEqual(response.status_code, 400)
        self.assertIn('email', response.json())
        self.assertEqual(User.objects.count(), 1)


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
