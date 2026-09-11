"""Monthly AI credits with reservations to prevent concurrent overspending."""
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied
from apps.authentication.models import UserProfile
from .models import ListingAIUsage

FREE_AI_LIMIT = 10


def paid_access(profile):
    return profile.is_admin or (profile.role in ('community', 'pro') and (
        profile.subscription_end_date is None or profile.subscription_end_date > timezone.now()
    ))


def listing_ai_quota(user):
    profile = UserProfile.objects.filter(user=user).first()
    month = timezone.now().date().replace(day=1)
    records = ListingAIUsage.objects.filter(user=user, month=month)
    used = records.filter(status='succeeded').count()
    reserved = records.filter(status='reserved').count()
    limit = None if profile and paid_access(profile) else FREE_AI_LIMIT
    return {'limit': limit, 'used': used, 'reserved': reserved,
            'remaining': None if limit is None else max(0, limit - used - reserved),
            'month': month.isoformat()}


def can_use_listing_ai(user):
    quota = listing_ai_quota(user)
    return quota['limit'] is None or quota['remaining'] > 0


@transaction.atomic
def reserve_listing_ai(draft):
    # Serialize requests across all this user's drafts, not just the current draft.
    UserProfile.objects.select_for_update().get(user=draft.user)
    existing = ListingAIUsage.objects.filter(draft=draft, status='reserved').first()
    if existing:
        return existing
    if not can_use_listing_ai(draft.user):
        raise PermissionDenied('You have used your 10 monthly AI generations. Upgrade to Community or PRO, or enter listing details manually. Credits reset on the first day of each month (UTC).')
    return ListingAIUsage.objects.create(user=draft.user, draft=draft, month=timezone.now().date().replace(day=1))
