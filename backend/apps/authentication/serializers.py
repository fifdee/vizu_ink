"""
Serializers for authentication app.
"""
from django.contrib.auth.models import User
from rest_framework import serializers


class UserSerializer(serializers.ModelSerializer):
    profile = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ('id', 'username', 'email', 'first_name', 'last_name', 'profile')

    def get_profile(self, obj):
        return {
            'role': obj.profile.role,
            'full_name': obj.profile.full_name,
            'avatar_url': obj.profile.avatar_url,
            'created_at': obj.profile.created_at,
        }
