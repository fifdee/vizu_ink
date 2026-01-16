"""
Serializers for mockups app.
"""
import json
from rest_framework import serializers
from .models import Mockup, MockupLayer
from apps.common.utils.r2 import generate_presigned_get_url, delete_object


class MockupLayerSerializer(serializers.ModelSerializer):
    mask_image_url = serializers.SerializerMethodField()
    original_mask_image_url = serializers.SerializerMethodField()
    displacement_map_url = serializers.SerializerMethodField()

    class Meta:
        model = MockupLayer
        fields = ('id', 'mask_image_path', 'mask_image_url', 'original_mask_image_path', 'original_mask_image_url', 'displacement_map_path', 'displacement_map_url', 'config_json', 'order')

    def get_mask_image_url(self, obj):
        return generate_presigned_get_url(obj.mask_image_path)

    def get_original_mask_image_url(self, obj):
        return generate_presigned_get_url(obj.original_mask_image_path)

    def get_displacement_map_url(self, obj):
        return generate_presigned_get_url(obj.displacement_map_path)


class MockupSerializer(serializers.ModelSerializer):
    creator_username = serializers.CharField(source='creator.username', read_only=True)
    base_image_url = serializers.SerializerMethodField()
    medium_base_image_url = serializers.SerializerMethodField()
    upscaled_base_image_url = serializers.SerializerMethodField()
    thumbnail_url = serializers.SerializerMethodField()
    preview_thumbnail_url = serializers.SerializerMethodField()
    layers = MockupLayerSerializer(many=True, read_only=True)
    is_favorited = serializers.SerializerMethodField()

    class Meta:
        model = Mockup
        fields = ('id', 'tags', 'base_image_path', 'base_image_url', 'medium_base_image_path', 'medium_base_image_url', 'upscaled_base_image_path', 'upscaled_base_image_url',
                  'thumbnail_path', 'thumbnail_url',  
                  'preview_thumbnail_path', 'preview_thumbnail_url', 
                  'is_public', 'created_at', 'updated_at', 'status',
                  'creator_username', 'layers', 'is_favorited', 'upscale_status', 'auto_mask_status')
        read_only_fields = ('id', 'created_at', 'updated_at', 'base_image_url', 'medium_base_image_url', 'upscaled_base_image_url', 'thumbnail_url', 'preview_thumbnail_url',
                           'creator_username', 'auto_mask_status')

    def get_base_image_url(self, obj):
        return generate_presigned_get_url(obj.base_image_path)

    def get_medium_base_image_url(self, obj):
        return generate_presigned_get_url(obj.medium_base_image_path)

    def get_upscaled_base_image_url(self, obj):
        return generate_presigned_get_url(obj.upscaled_base_image_path)

    def get_thumbnail_url(self, obj):
        return generate_presigned_get_url(obj.thumbnail_path)

    def get_preview_thumbnail_url(self, obj):
        return generate_presigned_get_url(obj.preview_thumbnail_path)

    def get_is_favorited(self, obj):
        try:
            request = self.context.get('request')
            if request and request.user.is_authenticated:
                return obj.favorites.filter(id=request.user.id).exists()
        except:
            pass
        return False

    def update(self, instance, validated_data):
        # Handle layer updates
        request_data = self.context['request'].data
        layers_data = request_data.get('layers')

        # Capture old paths for cleanup
        old_preview_path = instance.preview_thumbnail_path
        old_base_image_path = instance.base_image_path
        old_medium_base_image_path = instance.medium_base_image_path
        old_thumbnail_path = instance.thumbnail_path

        # Update Mockup fields
        instance = super().update(instance, validated_data)

        # Cleanup old files if changed
        if old_preview_path and instance.preview_thumbnail_path and old_preview_path != instance.preview_thumbnail_path:
            try:
                delete_object(old_preview_path)
            except Exception as e:
                print(f"Failed to delete old preview: {e}")

        if old_base_image_path and instance.base_image_path and old_base_image_path != instance.base_image_path:
            try:
                delete_object(old_base_image_path)
            except Exception as e:
                print(f"Failed to delete old base image: {e}")

        if old_medium_base_image_path and instance.medium_base_image_path and old_medium_base_image_path != instance.medium_base_image_path:
            try:
                delete_object(old_medium_base_image_path)
            except Exception as e:
                print(f"Failed to delete old medium base image: {e}")

        # Helper to delete upscaled file if it exists and wasn't manually replaced (though it's usually managed by task)
        # For now, we don't have update logic for upscaled path via serializer, but good to know.
        
        if old_thumbnail_path and instance.thumbnail_path and old_thumbnail_path != instance.thumbnail_path:
            try:
                delete_object(old_thumbnail_path)
            except Exception as e:
                print(f"Failed to delete old thumbnail: {e}")

        # Update Layers
        if layers_data:
            # parsing logic if it came as a string (though DRF usually handles JSON, FormData might send it as string)
            if isinstance(layers_data, str):
                try:
                    layers_data = json.loads(layers_data)
                except json.JSONDecodeError:
                    print("Error decoding layers JSON")
                    layers_data = []

            # Current layers map {id: layer_obj}
            current_layers = {layer.id: layer for layer in instance.layers.all()}
            
            # Keep track of processed layer IDs to identify deletions if we choose to implement sync
            # For now, we will update/create. We won't delete layers that are not in the list unless explicitly requested, 
            # BUT the user requirement says "Layer 1 cannot be deleted". 
            # If we want to support deleting Layer 2, we need sync logic.
            
            processed_ids = []

            for index, layer_data in enumerate(layers_data):
                layer_id = layer_data.get('id')
                layer_obj = None

                # Checking for existing layer to handle file cleanup
                if layer_id and int(layer_id) in current_layers:
                    layer_obj = current_layers[int(layer_id)]
                    
                    # CLEANUP: Check if files are being replaced and delete old ones
                    if 'mask_image_path' in layer_data and layer_data['mask_image_path'] != layer_obj.mask_image_path:
                         if layer_obj.mask_image_path:
                             try:
                                 delete_object(layer_obj.mask_image_path)
                             except Exception as e:
                                 print(f"Failed to delete old mask: {e}")

                    if 'displacement_map_path' in layer_data and layer_data['displacement_map_path'] != layer_obj.displacement_map_path:
                         if layer_obj.displacement_map_path:
                             try:
                                 delete_object(layer_obj.displacement_map_path)
                             except Exception as e:
                                 print(f"Failed to delete old displacement map: {e}")

                else:
                    layer_obj = MockupLayer(mockup=instance)
                
                # Update fields
                layer_defaults = {
                    'order': index,
                    'config_json': layer_data.get('config_json', {})
                }
                
                if 'mask_image_path' in layer_data:
                    layer_defaults['mask_image_path'] = layer_data['mask_image_path']
                
                if 'displacement_map_path' in layer_data:
                    layer_defaults['displacement_map_path'] = layer_data['displacement_map_path']

                # Assign values
                for key, value in layer_defaults.items():
                    setattr(layer_obj, key, value)
                
                layer_obj.save()
                processed_ids.append(layer_obj.id)

            # Delete layers not in the list (SYNC)
            for existing_id, existing_layer in current_layers.items():
                if existing_id not in processed_ids:
                    # Clean up files before deletion
                    if existing_layer.mask_image_path:
                        try:
                            delete_object(existing_layer.mask_image_path)
                        except:
                            pass
                    if existing_layer.displacement_map_path:
                         try:
                             delete_object(existing_layer.displacement_map_path)
                         except:
                             pass
                             
                    existing_layer.delete()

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
    medium_base_image_url = serializers.SerializerMethodField()
    upscaled_base_image_url = serializers.SerializerMethodField()
    thumbnail_url = serializers.SerializerMethodField()
    preview_thumbnail_url = serializers.SerializerMethodField()
    layers = MockupLayerSerializer(many=True, read_only=True)
    is_favorited = serializers.SerializerMethodField()

    class Meta:
        model = Mockup
        fields = ('id', 'tags', 'thumbnail_path', 'thumbnail_url', 
                  'preview_thumbnail_path', 'preview_thumbnail_url', 
                  'base_image_path', 'base_image_url', 'medium_base_image_path', 'medium_base_image_url', 'upscaled_base_image_path', 'upscaled_base_image_url',
                  'is_public', 'created_at', 'creator_username', 'status', 'layers', 'is_favorited', 'upscale_status', 'auto_mask_status',
                  'seo_title', 'seo_description', 'slug')
        read_only_fields = fields

    def get_base_image_url(self, obj):
        return generate_presigned_get_url(obj.base_image_path)

    def get_medium_base_image_url(self, obj):
        return generate_presigned_get_url(obj.medium_base_image_path)

    def get_upscaled_base_image_url(self, obj):
        return generate_presigned_get_url(obj.upscaled_base_image_path)

    def get_thumbnail_url(self, obj):
        return generate_presigned_get_url(obj.thumbnail_path)

    def get_preview_thumbnail_url(self, obj):
        return generate_presigned_get_url(obj.preview_thumbnail_path)

    def get_is_favorited(self, obj):
        try:
            request = self.context.get('request')
            if request and request.user.is_authenticated:
                return obj.favorites.filter(id=request.user.id).exists()
        except:
            pass
        return False


