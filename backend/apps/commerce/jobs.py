"""Database-backed jobs with durable checkpoints across worker restarts."""
import logging
from datetime import timedelta

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import APIException

from .ai import generate_suggestions
from .entitlements import reserve_listing_ai
from .etsy import EtsyClient, EtsyError
from .models import EtsyConnection, ListingDraft, ListingAIUsage
from .validation import validate_submission

logger = logging.getLogger(__name__)


def checkpoint(draft, value):
    draft.checkpoint = value
    draft.locked_at = timezone.now()
    draft.save(update_fields=['checkpoint', 'locked_at', 'updated_at'])


def listing_payload(details):
    payload = {k: v for k, v in details.items() if k not in ('properties', 'image_alt_texts')}
    payload.update({'type': 'download', 'is_customizable': False})
    for key in ('tags', 'materials'):
        if key in payload:
            payload[key] = ','.join(payload[key])
    for key in ('is_supply', 'is_customizable', 'should_auto_renew'):
        if key in payload:
            payload[key] = str(payload[key]).lower()
    return payload


def send_listing(draft):
    if draft.checkpoint == 'creating' and not draft.etsy_listing_id:
        raise EtsyError('Etsy may have created the draft. Find it in Shop Manager and link its listing ID below.', uncertain=True)
    conn = EtsyConnection.objects.filter(user=draft.user, connected=True).first()
    if not conn or conn.shop_id != draft.etsy_shop_id:
        raise EtsyError('Reconnect the Etsy shop selected when this listing was submitted.')
    details = validate_submission(draft, conn)
    delivery_kind = 'digital'
    if draft.delivery_method == 'google_drive':
        from .drive_delivery import prepare_delivery
        prepare_delivery(draft, conn, lambda value: checkpoint(draft, value))
        delivery_kind = 'delivery'
    client = EtsyClient(conn)
    base = f'/shops/{conn.shop_id}/listings'
    existing_listing = bool(draft.etsy_listing_id)
    if not draft.etsy_listing_id:
        checkpoint(draft, 'creating')
        result = client.request('POST', base, data=listing_payload(details))
        if not result.get('listing_id'):
            raise EtsyError('Etsy did not return the new listing ID. Check Shop Manager before continuing.', uncertain=True)
        draft.etsy_listing_id = result['listing_id']
        draft.save(update_fields=['etsy_listing_id', 'updated_at'])
    base += f'/{draft.etsy_listing_id}'
    checkpoint(draft, 'checking')
    remote = client.request('GET', f'/listings/{draft.etsy_listing_id}')
    if remote.get('shop_id') != conn.shop_id or remote.get('state') != 'draft':
        raise EtsyError('The connected Etsy listing must still be a draft in the selected shop.')
    if existing_listing:
        checkpoint(draft, 'updating')
        client.request('PATCH', base, data=listing_payload(details))
    # Recover uploads whose successful response was lost. This draft is frozen in Vizu after creation.
    files = client.request('GET', f'{base}/files').get('results', [])
    images = client.request('GET', f'/listings/{draft.etsy_listing_id}/images').get('results', [])
    expected_names = set(draft.assets.filter(kind=delivery_kind).values_list('name', flat=True))
    if any(file.get('filename') not in expected_names for file in files):
        raise EtsyError('This Etsy draft contains extra download files. Remove them in Etsy before resuming.')
    for asset in draft.assets.filter(kind__in=[delivery_kind, 'image']):
        key = 'listing_file_id' if asset.kind == delivery_kind else 'listing_image_id'
        existing = files if asset.kind == delivery_kind else images
        if asset.etsy_id and asset.etsy_id in {item[key] for item in existing}:
            continue
        matches = [f for f in files if f.get('filename') == asset.name] if asset.kind == delivery_kind else [p for p in images if p.get('rank') == asset.rank]
        if matches:
            if asset.kind == delivery_kind and matches[0].get('size_bytes', asset.size) != asset.size:
                raise EtsyError('A file in Etsy has a different size from the reviewed download. Check the file in Etsy before resuming.')
            asset.etsy_id = matches[0][key]
        else:
            endpoint, field = ('files', 'file') if asset.kind == delivery_kind else ('images', 'image')
            data = {'rank': asset.rank}
            if asset.kind == delivery_kind:
                data['name'] = asset.name
            else:
                data['alt_text'] = details.get('image_alt_texts', {}).get(str(asset.id), '')
            checkpoint(draft, f'upload:{asset.id}')
            with asset.file.open('rb') as source:
                response = client.request('POST', f'{base}/{endpoint}', data=data, files={field: (asset.name, source, asset.content_type)})
            if not response.get(key):
                raise EtsyError('Etsy did not confirm an uploaded file. Resume to check the existing draft.', uncertain=True)
            asset.etsy_id = response[key]
        asset.save(update_fields=['etsy_id'])
    video = draft.assets.filter(kind='video').first() if draft.video_enabled else None
    if video:
        videos_path = f'/listings/{draft.etsy_listing_id}/videos'
        videos = client.request('GET', videos_path).get('results', [])
        video_ids = {v['video_id'] for v in videos}
        if video.etsy_id not in video_ids:
            if videos:
                # Only recover a lost upload response when Vizu began with an empty video gallery.
                if not video.video_upload_started or len(videos) != 1:
                    raise EtsyError('This Etsy draft already has an unrecognized video. Remove it in Etsy before resuming.')
                video.etsy_id = videos[0]['video_id']
            else:
                if video.video_upload_started:
                    raise EtsyError('The previous video upload has an unknown outcome. Wait for Etsy to process it before resuming; no duplicate will be uploaded.')
                video.video_upload_started = True
                video.save(update_fields=['video_upload_started'])
                checkpoint(draft, f'video:{video.id}')
                try:
                    with video.file.open('rb') as source:
                        response = client.request('POST', f'{base}/videos', data={'name': video.name},
                                                  files={'video': (video.name, source, video.content_type)})
                except EtsyError as error:
                    if not error.uncertain:
                        video.video_upload_started = False
                        video.save(update_fields=['video_upload_started'])
                    raise
                if not response.get('video_id'):
                    raise EtsyError('Etsy did not confirm the video. Resume to check the existing draft.', uncertain=True)
                video.etsy_id = response['video_id']
            video.save(update_fields=['etsy_id'])
        videos = client.request('GET', videos_path).get('results', [])
        if not any(v.get('video_id') == video.etsy_id and v.get('video_state') == 'active' for v in videos):
            raise EtsyError('Etsy is still processing the video. Wait a moment, then resume sending.')
    for entry in details.get('properties', []):
        checkpoint(draft, 'attributes')
        client.update_listing_property(base, entry)
    checkpoint(draft, 'verifying')
    final = client.request('GET', f'/listings/{draft.etsy_listing_id}')
    files = client.request('GET', f'{base}/files').get('results', [])
    images = client.request('GET', f'/listings/{draft.etsy_listing_id}/images').get('results', [])
    # Etsy accepts `type` in writes, but returns `listing_type` in ShopListing reads.
    if final.get('shop_id') != conn.shop_id or final.get('state') != 'draft':
        raise EtsyError('The connected Etsy listing must still be a draft in the selected shop.')
    if final.get('listing_type') != 'download':
        raise EtsyError('Etsy has not confirmed a digital draft. Review it in Shop Manager.')
    if not {a.etsy_id for a in draft.assets.filter(kind=delivery_kind)} <= {f['listing_file_id'] for f in files} or not {a.etsy_id for a in draft.assets.filter(kind='image')} <= {i['listing_image_id'] for i in images}:
        raise EtsyError('Some files were not confirmed by Etsy. Resume to finish the draft.')


