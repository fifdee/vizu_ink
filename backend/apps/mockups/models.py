"""
Models for mockups app.
"""
from django.db import models
from django.contrib.auth.models import User
import uuid
from django.utils.text import slugify


class Mockup(models.Model):
    creator = models.ForeignKey(User, on_delete=models.CASCADE, related_name='mockups')

    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('approved', 'Approved'),
        ('rejected', 'Rejected'),
    ]

    UPSCALE_STATUS_CHOICES = [
        ('original', 'Original'),
        ('processing', 'Processing'),
        ('upscaled', 'Upscaled'),
        ('failed', 'Failed'),
    ]

    AUTO_MASK_STATUS_CHOICES = [
        ('idle', 'Idle'),
        ('processing', 'Processing'),
        ('completed', 'Completed'),
        ('failed', 'Failed'),
    ]

    tags = models.JSONField(default=list, blank=True)
    base_image_path = models.CharField(max_length=1024, blank=True, null=True)
    upscaled_base_image_path = models.CharField(max_length=1024, blank=True, null=True)
    thumbnail_path = models.CharField(max_length=1024, blank=True, null=True)
    preview_thumbnail_path = models.CharField(max_length=1024, blank=True, null=True)
    medium_base_image_path = models.CharField(max_length=1024, blank=True, null=True)
    is_public = models.BooleanField(default=True)
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='pending')
    upscale_status = models.CharField(max_length=20, choices=UPSCALE_STATUS_CHOICES, default='original')
    auto_mask_status = models.CharField(max_length=20, choices=AUTO_MASK_STATUS_CHOICES, default='idle')

    # SEO Fields
    seo_title = models.CharField(max_length=255, blank=True)
    seo_description = models.TextField(blank=True)
    slug = models.SlugField(max_length=255, unique=True, blank=True, null=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    favorites = models.ManyToManyField(User, related_name='favorite_mockups', blank=True)

    def __str__(self):
        return f"Mockup {self.id}"

    def save(self, *args, **kwargs):
        if not self.slug:
            # Generate slug from seo_title if available, otherwise from ID (will need to save first or use UUID if ID is None)
            # Since ID is auto-increment and might be None on first save, we might need a 2-step save or use UUID.
            # However, simpler approach: if seo_title exists, slugify it.
            # If not, we might generate it later or use a default.
            if self.seo_title:
                base_slug = slugify(self.seo_title)
                unique_slug = base_slug
                counter = 1
                while Mockup.objects.filter(slug=unique_slug).exclude(id=self.id).exists():
                    unique_slug = f"{base_slug}-{counter}"
                    counter += 1
                self.slug = unique_slug
            # If still no slug (no seo_title), we can leave it null for now or handle it when updated.

        super().save(*args, **kwargs)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['creator']),
            models.Index(fields=['is_public']),
            models.Index(fields=['status']),
            models.Index(fields=['created_at']),
        ]


class MockupLayer(models.Model):
    mockup = models.ForeignKey(Mockup, on_delete=models.CASCADE, related_name='layers')
    mask_image_path = models.CharField(max_length=1024, blank=True, null=True)
    original_mask_image_path = models.CharField(max_length=1024, blank=True, null=True)
    displacement_map_path = models.CharField(max_length=1024, blank=True, null=True)
    config_json = models.JSONField(default=dict, blank=True)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ['order']


class GenerationTask(models.Model):
    STATUS_CHOICES = [
        ('PENDING', 'Pending'),
        ('PROCESSING', 'Processing'),
        ('COMPLETED', 'Completed'),
        ('FAILED', 'Failed'),
    ]
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING')
    prompt = models.TextField()
    refactored_prompt = models.TextField(blank=True, null=True)
    masking_products = models.TextField(blank=True, null=True)
    image_url = models.URLField(blank=True, null=True)
    error_message = models.TextField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)


# SIGNALS for File Cleanup
from django.db.models.signals import post_delete
from django.dispatch import receiver
from apps.common.utils.r2 import delete_objects_async

@receiver(post_delete, sender=Mockup)
def cleanup_mockup_files(sender, instance, **kwargs):
    """
    Cleanup R2 files when a Mockup is deleted.
    Uses async deletion to avoid blocking the HTTP response.
    """
    keys_to_delete = [
        instance.base_image_path,
        instance.medium_base_image_path,
        instance.thumbnail_path,
        instance.preview_thumbnail_path,
        instance.upscaled_base_image_path,  # Was missing before!
    ]
    delete_objects_async(keys_to_delete)

@receiver(post_delete, sender=MockupLayer)
def cleanup_layer_files(sender, instance, **kwargs):
    """
    Cleanup R2 files when a MockupLayer is deleted.
    Uses async deletion to avoid blocking the HTTP response.
    """
    keys_to_delete = [
        instance.mask_image_path,
        instance.original_mask_image_path,
        instance.displacement_map_path,
    ]
    delete_objects_async(keys_to_delete)


class TaskStatistic(models.Model):
    """
    Records timing statistics for various AI tasks to calculate ETA.
    """
    TASK_TYPES = [
        ('prompt_enhance', 'Prompt Enhancement'),
        ('image_generation', 'Image Generation'),
        ('auto_mask', 'Auto Masking'),
        ('base_image_upload', 'Base Image Upload'),
    ]
    
    task_type = models.CharField(max_length=50, choices=TASK_TYPES, db_index=True)
    duration_seconds = models.FloatField()
    created_at = models.DateTimeField(auto_now_add=True)
    
    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['task_type', 'created_at']),
        ]
    
    def __str__(self):
        return f"{self.get_task_type_display()}: {self.duration_seconds:.1f}s"
