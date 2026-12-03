import re
import unicodedata
from decimal import Decimal

from django.conf import settings
from rest_framework import serializers

from .etsy import taxonomy_nodes, taxonomy_properties

DIGITAL_EXTENSIONS = {'bmp', 'doc', 'gif', 'jpeg', 'jpg', 'mobi', 'mov', 'mp3', 'mpeg', 'pdf', 'png', 'psp', 'rtf', 'stl', 'txt', 'zip', 'epub', 'ibook'}
MAX_FILE_SIZE = 20 * 1024 * 1024
WHEN_MADE = ['2020_2026', '2010_2019', '2007_2009', 'before_2007', '2000_2006', '1990s', '1980s', '1970s', '1960s', '1950s', '1940s', '1930s', '1920s', '1910s', '1900s', '1800s', '1700s', 'before_1700']


class PropertySerializer(serializers.Serializer):
    property_id = serializers.IntegerField(min_value=1)
    value_ids = serializers.ListField(child=serializers.IntegerField(min_value=1), max_length=20, default=list)
    values = serializers.ListField(child=serializers.CharField(max_length=255), max_length=20, default=list)
    scale_id = serializers.IntegerField(min_value=1, required=False, allow_null=True)


class DetailsSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=140, allow_blank=True, required=False)
    description = serializers.CharField(max_length=20000, allow_blank=True, required=False)
    price = serializers.DecimalField(max_digits=8, decimal_places=2, min_value=Decimal('0.20'), max_value=Decimal('50000'), allow_null=True, required=False)
    quantity = serializers.IntegerField(min_value=1, max_value=999, required=False)
    taxonomy_id = serializers.IntegerField(min_value=1, allow_null=True, required=False)
    tags = serializers.ListField(child=serializers.CharField(max_length=20), max_length=13, required=False)
    materials = serializers.ListField(child=serializers.CharField(max_length=45), max_length=13, required=False)
    who_made = serializers.ChoiceField(choices=['', 'i_did', 'someone_else', 'collective'], required=False)
    when_made = serializers.ChoiceField(choices=['', *WHEN_MADE], required=False)
    is_supply = serializers.BooleanField(required=False)
    should_auto_renew = serializers.BooleanField(required=False)
    properties = PropertySerializer(many=True, required=False)
    image_alt_texts = serializers.DictField(child=serializers.CharField(max_length=500, allow_blank=True), required=False)

    def validate_tags(self, tags):
        if len({tag.casefold() for tag in tags}) != len(tags):
            raise serializers.ValidationError('Tags must be unique.')
        if any(not all(char.isalnum() or char in " '-" for char in tag) for tag in tags):
            raise serializers.ValidationError('Use letters, numbers, spaces, apostrophes or hyphens in tags.')
        return tags

    def validate_title(self, value):
        if re.search(r'[\x00-\x1f\x7f]', value):
            raise serializers.ValidationError('Remove control characters from the title.')
        if any(unicodedata.category(char)[0] not in ('L', 'P')
               and unicodedata.category(char) not in ('Nd', 'Sm', 'Zs')
               and char not in '™©®' for char in value):
            raise serializers.ValidationError('Use letters, numbers, punctuation, mathematical symbols or spaces in the title; remove emoji and unsupported symbols.')
        if any(value.count(char) > 1 for char in '%:&+'):
            raise serializers.ValidationError('Use each of %, :, & and + at most once in the title.')
        return value

    def validate_materials(self, values):
        if any(unicodedata.category(char)[0] != 'L'
               and unicodedata.category(char) not in ('Nd', 'Zs')
               for value in values for char in value):
            raise serializers.ValidationError('Use only letters, numbers and spaces in materials. Enter file formats separately, for example PNG, JPG.')
        return values


