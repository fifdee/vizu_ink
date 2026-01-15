"""
Stripe subscription views for handling checkout, webhooks, and portal.
"""
import stripe
from django.conf import settings
from django.http import HttpResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST
from rest_framework import status
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated, AllowAny


# Plan configuration
PLANS = {
    'community': {
        'name': 'Community',
        'price': 4,
        'stripe_price_id': settings.STRIPE_COMMUNITY_PRICE_ID if hasattr(settings, 'STRIPE_COMMUNITY_PRICE_ID') else None,
    },
    'pro': {
        'name': 'PRO',
        'price': 9,
        'stripe_price_id': settings.STRIPE_PRO_PRICE_ID if hasattr(settings, 'STRIPE_PRO_PRICE_ID') else None,
    }
}


class PlansView(APIView):
    """Return available subscription plans"""
    permission_classes = [AllowAny]

    def get(self, request):
        plans = [
            {
                'id': 'community',
                'name': 'Community',
                'price': 4,
                'period': 'month',
                'features': [
                    '1K & 2K Resolution',
                    '60 Custom Templates/month',
                    'No Watermark',
                    'Public Templates Only'
                ],
                'cta': 'Get Community'
            },
            {
                'id': 'pro',
                'name': 'PRO',
                'price': 9,
                'period': 'month',
                'features': [
                    'All Resolutions (1K, 2K, 4K)',
                    '120 Custom Templates/month',
                    'No Watermark',
                    'Private Templates',
                    'Priority Support'
                ],
                'cta': 'Get PRO',
                'recommended': True
            }
        ]
        return Response({'plans': plans})


