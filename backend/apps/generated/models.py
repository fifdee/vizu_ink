"""
Models for generated app.
"""
from django.db import models
from django.contrib.auth.models import User
from apps.mockups.models import Mockup


class GeneratedMockup(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='generated_mockups')
    mockup = models.ForeignKey(Mockup, on_delete=models.CASCADE, related_name='generated')
    generation_config = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f'{self.user.username} - {self.mockup.name}'

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['user']),
            models.Index(fields=['mockup']),
            models.Index(fields=['created_at']),
        ]