def validate_properties(taxonomy_id, selected, *, require_all=True):
    definitions = {p['property_id']: p for p in taxonomy_properties(taxonomy_id) if p.get('supports_attributes')}
    seen = set()
    result = []
    for entry in selected:
        pid = entry['property_id']
        if pid not in definitions or pid in seen:
            raise serializers.ValidationError({'properties': 'Choose valid, unique attributes for this category.'})
        seen.add(pid)
        definition = definitions[pid]
        allowed = {v['value_id']: v for v in definition.get('possible_values', [])}
        ids = entry.get('value_ids', [])
        values = entry.get('values', [])
        if allowed:
            if not ids or any(v not in allowed for v in ids):
                raise serializers.ValidationError({'properties': f"Choose a supported value for {definition['display_name']}."})
            values = [allowed[v]['name'] for v in ids]
        elif not values:
            raise serializers.ValidationError({'properties': f"Enter a value for {definition['display_name']}."})
        limit = (definition.get('max_values_allowed') or 20) if definition.get('is_multivalued') else 1
        if len(ids or values) > limit or len(ids) != len(set(ids)):
            raise serializers.ValidationError({'properties': f"Too many or repeated values for {definition['display_name']}."})
        normalized = {'property_id': pid, 'value_ids': ids, 'values': values}
        scales = {s['scale_id'] for s in definition.get('scales', [])}
        if scales:
            if entry.get('scale_id') not in scales:
                raise serializers.ValidationError({'properties': f"Choose a unit for {definition['display_name']}."})
            normalized['scale_id'] = entry['scale_id']
            if any(allowed[v].get('scale_id') not in (None, normalized['scale_id']) for v in ids):
                raise serializers.ValidationError({'properties': 'The attribute value does not match its unit.'})
        result.append(normalized)
    missing = [p['display_name'] for pid, p in definitions.items() if p.get('is_required') and pid not in seen and not p.get('selected_values')]
    if require_all and missing:
        raise serializers.ValidationError({'properties': 'Required: ' + ', '.join(missing)})
    return result


def validate_submission(draft, connection):
    serializer = DetailsSerializer(data=draft.details)
    serializer.is_valid(raise_exception=True)
    details = serializer.validated_data
    required = ['title', 'description', 'price', 'quantity', 'taxonomy_id', 'who_made', 'when_made']
    missing = [field for field in required if not details.get(field)]
    if missing:
        raise serializers.ValidationError({field: 'Complete this field before sending to Etsy.' for field in missing})
    if not draft.rights_confirmed:
        raise serializers.ValidationError({'rights_confirmed': 'Confirm the product rights and review the listing first.'})
    digital = list(draft.assets.filter(kind='digital'))
    images = list(draft.assets.filter(kind='image'))
    limit = settings.GOOGLE_DRIVE_MAX_FILES if draft.delivery_method == 'google_drive' else 5
    if not 1 <= len(digital) <= limit or not 1 <= len(images) <= settings.ETSY_MAX_LISTING_IMAGES:
        raise serializers.ValidationError({'assets': f'Add 1–{limit} download files and 1–{settings.ETSY_MAX_LISTING_IMAGES} listing photos.'})
    if draft.delivery_method == 'google_drive':
        from .drive import configured
        from .models import GoogleDriveConnection
        conn = GoogleDriveConnection.objects.filter(user=draft.user, connected=True).first()
        if not configured() or not conn or (draft.drive_account_id and draft.drive_account_id != conn.account_id):
            raise serializers.ValidationError({'delivery': 'Connect the Google Drive account for this listing before sending.'})
    elif any(a.size > MAX_FILE_SIZE or a.name.rsplit('.', 1)[-1].lower() not in DIGITAL_EXTENSIONS for a in digital):
        raise serializers.ValidationError({'assets': 'Etsy download files must use supported formats and be no larger than 20 MB.'})
    if draft.video_enabled:
        from .video import gallery_signature
        if not draft.assets.filter(kind='video', source_path=gallery_signature(draft)).exists():
            raise serializers.ValidationError({'video': 'Generate a video from the current gallery, or turn off listing video in the Listing video step.'})
    if draft.currency and draft.currency != connection.currency:
        raise serializers.ValidationError({'currency': 'The shop currency changed. Review and save the price again.'})
    if details['taxonomy_id'] not in {node['id'] for node in taxonomy_nodes()}:
        raise serializers.ValidationError({'taxonomy_id': 'Choose a valid Etsy category.'})
    details['properties'] = validate_properties(details['taxonomy_id'], details.get('properties', []))
    return details
