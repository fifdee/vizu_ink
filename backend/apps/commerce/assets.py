import hashlib
import io
import mimetypes
import re
import uuid
from pathlib import Path

from django.conf import settings
from django.db import transaction
from django.db.models import Sum
from .video import gallery_signature, inspect_video
from django.core.files.base import ContentFile
from PIL import Image, ImageOps, UnidentifiedImageError
from rest_framework.exceptions import ValidationError

from .models import ListingAsset
from .storage import require_storage
from .validation import DIGITAL_EXTENSIONS, MAX_FILE_SIZE


def add_asset(draft, upload, kind, *, source=None, source_path='', preview_entries=None):
    require_storage()
    if kind not in ('digital', 'reference', 'image', 'video'):
        raise ValidationError({'kind': 'Choose a download file, design reference or listing photo.'})
    if source and (kind != 'reference' or source.draft_id != draft.id or source.kind != 'digital'):
        raise ValidationError({'source': 'Previews must belong to a download in this listing.'})
    if preview_entries and kind != 'digital':
        raise ValidationError({'preview_entries': 'Archive contents belong to buyer downloads only.'})
    drive_download = kind == 'digital' and draft.delivery_method == 'google_drive'
    limit = settings.GOOGLE_DRIVE_MAX_FILES if drive_download else 100 if source else {'digital': 5, 'reference': 5, 'image': settings.ETSY_MAX_LISTING_IMAGES, 'video': 1}[kind]
    existing = draft.assets.filter(kind=kind, source=source) if kind == 'reference' else draft.assets.filter(kind=kind)
    if kind != 'video' and existing.count() >= limit:
        raise ValidationError({'file': f'You can add at most {limit} files of this type.'})
    max_size = settings.GOOGLE_DRIVE_MAX_FILE_SIZE if drive_download else MAX_FILE_SIZE
    if not upload or not 0 < upload.size <= max_size:
        raise ValidationError({'file': f'Each file must be nonempty and no larger than {max_size // (1024 * 1024)} MB.'})
    if drive_download and (existing.aggregate(total=Sum('size'))['total'] or 0) + upload.size > settings.GOOGLE_DRIVE_MAX_TOTAL_SIZE:
        raise ValidationError({'file': 'Google Drive products support up to 2 GB of downloads per listing.'})
    extension = Path(upload.name).suffix.lower().lstrip('.')
    if kind == 'digital' and not drive_download and extension not in DIGITAL_EXTENSIONS:
        raise ValidationError({'file': 'This format is not supported by Etsy. Package it in a ZIP file.'})
    stem = re.sub(r'[^A-Za-z0-9_-]', '_', Path(upload.name).stem).strip('_') or 'download'
    name = f'{stem[:69-len(extension)]}.{extension}'
    raw = upload.read() if kind != 'digital' else None
    width = height = None
    content_type = mimetypes.guess_type(name)[0] or 'application/octet-stream'
    if kind == 'video':
        if extension != 'mp4' or source_path != gallery_signature(draft) or not draft.assets.filter(kind='image').exists():
            raise ValidationError({'file': 'The gallery changed. Generate the video again before uploading.'})
        width, height = inspect_video(raw)
        content_type = 'video/mp4'
    elif kind != 'digital':
        try:
            with Image.open(io.BytesIO(raw)) as original:
                if original.format not in ('PNG', 'JPEG', 'WEBP') or original.width * original.height > 40_000_000:
                    raise ValueError()
                original.load()
                picture = ImageOps.exif_transpose(original)
                picture.thumbnail((4000, 4000))
                width, height = picture.size
                if min(width, height) < 50:
                    raise ValueError()
                output = io.BytesIO()
                if kind == 'reference':
                    picture.convert('RGBA').save(output, 'PNG')
                    extension, content_type = 'png', 'image/png'
                else:
                    # Etsy photos are opaque; remove metadata and flatten transparency.
                    canvas = Image.new('RGB', picture.size, 'white')
                    if picture.mode == 'RGBA':
                        canvas.paste(picture, mask=picture.getchannel('A'))
                    else:
                        canvas.paste(picture.convert('RGB'))
                    canvas.save(output, 'JPEG', quality=92)
                    extension, content_type = 'jpg', 'image/jpeg'
                raw = output.getvalue()
                name = f'{stem[:65]}.{extension}'
        except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
            raise ValidationError({'file': 'Upload a valid PNG, JPEG or WebP image (50 px minimum, up to 40 megapixels).'}) from None
    if kind != 'video' and existing.filter(name=name).exists():
        raise ValidationError({'file': f'A file named {name} is already included. Rename it before uploading.'})
    if kind == 'digital':
        hasher = hashlib.sha256()
        for chunk in upload.chunks():
            hasher.update(chunk)
        checksum = hasher.hexdigest()
        upload.seek(0)
    else:
        checksum = hashlib.sha256(raw).hexdigest()
    if existing.filter(checksum=checksum).exists() and not source and kind != 'video':
        raise ValidationError({'file': 'This file is already included.'})
    asset = ListingAsset(draft=draft, kind=kind, name=name, content_type=content_type, size=upload.size if kind == 'digital' else len(raw), checksum=checksum,
                         source=source, source_path=source_path, preview_entries=preview_entries or [],
                         width=width, height=height, rank=(draft.assets.filter(kind=kind).count() + 1))
    asset.file.save(f'products/{draft.user_id}/{draft.id}/{uuid.uuid4().hex}.{extension}', upload if kind == 'digital' else ContentFile(raw), save=False)
    try:
        asset.save()
        if kind == 'video':
            old = existing.exclude(pk=asset.pk)
            files = [item.file for item in old]
            old.delete()
            transaction.on_commit(lambda: [file.delete(save=False) for file in files])
    except Exception:
        asset.file.delete(save=False)
        raise
    return asset


def vision_image(asset):
    with asset.file.open('rb') as source, Image.open(source) as picture:
        picture = ImageOps.exif_transpose(picture).convert('RGBA')
        picture.thumbnail((1024, 1024))
        canvas = Image.new('RGB', picture.size, 'white')
        canvas.paste(picture, mask=picture.getchannel('A'))
        picture = canvas
        output = io.BytesIO()
        picture.save(output, 'JPEG', quality=85)
        return output.getvalue()