class CreateCheckoutSessionView(APIView):
    """Create Stripe Checkout Session for subscription"""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        plan_id = request.data.get('plan')
        
        if plan_id not in PLANS:
            return Response({'error': 'Invalid plan'}, status=status.HTTP_400_BAD_REQUEST)

        plan = PLANS[plan_id]
        if not plan['stripe_price_id']:
            return Response({'error': 'Stripe not configured for this plan'}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        stripe.api_key = settings.STRIPE_SECRET_KEY
        profile = request.user.profile

        try:
            # Create or get Stripe customer
            if not profile.stripe_customer_id:
                customer = stripe.Customer.create(
                    email=request.user.email,
                    metadata={'user_id': request.user.id}
                )
                profile.stripe_customer_id = customer.id
                profile.save(update_fields=['stripe_customer_id'])
            
            # Cancel existing subscription if changing plans
            if profile.stripe_subscription_id:
                try:
                    stripe.Subscription.cancel(profile.stripe_subscription_id)
                    print(f"Canceled existing subscription {profile.stripe_subscription_id} for plan change")
                except stripe.error.StripeError as cancel_error:
                    print(f"Error canceling subscription: {cancel_error}")
                    # Continue anyway - subscription may already be canceled
            
            # Create checkout session
            checkout_session = stripe.checkout.Session.create(
                customer=profile.stripe_customer_id,
                payment_method_types=['card'],
                line_items=[{
                    'price': plan['stripe_price_id'],
                    'quantity': 1,
                }],
                mode='subscription',
                success_url=f"{settings.FRONTEND_URL}/?success=true#pricing",
                cancel_url=f"{settings.FRONTEND_URL}/?canceled=true#pricing",
                metadata={
                    'user_id': request.user.id,
                    'plan': plan_id
                }
            )

            return Response({'checkout_url': checkout_session.url})

        except stripe.error.StripeError as e:
            return Response({'error': str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class CustomerPortalView(APIView):
    """Redirect to Stripe Customer Portal for managing subscription"""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        stripe.api_key = settings.STRIPE_SECRET_KEY
        profile = request.user.profile

        if not profile.stripe_customer_id:
            return Response({'error': 'No subscription found'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            portal_session = stripe.billing_portal.Session.create(
                customer=profile.stripe_customer_id,
                return_url=f"{settings.FRONTEND_URL}/#account",
            )
            return Response({'portal_url': portal_session.url})

        except stripe.error.StripeError as e:
            return Response({'error': str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class SubscriptionStatusView(APIView):
    """Get current user's subscription status and usage"""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        profile = request.user.profile
        can_create, remaining = profile.check_template_limit()
        limit, period = profile.template_limit

        return Response({
            'plan': profile.role,
            'plan_name': dict(profile.USER_ROLES).get(profile.role, 'Free'),
            'can_generate_4k': profile.can_generate_4k,
            'can_create_private': profile.can_create_private_template,
            'has_watermark': profile.has_watermark,
            'template_usage': {
                'used': profile.custom_templates_count,
                'limit': limit,
                'remaining': remaining,
                'period': period,
                'can_create': can_create
            },
            'subscription_end_date': profile.subscription_end_date,
            'has_subscription': bool(profile.stripe_subscription_id),
            'cancel_at_period_end': profile.subscription_cancel_at_period_end
        })


@csrf_exempt
@require_POST
def stripe_webhook(request):
    """Handle Stripe webhook events"""
    stripe.api_key = settings.STRIPE_SECRET_KEY
    payload = request.body
    sig_header = request.META.get('HTTP_STRIPE_SIGNATURE')
    webhook_secret = getattr(settings, 'STRIPE_WEBHOOK_SECRET', None)

    try:
        if webhook_secret:
            event = stripe.Webhook.construct_event(payload, sig_header, webhook_secret)
        else:
            # For testing without signature verification
            import json
            event = stripe.Event.construct_from(json.loads(payload), stripe.api_key)
    except ValueError:
        return HttpResponse(status=400)
    except stripe.error.SignatureVerificationError:
        return HttpResponse(status=400)

    # Handle events
    event_type = event['type']
    data = event['data']['object']

    if event_type == 'checkout.session.completed':
        handle_checkout_completed(data)
    elif event_type == 'customer.subscription.updated':
        handle_subscription_updated(data)
    elif event_type == 'customer.subscription.deleted':
        handle_subscription_deleted(data)
    elif event_type == 'invoice.payment_failed':
        handle_payment_failed(data)

    return HttpResponse(status=200)


def handle_checkout_completed(session):
    """Upgrade user after successful checkout"""
    from apps.authentication.models import UserProfile

    customer_id = session.get('customer')
    subscription_id = session.get('subscription')
    plan = session.get('metadata', {}).get('plan', 'community')

    try:
        profile = UserProfile.objects.get(stripe_customer_id=customer_id)
        profile.stripe_subscription_id = subscription_id
        profile.role = plan
        profile.save(update_fields=['stripe_subscription_id', 'role'])
        print(f"User {profile.username} upgraded to {plan}")
    except UserProfile.DoesNotExist:
        print(f"No profile found for customer {customer_id}")


def handle_subscription_updated(subscription):
    """Handle plan changes and cancellation status"""
    from apps.authentication.models import UserProfile
    from django.utils import timezone
    from datetime import datetime

    customer_id = subscription.get('customer')
    subscription_end = subscription.get('current_period_end')
    cancel_at_period_end = subscription.get('cancel_at_period_end', False)
    subscription_status = subscription.get('status')  # active, past_due, canceled, etc.

    # Get plan from subscription items
    items = subscription.get('items', {}).get('data', [])
    new_plan = None
    if items:
        price_id = items[0].get('price', {}).get('id')
        # Map price ID to plan
        if price_id == getattr(settings, 'STRIPE_PRO_PRICE_ID', None):
            new_plan = 'pro'
        elif price_id == getattr(settings, 'STRIPE_COMMUNITY_PRICE_ID', None):
            new_plan = 'community'

    try:
        profile = UserProfile.objects.get(stripe_customer_id=customer_id)
        fields_to_update = []

        # Update subscription end date (timezone-aware)
        if subscription_end:
            profile.subscription_end_date = datetime.fromtimestamp(subscription_end, tz=timezone.utc)
            fields_to_update.append('subscription_end_date')

        # Update cancel_at_period_end status
        if profile.subscription_cancel_at_period_end != cancel_at_period_end:
            profile.subscription_cancel_at_period_end = cancel_at_period_end
            fields_to_update.append('subscription_cancel_at_period_end')
            if cancel_at_period_end:
                print(f"User {profile.username} scheduled cancellation at period end")
            else:
                print(f"User {profile.username} reactivated subscription")

        # Update plan if changed (e.g., Pro to Community via Stripe portal)
        if new_plan and profile.role != new_plan and subscription_status == 'active':
            profile.role = new_plan
            fields_to_update.append('role')
            print(f"User {profile.username} plan changed to {new_plan}")

        if fields_to_update:
            profile.save(update_fields=fields_to_update)

    except UserProfile.DoesNotExist:
        print(f"No profile found for customer {customer_id}")


def handle_subscription_deleted(subscription):
    """Downgrade user to free on cancellation"""
    from apps.authentication.models import UserProfile

    customer_id = subscription.get('customer')

    try:
        profile = UserProfile.objects.get(stripe_customer_id=customer_id)
        profile.role = 'free'
        profile.stripe_subscription_id = None
        profile.subscription_end_date = None
        profile.subscription_cancel_at_period_end = False  # Clear cancellation flag
        profile.save(update_fields=['role', 'stripe_subscription_id', 'subscription_end_date', 'subscription_cancel_at_period_end'])
        print(f"User {profile.username} downgraded to free")
    except UserProfile.DoesNotExist:
        pass


def handle_payment_failed(invoice):
    """Handle failed payment - could send notification"""
    customer_id = invoice.get('customer')
    print(f"Payment failed for customer {customer_id}")
    # TODO: Send email notification
