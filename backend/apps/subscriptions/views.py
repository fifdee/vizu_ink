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
    """Create Stripe Checkout Session for subscription or handle plan changes"""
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
        current_role = profile.role

        # Determine if this is a downgrade or upgrade
        plan_hierarchy = {'free': 0, 'community': 1, 'pro': 2, 'admin': 3}
        current_level = plan_hierarchy.get(current_role, 0)
        target_level = plan_hierarchy.get(plan_id, 0)
        
        # Prevent admins from changing their plan
        if current_role == 'admin':
            return Response({'error': 'Admin accounts cannot modify subscription'}, status=status.HTTP_400_BAD_REQUEST)
        
        is_downgrade = profile.stripe_subscription_id and current_level > target_level
        is_upgrade = profile.stripe_subscription_id and current_level < target_level and current_level > 0

        try:
            # Create or get Stripe customer
            if not profile.stripe_customer_id:
                customer = stripe.Customer.create(
                    email=request.user.email,
                    metadata={'user_id': request.user.id}
                )
                profile.stripe_customer_id = customer.id
                profile.save(update_fields=['stripe_customer_id'])

            # DOWNGRADE: Store pending downgrade in metadata, change at period end via webhook
            if is_downgrade and profile.stripe_subscription_id:
                try:
                    # Store pending downgrade in subscription metadata
                    # The plan will change when the subscription renews (handled by webhook)
                    stripe.Subscription.modify(
                        profile.stripe_subscription_id,
                        metadata={'pending_downgrade': plan_id}
                    )
                    
                    # Note: User keeps current role until period end
                    # The webhook will check metadata and apply downgrade on renewal
                    
                    print(f"User {profile.username} scheduled downgrade from {current_role} to {plan_id} at period end")
                    
                    return Response({
                        'success': True,
                        'message': f'Your plan will change to {plan["name"]} at the end of your current billing period. You\'ll keep {current_role.upper()} access until then.',
                        'scheduled_change': True
                    })
                    
                except stripe.error.StripeError as e:
                    print(f"Error scheduling downgrade: {e}")
                    return Response({'error': str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            # UPGRADE: Modify subscription with proration (Stripe handles payment automatically)
            if is_upgrade and profile.stripe_subscription_id:
                try:
                    subscription = stripe.Subscription.retrieve(profile.stripe_subscription_id)
                    subscription_item_id = subscription['items']['data'][0]['id']
                    
                    # Modify subscription - Stripe automatically:
                    # 1. Creates prorated invoice with credit + charge
                    # 2. Attempts payment immediately with error_if_incomplete
                    # 3. Updates subscription to new price
                    updated_subscription = stripe.Subscription.modify(
                        profile.stripe_subscription_id,
                        items=[{
                            'id': subscription_item_id,
                            'price': plan['stripe_price_id'],
                        }],
                        proration_behavior='always_invoice',  # Invoice proration immediately
                        payment_behavior='error_if_incomplete',  # Fail if payment fails
                        metadata={'pending_downgrade': ''}  # Clear any pending downgrade
                    )
                    
                    # Update user role immediately
                    profile.role = plan_id
                    profile.subscription_cancel_at_period_end = False
                    profile.save(update_fields=['role', 'subscription_cancel_at_period_end'])
                    
                    print(f"User {profile.username} upgraded from {current_role} to {plan_id} (prorated)")
                    
                    return Response({
                        'success': True,
                        'message': f'Successfully upgraded to {plan["name"]}! Your card has been charged for the prorated difference.',
                        'upgraded': True
                    })
                    
                except stripe.error.CardError as e:
                    print(f"Card error during upgrade: {e}")
                    return Response({
                        'error': 'Payment failed. Please update your payment method and try again.',
                        'payment_failed': True
                    }, status=status.HTTP_402_PAYMENT_REQUIRED)
                except stripe.error.StripeError as e:
                    print(f"Error during upgrade: {e}")
                    return Response({'error': str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            # NEW SUBSCRIPTION (from free): Create checkout session
            checkout_session = stripe.checkout.Session.create(
                customer=profile.stripe_customer_id,
                allowed_payment_method_types=['card'],
                line_items=[{
                    'price': plan['stripe_price_id'],
                    'quantity': 1,
                }],
                mode='subscription',
                success_url=f"{settings.FRONTEND_URL}/?success=true#pricing",
                cancel_url=f"{settings.FRONTEND_URL}/?canceled=true#pricing",
                metadata={
                    'user_id': request.user.id,
                    'plan': plan_id,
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
                return_url=f"{settings.FRONTEND_URL}/#pricing",
            )
            return Response({'portal_url': portal_session.url})

        except stripe.error.StripeError as e:
            return Response({'error': str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class PreviewUpgradeView(APIView):
    """Preview the prorated cost of upgrading subscription"""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        plan_id = request.data.get('plan')
        
        if plan_id not in PLANS:
            return Response({'error': 'Invalid plan'}, status=status.HTTP_400_BAD_REQUEST)

        plan = PLANS[plan_id]
        stripe.api_key = settings.STRIPE_SECRET_KEY
        profile = request.user.profile

        if not profile.stripe_subscription_id:
            return Response({'error': 'No active subscription'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            # Get current subscription details
            subscription = stripe.Subscription.retrieve(profile.stripe_subscription_id)
            current_price_id = subscription['items']['data'][0]['price']['id']
            
            # Get billing period info
            current_period_start = subscription.get('current_period_start', 0)
            current_period_end = subscription.get('current_period_end', 0)
            
            # Calculate remaining days in billing period
            import time
            now = int(time.time())
            total_period_seconds = current_period_end - current_period_start
            remaining_seconds = max(0, current_period_end - now)
            
            if total_period_seconds > 0:
                remaining_fraction = remaining_seconds / total_period_seconds
            else:
                remaining_fraction = 1.0
            
            # Determine current plan price (try price ID first, fall back to role)
            community_price_id = getattr(settings, 'STRIPE_COMMUNITY_PRICE_ID', None)
            pro_price_id = getattr(settings, 'STRIPE_PRO_PRICE_ID', None)
            
            if current_price_id == community_price_id:
                current_price = 4.0
            elif current_price_id == pro_price_id:
                current_price = 9.0
            elif profile.role == 'community':
                # Fallback to role-based detection
                current_price = 4.0
            elif profile.role == 'pro':
                current_price = 9.0
            else:
                current_price = 0.0
            
            new_price = float(plan['price'])
            
            # Calculate prorated amounts
            credit_amount = round(current_price * remaining_fraction, 2)
            charge_amount = round(new_price * remaining_fraction, 2)
            total_due = round(max(0, charge_amount - credit_amount), 2)
            remaining_days = round(remaining_seconds / 86400)
            
            print(f"Proration preview: current_price={current_price}, new_price={new_price}, remaining_fraction={remaining_fraction:.2f}, total_due={total_due}")
            
            return Response({
                'plan_name': plan['name'],
                'credit_amount': credit_amount,
                'charge_amount': charge_amount,
                'total_due': total_due,
                'remaining_days': remaining_days,
                'currency': 'USD',
            })

        except stripe.error.StripeError as e:
            return Response({'error': str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class SubscriptionStatusView(APIView):
    """Get current user's subscription status and usage"""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        profile = request.user.profile
        can_create, remaining = profile.check_template_limit()
        limit, period = profile.template_limit

        # Check for pending downgrade in Stripe metadata
        pending_downgrade = None
        subscription_end_date = profile.subscription_end_date
        
        if profile.stripe_subscription_id:
            try:
                stripe.api_key = settings.STRIPE_SECRET_KEY
                subscription = stripe.Subscription.retrieve(profile.stripe_subscription_id)
                pending_downgrade = subscription.get('metadata', {}).get('pending_downgrade', None)
                # Also get fresh subscription end date
                if subscription.get('current_period_end'):
                    from datetime import datetime
                    from django.utils import timezone
                    subscription_end_date = datetime.fromtimestamp(
                        subscription.get('current_period_end'), 
                        tz=timezone.utc
                    )
            except stripe.error.StripeError:
                pass  # Use cached data if Stripe fails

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
            'subscription_end_date': subscription_end_date,
            'has_subscription': bool(profile.stripe_subscription_id),
            'cancel_at_period_end': profile.subscription_cancel_at_period_end,
            'pending_downgrade': pending_downgrade  # e.g., 'community' or None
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
    elif event_type == 'invoice.created':
        handle_invoice_created(data)
    elif event_type == 'invoice.payment_failed':
        handle_payment_failed(data)

    return HttpResponse(status=200)


def handle_invoice_created(invoice):
    """Apply pending downgrades BEFORE the invoice is finalized and paid"""
    from apps.authentication.models import UserProfile
    
    # Only process subscription renewal invoices (not proration invoices)
    subscription_id = invoice.get('subscription')
    billing_reason = invoice.get('billing_reason', '')
    
    # subscription_cycle = regular billing cycle renewal
    if billing_reason != 'subscription_cycle' or not subscription_id:
        return
    
    try:
        # Get subscription to check for pending downgrade
        stripe.api_key = settings.STRIPE_SECRET_KEY
        subscription = stripe.Subscription.retrieve(subscription_id)
        pending_downgrade = subscription.get('metadata', {}).get('pending_downgrade', '')
        
        if not pending_downgrade:
            return
            
        customer_id = subscription.get('customer')
        profile = UserProfile.objects.get(stripe_customer_id=customer_id)
        
        # Void/delete the current invoice (it has wrong amount)
        invoice_id = invoice.get('id')
        if invoice.get('status') == 'draft':
            stripe.Invoice.delete(invoice_id)
        else:
            stripe.Invoice.void_invoice(invoice_id)
        
        # Get new price ID
        if pending_downgrade == 'community':
            new_price_id = getattr(settings, 'STRIPE_COMMUNITY_PRICE_ID', None)
        elif pending_downgrade == 'free':
            # Cancel subscription for free tier
            stripe.Subscription.cancel(subscription_id)
            profile.role = 'free'
            profile.stripe_subscription_id = None
            profile.save(update_fields=['role', 'stripe_subscription_id'])
            print(f"User {profile.username} downgraded to free")
            return
        else:
            return
        
        # Apply the downgrade to the subscription
        subscription_item_id = subscription['items']['data'][0]['id']
        stripe.Subscription.modify(
            subscription_id,
            items=[{
                'id': subscription_item_id,
                'price': new_price_id,
            }],
            proration_behavior='none',
            metadata={'pending_downgrade': ''}  # Clear the pending downgrade
        )
        
        # Update user role
        profile.role = pending_downgrade
        profile.save(update_fields=['role'])
        print(f"User {profile.username} downgraded to {pending_downgrade} on renewal")
            
    except UserProfile.DoesNotExist:
        print(f"No profile for subscription {subscription_id}")
    except stripe.error.StripeError as e:
        print(f"Error applying pending downgrade: {e}")


def handle_checkout_completed(session):
    """Upgrade user after successful checkout (new subscriptions from free plan)"""
    from apps.authentication.models import UserProfile

    customer_id = session.get('customer')
    subscription_id = session.get('subscription')
    metadata = session.get('metadata', {})
    plan = metadata.get('plan', 'community')

    try:
        profile = UserProfile.objects.get(stripe_customer_id=customer_id)
        
        profile.stripe_subscription_id = subscription_id
        profile.role = plan
        profile.subscription_cancel_at_period_end = False  # Clear any pending cancellation
        profile.save(update_fields=['stripe_subscription_id', 'role', 'subscription_cancel_at_period_end'])
        print(f"User {profile.username} subscribed to {plan}")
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
    deleted_subscription_id = subscription.get('id')

    try:
        profile = UserProfile.objects.get(stripe_customer_id=customer_id)
        
        # IMPORTANT: Only downgrade if the deleted subscription is still the user's current subscription
        # This prevents race conditions when upgrading (old sub deleted, but new sub already active)
        if profile.stripe_subscription_id and profile.stripe_subscription_id != deleted_subscription_id:
            print(f"Ignoring deletion of old subscription {deleted_subscription_id} - user has new subscription {profile.stripe_subscription_id}")
            return
        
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
