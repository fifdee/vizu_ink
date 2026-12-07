"""
Serializers for authentication app.
"""
from django.contrib.auth.models import User
from rest_framework import serializers
from dj_rest_auth.registration.serializers import RegisterSerializer


class EmailRegisterSerializer(RegisterSerializer):
    # dj-rest-auth can require username when it is absent from SIGNUP_FIELDS.
    # Allauth generates the internal username when saving an email-only signup.
    username = None
    email = serializers.EmailField(required=True)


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
