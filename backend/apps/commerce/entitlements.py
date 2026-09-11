"""Server-side access to paid listing tools."""
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied
from apps.authentication.models import UserProfile


def can_use_listing_ai(user):
    profile = UserProfile.objects.filter(user=user).first()
    if not profile:
        return False
    if profile.is_admin:
        return True
    return profile.role in ('community', 'pro') and (
        profile.subscription_end_date is None or profile.subscription_end_date > timezone.now()
    )


def require_listing_ai(user):
    if not can_use_listing_ai(user):
        raise PermissionDenied('Listing AI suggestions require a Community or PRO plan. You can still enter listing details manually.')
