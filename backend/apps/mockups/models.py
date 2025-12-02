"""
Models for mockups app.
"""
from django.db import models
from django.contrib.auth.models import User
from PIL import Image
import io
import uuid
from django.core.files.base import ContentFile


class Mockup(models.Model):
    creator = models.ForeignKey(User, on_delete=models.CASCADE, related_name='mockups')

    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('approved', 'Approved'),
        ('rejected', 'Rejected'),
    ]

    tags = models.JSONField(default=list, blank=True)
    base_image = models.ImageField(upload_to='mockups/base/', blank=True, null=True)
    base_image_url = models.URLField(blank=True)
    config_json = models.JSONField(default=dict)
    mask_image = models.ImageField(upload_to='mockups/masks/', blank=True, null=True)
    thumbnail = models.ImageField(upload_to='mockups/thumbnails/', blank=True, null=True)
    preview_thumbnail = models.ImageField(upload_to='mockups/previews/', blank=True, null=True)
    is_public = models.BooleanField(default=True)
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default='pending')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def save(self, *args, **kwargs):
        self.base_image_url = self.base_image.url if self.base_image else ''
        super().save(*args, **kwargs)

    def __str__(self):
        return f"Mockup {self.id}"

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['creator']),
            models.Index(fields=['is_public']),
            models.Index(fields=['status']),
            models.Index(fields=['created_at']),
        ]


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
    image_url = models.URLField(blank=True, null=True)
    error_message = models.TextField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

