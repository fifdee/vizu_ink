"""Large downloads bypass HTTP proxy limits using temporary private R2 uploads."""
import hashlib
import mimetypes
import re
from pathlib import Path

from django.conf import settings
from django.db.models import Sum
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from .models import ListingAsset
from .storage import private_storage, require_storage


def client():
    require_storage()
    storage = private_storage()
    if not settings.ETSY_PRIVATE_BUCKET_NAME or not hasattr(storage, 'connection'):
        raise ValidationError('Direct uploads require the private R2 bucket configuration.')
    return storage.connection.meta.client


def create_url(upload):
    return client().generate_presigned_url('put_object', Params={
        'Bucket': settings.ETSY_PRIVATE_BUCKET_NAME, 'Key': upload.key,
        'ContentType': 'application/octet-stream', 'ContentLength': upload.size,
    }, ExpiresIn=1800)


def finish(upload):
    if upload.asset_id:
        return upload.asset
    if upload.expires_at <= timezone.now():
        raise ValidationError('The upload session expired. Upload the file again.')
    draft = upload.draft
    originals = draft.assets.filter(kind='digital')
    if originals.count() >= settings.GOOGLE_DRIVE_MAX_FILES or (originals.aggregate(total=Sum('size'))['total'] or 0) + upload.size > settings.GOOGLE_DRIVE_MAX_TOTAL_SIZE:
        raise ValidationError('This listing has reached its Google Drive file limit.')
    storage = private_storage()
    s3 = client()
    bucket = settings.ETSY_PRIVATE_BUCKET_NAME
    # Copy to an immutable key first: the browser cannot alter the final object using its upload URL.
    if not upload.final_key:
        upload.final_key = f'products/{draft.user_id}/{draft.pk}/{upload.pk}'
        upload.save(update_fields=['final_key'])
    s3.copy_object(Bucket=bucket, Key=upload.final_key, CopySource={'Bucket': bucket, 'Key': upload.key})
    info = s3.head_object(Bucket=bucket, Key=upload.final_key)
    if info['ContentLength'] != upload.size:
        s3.delete_object(Bucket=bucket, Key=upload.final_key)
        raise ValidationError('The uploaded file size does not match. Try uploading again.')
    hasher = hashlib.sha256()
    with storage.open(upload.final_key, 'rb') as source:
        while chunk := source.read(8 * 1024 * 1024):
            hasher.update(chunk)
    extension = Path(upload.name).suffix.lower().lstrip('.')
    stem = re.sub(r'[^A-Za-z0-9_-]', '_', Path(upload.name).stem).strip('_') or 'download'
    name = f'{stem[:69-len(extension)]}.{extension}'
    if originals.filter(name=name).exists() or originals.filter(checksum=hasher.hexdigest()).exists():
        s3.delete_object(Bucket=bucket, Key=upload.final_key)
        raise ValidationError('This product file is already included. Remove the duplicate or rename it.')
    asset = ListingAsset.objects.create(draft=draft, kind='digital', name=name, size=upload.size, file=upload.final_key,
        checksum=hasher.hexdigest(), content_type=mimetypes.guess_type(upload.name)[0] or 'application/octet-stream', rank=originals.count() + 1)
    upload.asset = asset
    upload.save(update_fields=['asset'])
    # Temporary objects expire through the pending-products/ bucket lifecycle rule.
    return asset
