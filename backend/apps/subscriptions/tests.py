from types import SimpleNamespace
from unittest.mock import patch

import stripe
from django.contrib.auth.models import User
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from .views import PLANS


@override_settings(STRIPE_SECRET_KEY='sk_test_fake', FRONTEND_URL='https://vizu.example')
class CheckoutTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user('buyer', email='buyer@example.com')
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        customer = patch('apps.subscriptions.views.stripe.Customer.create',
                         return_value=SimpleNamespace(id='cus_test'))
        checkout = patch('apps.subscriptions.views.stripe.checkout.Session.create',
                         side_effect=self.create_session)
        self.customer = customer.start()
        self.checkout = checkout.start()
        self.addCleanup(customer.stop)
        self.addCleanup(checkout.stop)
        for plan in ('community', 'pro'):
            patcher = patch.dict(PLANS[plan], stripe_price_id=f'price_{plan}')
            patcher.start()
            self.addCleanup(patcher.stop)

    @staticmethod
    def create_session(**params):
        # Model Stripe's breaking API change so the old request fails this test.
        if 'payment_method_types' in params:
            raise stripe.error.InvalidRequestError('Parameter no longer supported', 'payment_method_types')
        return SimpleNamespace(url='https://checkout.stripe.com/c/pay/cs_test')

    def checkout_plan(self, plan):
        response = self.client.post('/api/subscriptions/checkout/', {'plan': plan}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['checkout_url'], 'https://checkout.stripe.com/c/pay/cs_test')
        params = self.checkout.call_args.kwargs
        self.assertEqual(params['allowed_payment_method_types'], ['card'])
        self.assertEqual(params['mode'], 'subscription')
        self.assertEqual(params['line_items'], [{'price': f'price_{plan}', 'quantity': 1}])
        self.assertEqual(params['metadata'], {'user_id': self.user.id, 'plan': plan})
        self.assertEqual(params['success_url'], 'https://vizu.example/?success=true#pricing')
        self.assertEqual(params['cancel_url'], 'https://vizu.example/?canceled=true#pricing')
        self.user.profile.refresh_from_db()
        self.assertEqual(self.user.profile.role, 'free')  # Checkout is not payment confirmation.
        self.assertFalse(self.user.profile.stripe_subscription_id)

    def test_community_checkout_creates_customer_and_uses_supported_parameter(self):
        self.checkout_plan('community')
        self.customer.assert_called_once_with(email=self.user.email, metadata={'user_id': self.user.id})
        self.assertEqual(self.user.profile.stripe_customer_id, 'cus_test')
        self.assertEqual(self.checkout.call_args.kwargs['customer'], 'cus_test')

    def test_pro_checkout_reuses_existing_customer(self):
        self.user.profile.stripe_customer_id = 'cus_existing'
        self.user.profile.save()
        self.checkout_plan('pro')
        self.customer.assert_not_called()
        self.assertEqual(self.checkout.call_args.kwargs['customer'], 'cus_existing')

    def test_stripe_error_does_not_grant_paid_access_and_retry_reuses_customer(self):
        self.checkout.side_effect = stripe.error.InvalidRequestError('Invalid price', 'line_items')
        response = self.client.post('/api/subscriptions/checkout/', {'plan': 'pro'}, format='json')
        self.assertEqual(response.status_code, 500)
        self.assertIn('Invalid price', response.data['error'])
        self.user.profile.refresh_from_db()
        self.assertEqual(self.user.profile.role, 'free')
        self.checkout.side_effect = self.create_session
        self.checkout_plan('pro')
        self.customer.assert_called_once()

    def test_invalid_plan_does_not_contact_stripe(self):
        response = self.client.post('/api/subscriptions/checkout/', {'plan': 'unknown'}, format='json')
        self.assertEqual(response.status_code, 400)
        self.customer.assert_not_called()
        self.checkout.assert_not_called()

    def test_anonymous_checkout_does_not_contact_stripe(self):
        self.client.force_authenticate(user=None)
        response = self.client.post('/api/subscriptions/checkout/', {'plan': 'pro'}, format='json')
        self.assertIn(response.status_code, (401, 403))
        self.customer.assert_not_called()
        self.checkout.assert_not_called()
