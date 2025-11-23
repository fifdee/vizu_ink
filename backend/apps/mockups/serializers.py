"""
Serializers for mockups app.
"""
import json
from rest_framework import serializers
from .models import Mockup


class MockupSerializer(serializers.ModelSerializer):
    creator_username = serializers.CharField(source='creator.username', read_only=True)
    base_image_url = serializers.SerializerMethodField()

    class Meta:
        model = Mockup
        fields = ('id', 'name', 'tags', 'base_image', 'base_image_url', 'mask_image',
                  'thumbnail', 'preview_thumbnail', 'config_json', 'is_public', 'created_at', 'updated_at',
                  'creator_username')
        read_only_fields = ('id', 'created_at', 'updated_at', 'base_image_url',
                           'creator_username')
        extra_kwargs = {'base_image': {'required': False}}

    def get_base_image_url(self, obj):
        if obj.base_image:
            request = self.context.get('request')
            if request:
                return request.build_absolute_uri(obj.base_image.url)
            return obj.base_image.url
        return None

    def validate_base_image(self, value):
        if value and value.size > 10 * 1024 * 1024:
            raise serializers.ValidationError("Rozmiar pliku nie może przekraczać 10MB")
        return value

    def validate(self, data):
        if 'config_json' in data:
            config_json = data.get('config_json')

            # Handle empty string or whitespace-only string
            if not config_json or (isinstance(config_json, str) and not config_json.strip()):
                data['config_json'] = {}
            # Handle string that needs to be parsed to dict
            elif isinstance(config_json, str):
                try:
                    data['config_json'] = json.loads(config_json)
                except json.JSONDecodeError:
                    raise serializers.ValidationError({
                        'config_json': 'Invalid JSON format'
                    })

        return data


class MockupCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Mockup
        fields = ('id', 'name', 'tags', 'base_image', 'config_json', 'is_public')

    def validate(self, data):
        config_json = data.get('config_json')

        # Handle empty string or whitespace-only string
        if not config_json or (isinstance(config_json, str) and not config_json.strip()):
            data['config_json'] = {}
        # Handle string that needs to be parsed to dict
        elif isinstance(config_json, str):
            try:
                data['config_json'] = json.loads(config_json)
            except json.JSONDecodeError:
                raise serializers.ValidationError({
                    'config_json': 'Invalid JSON format'
                })

        return data

    def create(self, validated_data):
        validated_data['creator'] = self.context['request'].user
        return super().create(validated_data)


class MockupListSerializer(serializers.ModelSerializer):
    creator_username = serializers.CharField(source='creator.username', read_only=True)
    base_image_url = serializers.SerializerMethodField()

    class Meta:
        model = Mockup
        fields = ('id', 'name', 'tags', 'thumbnail', 'preview_thumbnail', 'base_image_url', 'mask_image', 'is_public',
                  'created_at', 'creator_username')
        read_only_fields = fields

    def get_base_image_url(self, obj):
        if obj.base_image:
            request = self.context.get('request')
            if request:
                return request.build_absolute_uri(obj.base_image.url)
            return obj.base_image.url
        return None


class PublicMockupSerializer(serializers.ModelSerializer):
    creator_username = serializers.CharField(source='creator.username', read_only=True)
    base_image_url = serializers.SerializerMethodField()

    class Meta:
        model = Mockup
        fields = ('id', 'name', 'tags', 'base_image_url', 'mask_image', 'thumbnail', 'preview_thumbnail',
                  'config_json', 'created_at', 'creator_username')
        read_only_fields = fields

    def get_base_image_url(self, obj):
        if obj.base_image:
            request = self.context.get('request')
            if request:
                return request.build_absolute_uri(obj.base_image.url)
            return obj.base_image.url
        return None
