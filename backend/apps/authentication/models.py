"""
User profile model for authentication app.
"""
from django.db import models
from django.contrib.auth.models import User
from django.db.models.signals import post_save
from django.dispatch import receiver
from django.utils import timezone


class UserProfile(models.Model):
    USER_ROLES = [
        ('admin', 'Administrator'),
        ('free', 'Free User'),
        ('community', 'Community Plan'),
        ('pro', 'PRO Plan'),
    ]

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='profile')
    username = models.CharField(max_length=150, unique=True)
    role = models.CharField(max_length=20, choices=USER_ROLES, default='free')
    full_name = models.CharField(max_length=255, blank=True)
    avatar_url = models.URLField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    # Stripe Integration
    stripe_customer_id = models.CharField(max_length=255, blank=True, null=True)
    stripe_subscription_id = models.CharField(max_length=255, blank=True, null=True)
    subscription_end_date = models.DateTimeField(blank=True, null=True)
    subscription_cancel_at_period_end = models.BooleanField(default=False)

    # Usage Tracking
    custom_templates_count = models.IntegerField(default=0)
    usage_reset_date = models.DateField(default=timezone.now)

    def __str__(self):
        return self.username

    @property
    def is_admin(self):
        return self.role == 'admin'

    @property
    def is_pro(self):
        return self.role in ('pro', 'admin')

    @property
    def is_community(self):
        return self.role in ('community', 'pro', 'admin')

    @property
    def is_free(self):
        # Check for both current 'free' and legacy 'user_free' role values
        return self.role in ('free', 'user_free')

    @property
    def can_generate_4k(self):
        return self.is_pro

    @property
    def can_create_private_template(self):
        return self.is_pro

    @property
    def has_watermark(self):
        return self.is_free

    @property
    def template_limit(self):
        """Returns (limit, period) tuple"""
        if self.role in ('pro', 'admin'):
            return (120, 'month')
        elif self.role == 'community':
            return (60, 'month')
        else:
            return (2, 'day')

    def check_template_limit(self):
        """Check if user can create more templates. Returns (can_create, remaining)"""
        limit, period = self.template_limit
        today = timezone.now().date()

        # Reset counter if new period
        if period == 'day' and self.usage_reset_date < today:
            self.custom_templates_count = 0
            self.usage_reset_date = today
            self.save(update_fields=['custom_templates_count', 'usage_reset_date'])
        elif period == 'month' and self.usage_reset_date.replace(day=1) < today.replace(day=1):
            self.custom_templates_count = 0
            self.usage_reset_date = today
            self.save(update_fields=['custom_templates_count', 'usage_reset_date'])

        remaining = limit - self.custom_templates_count
        return (remaining > 0, max(0, remaining))

    def increment_template_count(self):
        """Increment template count after successful creation"""
        self.custom_templates_count += 1
        self.save(update_fields=['custom_templates_count'])


@receiver(post_save, sender=User)
def create_user_profile(sender, instance, created, **kwargs):
    if created:
        UserProfile.objects.create(user=instance, username=instance.username)


@receiver(post_save, sender=User)
def save_user_profile(sender, instance, **kwargs):
    if hasattr(instance, 'profile'):
        instance.profile.username = instance.username
        instance.profile.save()