def process_next_job():
    cutoff = timezone.now() - timedelta(minutes=10)
    # Never re-run an abandoned mutation automatically: its outcome may be unknown.
    with transaction.atomic():
        stale = list(ListingDraft.objects.select_for_update().filter(status__in=['submitting', 'analyzing'], locked_at__lt=cutoff).values_list('pk', flat=True))
        ListingAIUsage.objects.filter(draft_id__in=stale, status='reserved').update(status='released')
        ListingDraft.objects.filter(pk__in=stale).update(status='uncertain', error='The worker stopped before confirming completion. Review the saved progress before resuming.', locked_at=None)
    candidate = ListingDraft.objects.filter(status__in=['submitting', 'analyzing'], locked_at=None).order_by('updated_at').first()
    if not candidate:
        return False
    if not ListingDraft.objects.filter(pk=candidate.pk, status=candidate.status, locked_at=None).update(locked_at=timezone.now()):
        return True  # Another worker won the claim.
    draft = ListingDraft.objects.get(pk=candidate.pk)
    reservation = None
    ai_succeeded = False
    try:
        if draft.status == 'analyzing':
            reservation = reserve_listing_ai(draft)
            checkpoint(draft, 'ai')
            draft.ai_suggestions = generate_suggestions(draft)
            draft.details = {**draft.details, **draft.ai_suggestions['details']}
            draft.title = draft.details.get('title', '')
            if draft.step != 2:
                draft.step = 4
            draft.rights_confirmed = False
            draft.status = 'editing'
            draft.error = ''
            ai_succeeded = True
        else:
            send_listing(draft)
            draft.status = 'complete'
            draft.error = ''
        draft.checkpoint = ''
    except APIException as error:
        draft.status = 'uncertain' if getattr(error, 'uncertain', False) and not draft.etsy_listing_id else 'attention'
        draft.error = str(error.detail)
        if isinstance(error, EtsyError):
            step = error.operation or {
                'creating': 'Creating Etsy draft', 'checking': 'Checking Etsy draft',
                'updating': 'Updating listing details', 'upload': 'Uploading a listing file or photo',
                'video': 'Uploading listing video', 'attributes': 'Saving category attributes',
                'verifying': 'Verifying Etsy draft',
            }.get(draft.checkpoint.split(':')[0], 'Preparing listing for Etsy')
            draft.error = f'{step} failed. {draft.error}'
            # Log before clearing checkpoints for a rejected creation request.
            logger.warning('Etsy submission failed; draft=%s; shop=%s; listing=%s; checkpoint=%s; status=%s; ref=%s',
                           draft.pk, draft.etsy_shop_id, draft.etsy_listing_id, draft.checkpoint,
                           error.http_status, error.diagnostic_id)
        if draft.status != 'uncertain' and not draft.etsy_listing_id:
            draft.checkpoint = ''
    except Exception as error:
        # Exception messages/locals can contain provider payloads or credentials.
        logger.error('Commerce job failed for draft %s; checkpoint %s; exception %s',
                     draft.pk, draft.checkpoint, type(error).__name__)
        draft.status = 'uncertain' if draft.checkpoint == 'creating' else 'attention'
        draft.error = 'The operation stopped unexpectedly. Review the saved progress before resuming.'
    finally:
        with transaction.atomic():
            if reservation:
                reservation.status = 'succeeded' if ai_succeeded else 'released'
                reservation.metrics = {k: draft.ai_suggestions[k] for k in ('model', 'duration_ms', 'model_ms', 'usage') if k in draft.ai_suggestions} if ai_succeeded else {}
                reservation.save(update_fields=['status', 'metrics'])
            draft.locked_at = None
            draft.revision += 1
            draft.save(update_fields=['status', 'error', 'checkpoint', 'locked_at', 'revision', 'ai_suggestions', 'details', 'title', 'step', 'rights_confirmed', 'updated_at'])
    return True
