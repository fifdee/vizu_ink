from rest_framework import serializers

from .models import ListingAsset, ListingDraft
from .validation import DetailsSerializer


class AssetSerializer(serializers.ModelSerializer):
    class Meta:
        model = ListingAsset
        fields = ['id', 'kind', 'name', 'content_type', 'size', 'width', 'height', 'rank', 'etsy_id', 'source', 'source_path', 'preview_entries']
        read_only_fields = fields


class DraftSummarySerializer(serializers.ModelSerializer):
    asset_count = serializers.IntegerField(source='assets.count', read_only=True)

    class Meta:
        model = ListingDraft
        fields = ['id', 'title', 'status', 'etsy_listing_id', 'asset_count', 'updated_at']


class DraftSerializer(serializers.ModelSerializer):
    ai_input_signature = serializers.SerializerMethodField()

    def get_ai_input_signature(self, draft):
        from .ai_inputs import input_signature
        return input_signature(draft)

    gallery_signature = serializers.SerializerMethodField()

    def get_gallery_signature(self, draft):
        from .video import gallery_signature
        return gallery_signature(draft)

    assets = AssetSerializer(many=True, read_only=True)
    details = DetailsSerializer(required=False)
    asset_count = serializers.IntegerField(source='assets.count', read_only=True)
    language = serializers.ChoiceField(choices=['en', 'pl', 'de', 'fr', 'es', 'it', 'nl', 'pt'], required=False)
    product_notes = serializers.CharField(max_length=5000, allow_blank=True, required=False)
    product_keywords = serializers.ListField(child=serializers.CharField(max_length=40), max_length=20, required=False)
    step = serializers.IntegerField(min_value=1, max_value=4, required=False)
    currency = serializers.CharField(read_only=True)

    class Meta:
        model = ListingDraft
        fields = ['id', 'title', 'details', 'product_notes', 'product_keywords', 'language', 'step', 'revision', 'rights_confirmed', 'video_enabled', 'ai_input_signature', 'gallery_signature', 'ai_suggestions',
                  'status', 'etsy_shop_id', 'etsy_listing_id', 'currency', 'error', 'assets', 'asset_count', 'created_at', 'updated_at']
        read_only_fields = ['id', 'title', 'revision', 'ai_suggestions', 'status', 'etsy_shop_id', 'etsy_listing_id', 'error', 'created_at', 'updated_at']

    def update(self, instance, validated_data):
        if 'details' in validated_data:
            # JSONField must not retain Decimal instances.
            details = {**instance.details, **validated_data['details']}
            if details.get('price') is not None:
                details['price'] = str(details['price'])
            validated_data['details'] = details
            validated_data['title'] = details.get('title', '')
        return super().update(instance, validated_data)


class PreviewEntrySerializer(serializers.Serializer):
    name = serializers.CharField(max_length=500)
    preview = serializers.BooleanField()


class AssetUploadMetadataSerializer(serializers.Serializer):
    source = serializers.UUIDField(required=False)
    source_path = serializers.CharField(max_length=500, required=False, allow_blank=True)
    preview_entries = PreviewEntrySerializer(many=True, max_length=100, required=False)
