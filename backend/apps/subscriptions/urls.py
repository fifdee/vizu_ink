"""
URL configuration for subscriptions app.
"""
from django.urls import path
from .views import (
    PlansView,
    CreateCheckoutSessionView,
    CustomerPortalView,
    SubscriptionStatusView,
    stripe_webhook
)

urlpatterns = [
    path('plans/', PlansView.as_view(), name='subscription-plans'),
    path('checkout/', CreateCheckoutSessionView.as_view(), name='subscription-checkout'),
    path('portal/', CustomerPortalView.as_view(), name='subscription-portal'),
    path('status/', SubscriptionStatusView.as_view(), name='subscription-status'),
    path('webhook/', stripe_webhook, name='stripe-webhook'),
]
