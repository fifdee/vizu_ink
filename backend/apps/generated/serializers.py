"""
Serializers for generated app.
"""
from rest_framework import serializers
from .models import GeneratedMockup


class GeneratedMockupSerializer(serializers.ModelSerializer):
    mockup_name = serializers.CharField(source='mockup.name', read_only=True)
    mockup_id = serializers.IntegerField(source='mockup.id', read_only=True)

    class Meta:
        model = GeneratedMockup
        fields = ('id', 'mockup_id', 'mockup_name', 'generation_config', 'created_at')
        read_only_fields = ('id', 'created_at', 'mockup_name', 'mockup_id')
