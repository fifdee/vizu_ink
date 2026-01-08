"""
Serializers for the common app.
"""
from rest_framework import serializers
from .models import SupportMessage


class SupportMessageCreateSerializer(serializers.ModelSerializer):
    """Serializer for user submission of support messages."""
    
    class Meta:
        model = SupportMessage
        fields = ['email', 'subject', 'message', 'category']


class SupportMessageSerializer(serializers.ModelSerializer):
    """Full serializer for admin viewing of support messages."""
    
    category_display = serializers.CharField(source='get_category_display', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    
    class Meta:
        model = SupportMessage
        fields = [
            'id', 'email', 'subject', 'message', 'category', 'category_display',
            'status', 'status_display', 'admin_response', 'created_at', 'responded_at', 'user'
        ]
        read_only_fields = ['id', 'created_at', 'responded_at', 'user']


class SupportMessageRespondSerializer(serializers.Serializer):
    """Serializer for admin response to a support message."""
    
    response = serializers.CharField()
