"""
Models for the common app.
"""
from django.db import models
from django.contrib.auth import get_user_model

User = get_user_model()


class SupportMessage(models.Model):
    """Model to store user feedback, bug reports, and feature requests."""
    
    CATEGORY_CHOICES = [
        ('bug', 'Bug Report'),
        ('feature', 'Feature Request'),
        ('other', 'Other'),
    ]
    
    STATUS_CHOICES = [
        ('unanswered', 'Unanswered'),
        ('answered', 'Answered'),
    ]
    
    email = models.EmailField()
    subject = models.CharField(max_length=255)
    message = models.TextField()
    category = models.CharField(max_length=50, choices=CATEGORY_CHOICES, default='other')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='unanswered')
    admin_response = models.TextField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    responded_at = models.DateTimeField(blank=True, null=True)
    user = models.ForeignKey(
        User, 
        on_delete=models.SET_NULL, 
        null=True, 
        blank=True,
        related_name='support_messages'
    )
    
    class Meta:
        ordering = ['-created_at']
    
    def __str__(self):
        return f"[{self.get_status_display()}] {self.subject} - {self.email}"
