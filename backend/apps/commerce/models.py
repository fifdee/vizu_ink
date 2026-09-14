import uuid

from django.conf import settings
from django.db import models

from .storage import private_storage


class EtsyConnection(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='etsy_connection')
    shop_id = models.PositiveBigIntegerField()
    etsy_user_id = models.PositiveBigIntegerField()
    shop_name = models.CharField(max_length=255)
    currency = models.CharField(max_length=3)
    access_token = models.TextField()  # Fernet ciphertext; never serialized.
    refresh_token = models.TextField()
    expires_at = models.DateTimeField()
    connected = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['shop_id'], condition=models.Q(connected=True), name='commerce_active_shop_unique')]


class OAuthAttempt(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    state_hash = models.CharField(max_length=64, unique=True)
    verifier = models.TextField()
    browser_hash = models.CharField(max_length=64, blank=True)
    expires_at = models.DateTimeField()


class GoogleDriveConnection(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='google_drive_connection')
    account_id = models.CharField(max_length=255)
    email = models.EmailField()
    access_token = models.TextField()
    refresh_token = models.TextField()
    expires_at = models.DateTimeField()
    root_folder_id = models.CharField(max_length=255, blank=True)
    connected = models.BooleanField(default=True)


class GoogleDriveOAuthAttempt(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    state_hash = models.CharField(max_length=64, unique=True)
    verifier = models.TextField()
    browser_hash = models.CharField(max_length=64, blank=True)
    expires_at = models.DateTimeField()


class ListingDraft(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='listing_drafts')
    title = models.CharField(max_length=140, blank=True)
    details = models.JSONField(default=dict)
    product_notes = models.TextField(blank=True)
    product_keywords = models.JSONField(default=list, blank=True)
    language = models.CharField(max_length=10, default='en')
    step = models.PositiveSmallIntegerField(default=1)
    revision = models.PositiveIntegerField(default=1)
    video_enabled = models.BooleanField(default=True)
    delivery_method = models.CharField(max_length=12, choices=[('etsy', 'Etsy files'), ('google_drive', 'Google Drive PDF')], default='etsy')
    drive_folder_id = models.CharField(max_length=255, blank=True)
    drive_account_id = models.CharField(max_length=255, blank=True)
    rights_confirmed = models.BooleanField(default=False)
    ai_suggestions = models.JSONField(default=dict)
    status = models.CharField(max_length=20, default='editing', db_index=True)
    etsy_shop_id = models.PositiveBigIntegerField(null=True, blank=True)
    etsy_listing_id = models.PositiveBigIntegerField(null=True, blank=True, unique=True)
    currency = models.CharField(max_length=3, blank=True)
    error = models.TextField(blank=True)
    # Durable queue/checkpoints. A stale mutation is reconciled, never blindly repeated.
    checkpoint = models.CharField(max_length=60, blank=True)
    locked_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-updated_at']


class ListingAsset(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    draft = models.ForeignKey(ListingDraft, related_name='assets', on_delete=models.CASCADE)
    source = models.ForeignKey('self', null=True, blank=True, on_delete=models.CASCADE, related_name='previews')
    source_path = models.CharField(max_length=500, blank=True)
    preview_entries = models.JSONField(default=list, blank=True)
    kind = models.CharField(max_length=10, choices=[('digital', 'Download'), ('reference', 'Design reference'), ('image', 'Listing photo'), ('video', 'Listing video'), ('delivery', 'Delivery PDF')])
    file = models.FileField(storage=private_storage, max_length=500)
    name = models.CharField(max_length=70)
    content_type = models.CharField(max_length=100)
    size = models.PositiveIntegerField()
    checksum = models.CharField(max_length=64)
    width = models.PositiveIntegerField(null=True)
    height = models.PositiveIntegerField(null=True)
    rank = models.PositiveSmallIntegerField(default=1)
    drive_file_id = models.CharField(max_length=255, blank=True)
    video_upload_started = models.BooleanField(default=False)
    etsy_id = models.PositiveBigIntegerField(null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['rank', 'created_at']


class ListingAIUsage(models.Model):
    """A durable reservation; deleting a draft never restores spent credits."""
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    draft = models.ForeignKey(ListingDraft, null=True, on_delete=models.SET_NULL)
    month = models.DateField(db_index=True)
    status = models.CharField(max_length=12, default='reserved')
    metrics = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=['user', 'month', 'status'], name='commerce_ai_month_status')]


class DriveProductUpload(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    draft = models.ForeignKey(ListingDraft, on_delete=models.CASCADE)
    name = models.CharField(max_length=255)
    size = models.PositiveIntegerField()
    key = models.CharField(max_length=500)
    final_key = models.CharField(max_length=500, blank=True)
    expires_at = models.DateTimeField()
    asset = models.OneToOneField(ListingAsset, null=True, blank=True, on_delete=models.SET_NULL)
