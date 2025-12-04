"""
Serializers for mockups app.
"""
import json
from rest_framework import serializers
from .models import Mockup, MockupLayer
from apps.common.utils.r2 import generate_presigned_get_url, delete_object


class MockupLayerSerializer(serializers.ModelSerializer):
    mask_image_url = serializers.SerializerMethodField()
    displacement_map_url = serializers.SerializerMethodField()

    class Meta:
        model = MockupLayer
        fields = ('id', 'mask_image_path', 'mask_image_url', 'displacement_map_path', 'displacement_map_url', 'config_json', 'order')

    def get_mask_image_url(self, obj):
        return generate_presigned_get_url(obj.mask_image_path)

    def get_displacement_map_url(self, obj):
        return generate_presigned_get_url(obj.displacement_map_path)


class MockupSerializer(serializers.ModelSerializer):
    creator_username = serializers.CharField(source='creator.username', read_only=True)
    base_image_url = serializers.SerializerMethodField()
    thumbnail_url = serializers.SerializerMethodField()
    preview_thumbnail_url = serializers.SerializerMethodField()
    layers = MockupLayerSerializer(many=True, read_only=True)

    class Meta:
        model = Mockup
        fields = ('id', 'tags', 'base_image_path', 'base_image_url', 
                  'thumbnail_path', 'thumbnail_url', 
                  'preview_thumbnail_path', 'preview_thumbnail_url', 
                  'is_public', 'created_at', 'updated_at',
                  'creator_username', 'layers')
        read_only_fields = ('id', 'created_at', 'updated_at', 'base_image_url', 'thumbnail_url', 'preview_thumbnail_url',
                           'creator_username')

    def get_base_image_url(self, obj):
        return generate_presigned_get_url(obj.base_image_path)

    def get_thumbnail_url(self, obj):
        return generate_presigned_get_url(obj.thumbnail_path)

    def get_preview_thumbnail_url(self, obj):
        return generate_presigned_get_url(obj.preview_thumbnail_path)

    def update(self, instance, validated_data):
        # Handle layer updates (config_json, mask_image_path)
        # We assume single layer for now as per current app logic
        
        # Extract layer-specific data from initial_data because they might not be in validated_data if not in fields
        request_data = self.context['request'].data
        
        config_json = request_data.get('config_json')
        mask_image_path = request_data.get('mask_image_path')
        displacement_map_path = request_data.get('displacement_map_path')

        # Capture old paths for cleanup
        old_preview_path = instance.preview_thumbnail_path
        old_mask_path = instance.layers.first().mask_image_path if instance.layers.exists() else None

        # Update Mockup fields
        print(f"DEBUG: update request_data keys: {request_data.keys()}")
        print(f"DEBUG: update validated_data keys: {validated_data.keys()}")
        if 'preview_thumbnail_path' in request_data:
            print(f"DEBUG: preview_thumbnail_path in request: {request_data['preview_thumbnail_path']}")
        
        instance = super().update(instance, validated_data)

        # Cleanup old preview
        if old_preview_path and instance.preview_thumbnail_path and old_preview_path != instance.preview_thumbnail_path:
            try:
                delete_object(old_preview_path)
                print(f"Deleted old preview: {old_preview_path}")
            except Exception as e:
                print(f"Failed to delete old preview: {e}")

        # Update Layer
        layer = instance.layers.first()
        if not layer:
            # Create if missing (shouldn't happen but good for safety)
            layer = MockupLayer.objects.create(mockup=instance)
        
        if config_json is not None:
            if isinstance(config_json, str):
                try:
                    layer.config_json = json.loads(config_json)
                except:
                    pass # Keep as is or handle error
            else:
                layer.config_json = config_json
        
        if mask_image_path:
            layer.mask_image_path = mask_image_path
            
        if displacement_map_path:
            layer.displacement_map_path = displacement_map_path
            
        layer.save()

        # Cleanup old mask
        if old_mask_path and layer.mask_image_path and old_mask_path != layer.mask_image_path:
             try:
                delete_object(old_mask_path)
                print(f"Deleted old mask: {old_mask_path}")
             except Exception as e:
                print(f"Failed to delete old mask: {e}")

        return instance


class MockupCreateSerializer(serializers.ModelSerializer):
    # Optional initial layer data (paths)
    mask_image_path = serializers.CharField(write_only=True, required=False)
    displacement_map_path = serializers.CharField(write_only=True, required=False)
    config_json = serializers.JSONField(write_only=True, required=False)

    class Meta:
        model = Mockup
        fields = ('id', 'tags', 'base_image_path', 'is_public', 'mask_image_path', 'displacement_map_path', 'config_json')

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
        
        mask_image_path = validated_data.pop('mask_image_path', None)
        displacement_map_path = validated_data.pop('displacement_map_path', None)
        config_json = validated_data.pop('config_json', {})
        
        mockup = super().create(validated_data)
        
        # Create default first layer
        MockupLayer.objects.create(
            mockup=mockup,
            mask_image_path=mask_image_path,
            displacement_map_path=displacement_map_path,
            config_json=config_json
        )
        
        return mockup


class MockupListSerializer(serializers.ModelSerializer):
    creator_username = serializers.CharField(source='creator.username', read_only=True)
    base_image_url = serializers.SerializerMethodField()
    thumbnail_url = serializers.SerializerMethodField()
    preview_thumbnail_url = serializers.SerializerMethodField()
    layers = MockupLayerSerializer(many=True, read_only=True)

    class Meta:
        model = Mockup
        fields = ('id', 'tags', 'thumbnail_path', 'thumbnail_url', 
                  'preview_thumbnail_path', 'preview_thumbnail_url', 
                  'base_image_path', 'base_image_url', 
                  'is_public', 'created_at', 'creator_username', 'status', 'layers')
        read_only_fields = fields

    def get_base_image_url(self, obj):
        return generate_presigned_get_url(obj.base_image_path)

    def get_thumbnail_url(self, obj):
        return generate_presigned_get_url(obj.thumbnail_path)

    def get_preview_thumbnail_url(self, obj):
        return generate_presigned_get_url(obj.preview_thumbnail_path)


class PublicMockupSerializer(serializers.ModelSerializer):
    creator_username = serializers.CharField(source='creator.username', read_only=True)
    base_image_url = serializers.SerializerMethodField()
    thumbnail_url = serializers.SerializerMethodField()
    preview_thumbnail_url = serializers.SerializerMethodField()
    layers = MockupLayerSerializer(many=True, read_only=True)

    class Meta:
        model = Mockup
        fields = ('id', 'tags', 'base_image_path', 'base_image_url', 
                  'thumbnail_path', 'thumbnail_url', 
                  'preview_thumbnail_path', 'preview_thumbnail_url',
                  'created_at', 'creator_username', 'layers')
        read_only_fields = fields

    def get_base_image_url(self, obj):
        return generate_presigned_get_url(obj.base_image_path)

    def get_thumbnail_url(self, obj):
        return generate_presigned_get_url(obj.thumbnail_path)

    def get_preview_thumbnail_url(self, obj):
        return generate_presigned_get_url(obj.preview_thumbnail_path)
