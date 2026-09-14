"""Prepare Drive products first; Etsy receives only the small delivery PDF."""
import hashlib
import uuid

from django.core.files.base import ContentFile
from django.db import transaction

from .delivery_pdf import build_delivery_pdf
from .drive import DriveClient, DriveError
from .models import GoogleDriveConnection, ListingAsset


def prepare_delivery(draft, shop, heartbeat):
    conn = GoogleDriveConnection.objects.filter(user=draft.user, connected=True).first()
    if not conn or (draft.drive_account_id and draft.drive_account_id != conn.account_id):
        raise DriveError('Reconnect the Google Drive account used for this listing before sending.')
    client = DriveClient(conn)
    # Persist Google-generated IDs BEFORE creating anything remotely. Retrying uses the same IDs.
    with transaction.atomic():
        conn = GoogleDriveConnection.objects.select_for_update().get(pk=conn.pk)
        if not conn.root_folder_id:
            conn.root_folder_id = client.reserve_id()
            conn.save(update_fields=['root_folder_id'])
    client.folder(conn.root_folder_id, 'Vizu.ink')
    if not draft.drive_folder_id:
        draft.drive_account_id = conn.account_id
        draft.drive_folder_id = client.reserve_id()
        draft.save(update_fields=['drive_account_id', 'drive_folder_id', 'updated_at'])
    client.folder(draft.drive_folder_id, f'{shop.shop_name} - {draft.title[:100]} - {str(draft.pk)[:8]}', conn.root_folder_id)
    originals = list(draft.assets.filter(kind='digital'))
    links = []
    for index, asset in enumerate(originals, 1):
        heartbeat(f'drive:{index}:{len(originals)}')
        if not asset.drive_file_id:
            asset.drive_file_id = client.reserve_id()
            asset.save(update_fields=['drive_file_id'])
        client.upload(asset, draft.drive_folder_id, lambda: heartbeat(f'drive:{index}:{len(originals)}'))
    # The application root stays private. Only this listing's folder is link-shared.
    heartbeat('drive:sharing')
    client.share_folder(draft.drive_folder_id)
    for asset in originals:
        links.append({'name': asset.name, 'url': client.link(asset.drive_file_id)})
    existing = draft.assets.filter(kind='delivery').first()
    if existing:
        return existing
    heartbeat('drive:pdf')
    content = build_delivery_pdf(shop.shop_name, draft.title, links, client.link(draft.drive_folder_id, folder=True))
    asset = ListingAsset(draft=draft, kind='delivery', name='Your-downloads.pdf', content_type='application/pdf', size=len(content),
                         checksum=hashlib.sha256(content).hexdigest(), rank=1)
    asset.file.save(f'products/{draft.user_id}/{draft.pk}/{uuid.uuid4().hex}.pdf', ContentFile(content), save=False)
    try:
        asset.save()
    except Exception:
        asset.file.delete(save=False)
        raise
    return asset