class PublicMockupSerializer(serializers.ModelSerializer):
    creator_username = serializers.CharField(source='creator.username', read_only=True)
    base_image_url = serializers.SerializerMethodField()
    medium_base_image_url = serializers.SerializerMethodField()
    upscaled_base_image_url = serializers.SerializerMethodField()
    thumbnail_url = serializers.SerializerMethodField()
    preview_thumbnail_url = serializers.SerializerMethodField()
    layers = MockupLayerSerializer(many=True, read_only=True)
    is_favorited = serializers.SerializerMethodField()

    class Meta:
        model = Mockup
        fields = ('id', 'tags', 'base_image_path', 'base_image_url', 'medium_base_image_path', 'medium_base_image_url', 'upscaled_base_image_path', 'upscaled_base_image_url',
                  'thumbnail_path', 'thumbnail_url', 
                  'preview_thumbnail_path', 'preview_thumbnail_url',
                  'created_at', 'creator_username', 'status', 'layers', 'is_favorited', 'upscale_status', 'auto_mask_status',
                  'seo_title', 'seo_description', 'slug')
        read_only_fields = fields

    def get_base_image_url(self, obj):
        return generate_presigned_get_url(obj.base_image_path)

    def get_medium_base_image_url(self, obj):
        return generate_presigned_get_url(obj.medium_base_image_path)

    def get_upscaled_base_image_url(self, obj):
        return generate_presigned_get_url(obj.upscaled_base_image_path)

    def get_thumbnail_url(self, obj):
        return generate_presigned_get_url(obj.thumbnail_path)

    def get_preview_thumbnail_url(self, obj):
        return generate_presigned_get_url(obj.preview_thumbnail_path)

    def get_is_favorited(self, obj):
        request = self.context.get('request')
        if request and request.user.is_authenticated:
            return obj.favorites.filter(id=request.user.id).exists()
        return False
