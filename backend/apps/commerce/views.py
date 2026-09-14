import hmac
import json
import secrets
from datetime import timedelta
from urllib.parse import urlencode

from django.conf import settings
from django.db import IntegrityError, transaction
from django.http import FileResponse, HttpResponseRedirect
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import action, api_view, permission_classes, throttle_classes
from rest_framework.exceptions import ValidationError
from rest_framework.generics import get_object_or_404
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.viewsets import ModelViewSet

from .entitlements import can_use_listing_ai, listing_ai_quota, reserve_listing_ai
from .assets import add_asset
from .etsy import (EtsyClient, EtsyError, authorization_url, configured, decrypt, digest,
                   encrypt, exchange_token, taxonomy_nodes, taxonomy_properties, token_values)
from .models import EtsyConnection, ListingDraft, OAuthAttempt, DriveProductUpload
from .serializers import AssetUploadMetadataSerializer, AssetSerializer, DraftSerializer, DraftSummarySerializer
from .storage import storage_ready
from .validation import validate_submission


class CommerceThrottle(UserRateThrottle):
    scope = 'commerce'
    rate = '120/hour'

    def allow_request(self, request, view):
        # Job polling and authenticated image reads must not consume the mutation quota.
        return request.method in ('GET', 'HEAD', 'OPTIONS') or super().allow_request(request, view)


class AIThrottle(UserRateThrottle):
    scope = 'commerce_ai'
    rate = '10/hour'


def conflict(text):
    error = ValidationError({'detail': text})
    error.status_code = 409
    return error


@api_view(['GET', 'DELETE'])
def connection(request):
    conn = EtsyConnection.objects.filter(user=request.user).first()
    if request.method == 'DELETE':
        with transaction.atomic():
            if ListingDraft.objects.filter(user=request.user, status='submitting').exists():
                raise conflict('Wait for the current Etsy submission to finish before disconnecting.')
            if conn:
                conn.connected = False
                conn.access_token = ''
                conn.refresh_token = ''
                conn.save(update_fields=['connected', 'access_token', 'refresh_token', 'updated_at'])
            OAuthAttempt.objects.filter(user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
    from .drive_views import state as drive_state
    return Response({
        'drive': drive_state(request.user),
        'configured': configured(), 'ai_configured': bool(settings.GOOGLE_GEMINI_API_KEY), 'storage_ready': storage_ready(),
        'max_images': settings.ETSY_MAX_LISTING_IMAGES,
        'can_use_listing_ai': can_use_listing_ai(request.user),
        'ai_quota': listing_ai_quota(request.user),
        'shop': {'shop_id': conn.shop_id, 'name': conn.shop_name, 'currency': conn.currency,
                 'url': f'https://www.etsy.com/shop/{conn.shop_name}'} if conn and conn.connected else None,
    })


@api_view(['POST'])
@throttle_classes([CommerceThrottle])
def connect(request):
    if not configured():
        raise EtsyError('Etsy integration is awaiting configuration by the Vizu administrator.')
    state, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
    OAuthAttempt.objects.filter(expires_at__lt=timezone.now()).delete()
    OAuthAttempt.objects.filter(user=request.user).delete()
    OAuthAttempt.objects.create(user=request.user, state_hash=digest(state), verifier=encrypt(verifier), expires_at=timezone.now() + timedelta(minutes=10))
    # First-party bridge works even when the API and frontend are on different sites.
    # Both URLs derive from the registered callback, never a client-provided return URL.
    bridge = settings.ETSY_REDIRECT_URI.rsplit('/callback/', 1)[0] + '/begin/'
    return Response({'url': bridge + '?' + urlencode({'state': state})})


def oauth_redirect(result):
    response = HttpResponseRedirect(settings.FRONTEND_URL.rstrip('/') + '/#shops?' + urlencode({'etsy': result}))
    response['Cache-Control'] = 'no-store'
    response['Referrer-Policy'] = 'no-referrer'
    response.delete_cookie('vizu_etsy_oauth', path=reverse('etsy-callback'))
    return response


@api_view(['GET'])
@permission_classes([AllowAny])
def begin(request):
    state = request.query_params.get('state', '')
    with transaction.atomic():
        attempt = OAuthAttempt.objects.select_for_update().filter(state_hash=digest(state), expires_at__gt=timezone.now(), browser_hash='').first()
        if not attempt:
            return oauth_redirect('expired')
        browser = secrets.token_urlsafe(32)
        attempt.browser_hash = digest(browser)
        attempt.save(update_fields=['browser_hash'])
        response = HttpResponseRedirect(authorization_url(state, decrypt(attempt.verifier)))
    response.set_cookie('vizu_etsy_oauth', browser, max_age=600, httponly=True, secure=not settings.DEBUG, samesite='Lax', path=reverse('etsy-callback'))
    response['Cache-Control'] = 'no-store'
    response['Referrer-Policy'] = 'no-referrer'
    return response


@api_view(['GET'])
@permission_classes([AllowAny])
def callback(request):
    state = request.query_params.get('state', '')
    with transaction.atomic():
        attempt = OAuthAttempt.objects.select_for_update().filter(state_hash=digest(state), expires_at__gt=timezone.now()).first()
        browser = request.COOKIES.get('vizu_etsy_oauth', '')
        if not attempt or not browser or not hmac.compare_digest(attempt.browser_hash, digest(browser)):
            return oauth_redirect('expired')
        user, verifier = attempt.user, decrypt(attempt.verifier)
        attempt.delete()  # Consume once, including denial and token-exchange failure.
    if request.query_params.get('error') or not request.query_params.get('code'):
        return oauth_redirect('cancelled')
    try:
        token = exchange_token(grant_type='authorization_code', redirect_uri=settings.ETSY_REDIRECT_URI,
                               code=request.query_params['code'], code_verifier=verifier)
        values = token_values(token)
        etsy_user_id = int(token['access_token'].split('.')[0])
        shop = EtsyClient(access_token=token['access_token']).request('GET', f'/users/{etsy_user_id}/shops')
        if not shop.get('shop_id') or shop.get('user_id') != etsy_user_id or not shop.get('currency_code'):
            return oauth_redirect('no-shop')
        with transaction.atomic():
            existing = EtsyConnection.objects.select_for_update().filter(user=user).first()
            if existing and existing.shop_id != shop['shop_id'] and ListingDraft.objects.filter(user=user, status='submitting').exists():
                return oauth_redirect('busy')
            EtsyConnection.objects.update_or_create(user=user, defaults={
                **values, 'etsy_user_id': etsy_user_id, 'shop_id': shop['shop_id'],
                'shop_name': shop['shop_name'], 'currency': shop['currency_code'], 'connected': True,
            })
    except IntegrityError:
        return oauth_redirect('already-linked')
    except (EtsyError, ValueError, KeyError, TypeError):
        return oauth_redirect('failed')
    return oauth_redirect('connected')


@api_view(['GET'])
def taxonomy(request):
    return Response(taxonomy_nodes())


@api_view(['GET'])
def properties(request, taxonomy_id):
    return Response([p for p in taxonomy_properties(taxonomy_id) if p.get('supports_attributes')])


class ListingViewSet(ModelViewSet):
    serializer_class = DraftSerializer
    throttle_classes = [CommerceThrottle]
    http_method_names = ['get', 'post', 'patch', 'delete', 'head', 'options']
    pagination_class = None

    def get_serializer_class(self):
        return DraftSummarySerializer if self.action == 'list' else DraftSerializer

    def get_queryset(self):
        return ListingDraft.objects.filter(user=self.request.user).prefetch_related('assets')

    def perform_create(self, serializer):
        if ListingDraft.objects.filter(user=self.request.user).count() >= 200:
            raise ValidationError('You have reached the limit of 200 saved listings. Remove unused drafts first.')
        conn = EtsyConnection.objects.filter(user=self.request.user, connected=True).first()
        serializer.save(user=self.request.user, details={'quantity': 999, 'tags': [], 'materials': [], 'properties': [],
                                                        'is_supply': False, 'should_auto_renew': False, 'who_made': 'i_did', 'when_made': '2020_2026'}, currency=conn.currency if conn else '')

    def locked_draft(self):
        return get_object_or_404(ListingDraft.objects.select_for_update(), pk=self.kwargs['pk'], user=self.request.user)

    def require_editable(self, draft, allow_remote=False):
        if draft.status not in ('editing', 'attention') or (draft.etsy_listing_id and not allow_remote):
            raise conflict('This listing is locked while a task is running or after sending to Etsy. Review its saved status.')

    def require_revision(self, draft):
        if self.request.data.get('revision') != draft.revision:
            raise conflict('This draft changed in another tab. Reload it before saving or sending.')

    def partial_update(self, request, *args, **kwargs):
        with transaction.atomic():
            draft = self.locked_draft()
            self.require_editable(draft, allow_remote=True)
            self.require_revision(draft)
            if draft.etsy_listing_id and ('delivery_method' in request.data or 'video_enabled' in request.data or 'image_order' in request.data or ('step' in request.data and request.data['step'] not in (3, 4))):
                raise conflict('Files and photos are frozen after creating the Etsy draft. You can still correct its listing details.')
            submitted_alt_texts = request.data.get('details', {}).get('image_alt_texts') if isinstance(request.data.get('details'), dict) else None
            if draft.etsy_listing_id and submitted_alt_texts is not None and submitted_alt_texts != draft.details.get('image_alt_texts', {}):
                raise conflict('Photo descriptions are frozen after creating the Etsy draft.')
            serializer = self.get_serializer(draft, data=request.data, partial=True)
            serializer.is_valid(raise_exception=True)
            if 'image_order' in request.data:
                order = request.data['image_order']
                assets = {str(a.id): a for a in draft.assets.filter(kind='image')}
                if not isinstance(order, list) or any(not isinstance(item, str) for item in order) or len(order) != len(assets) or set(order) != set(assets):
                    raise ValidationError({'image_order': 'Include every listing photo exactly once.'})
                for rank, asset_id in enumerate(order, 1):
                    assets[asset_id].rank = rank
                    assets[asset_id].save(update_fields=['rank'])
            conn = EtsyConnection.objects.filter(user=request.user, connected=True).first()
            changed = any(field in request.data for field in ('details', 'product_notes', 'product_keywords', 'language', 'image_order', 'video_enabled', 'delivery_method'))
            serializer.save(revision=draft.revision + 1, status='editing', error='',
                            rights_confirmed=False if changed else serializer.validated_data.get('rights_confirmed', draft.rights_confirmed),
                            currency=conn.currency if conn else draft.currency)
            return Response(self.get_serializer(draft).data)

    def destroy(self, request, *args, **kwargs):
        with transaction.atomic():
            draft = self.locked_draft()
            if draft.status not in ('editing', 'attention', 'complete'):
                raise conflict('Wait for the operation to finish or resolve its uncertain outcome before removing this listing.')
            files = [a.file for a in draft.assets.all()]
            draft.delete()
            transaction.on_commit(lambda: [file.delete(save=False) for file in files])
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=['post'], url_path='drive-upload')
    def drive_upload(self, request, pk=None):
        from .direct_uploads import create_url
        from django.db.models import Sum
        with transaction.atomic():
            draft = self.locked_draft()
            self.require_editable(draft)
            if draft.delivery_method != 'google_drive' or draft.drive_folder_id:
                raise conflict('Choose Google Drive delivery before uploading product files.')
            size, name = request.data.get('size'), request.data.get('name')
            if type(size) is not int or not 0 < size <= settings.GOOGLE_DRIVE_MAX_FILE_SIZE or not isinstance(name, str) or not 1 <= len(name) <= 255:
                raise ValidationError('Provide a filename and a file size up to 500 MB.')
            pending = DriveProductUpload.objects.filter(draft=draft, asset=None, expires_at__gt=timezone.now())
            files = draft.assets.filter(kind='digital')
            if files.count() + pending.count() >= settings.GOOGLE_DRIVE_MAX_FILES or (files.aggregate(total=Sum('size'))['total'] or 0) + (pending.aggregate(total=Sum('size'))['total'] or 0) + size > settings.GOOGLE_DRIVE_MAX_TOTAL_SIZE:
                raise ValidationError('This listing has reached its file limit. Pending uploads expire after 30 minutes.')
            upload = DriveProductUpload.objects.create(draft=draft, name=name, size=size,
                key=f'pending-products/{draft.user_id}/{draft.pk}/{secrets.token_hex(24)}', expires_at=timezone.now() + timedelta(minutes=30))
            return Response({'id': str(upload.pk), 'url': create_url(upload)})

    @action(detail=True, methods=['post'], url_path=r'drive-upload/(?P<upload_id>[0-9a-f-]+)/complete')
    def complete_drive_upload(self, request, pk=None, upload_id=None):
        from .direct_uploads import finish
        with transaction.atomic():
            draft = self.locked_draft()
            self.require_editable(draft)
            if draft.delivery_method != 'google_drive' or draft.drive_folder_id:
                raise conflict('Google Drive files are no longer editable.')
            upload = get_object_or_404(DriveProductUpload, pk=upload_id, draft=draft)
            asset = finish(upload)
            draft.revision += 1
            draft.rights_confirmed = False
            draft.save(update_fields=['revision', 'rights_confirmed', 'updated_at'])
            return Response(AssetSerializer(asset).data)

    @action(detail=True, methods=['post'], parser_classes=[MultiPartParser])
    def assets(self, request, pk=None):
        with transaction.atomic():
            draft = self.locked_draft()
            self.require_editable(draft)
            if draft.drive_folder_id:
                raise conflict('Product delivery files are frozen after preparation in Google Drive.')
            metadata = {key: request.data[key] for key in ('source', 'source_path') if key in request.data}
            if 'preview_entries' in request.data:
                try:
                    metadata['preview_entries'] = json.loads(request.data['preview_entries'])
                except (TypeError, ValueError):
                    raise ValidationError({'preview_entries': 'Provide a valid archive inventory.'})
            validator = AssetUploadMetadataSerializer(data=metadata)
            validator.is_valid(raise_exception=True)
            metadata = validator.validated_data
            if metadata.get('source'):
                metadata['source'] = get_object_or_404(draft.assets, pk=metadata['source'], kind='digital')
            asset = add_asset(draft, request.FILES.get('file'), request.data.get('kind'), **metadata)
            draft.revision += 1
            draft.rights_confirmed = False
            draft.save(update_fields=['revision', 'rights_confirmed', 'updated_at'])
        return Response(AssetSerializer(asset).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['patch'], url_path=r'assets/(?P<asset_id>[0-9a-f-]+)/previews')
    def preview_inventory(self, request, pk=None, asset_id=None):
        with transaction.atomic():
            draft = self.locked_draft()
            self.require_editable(draft)
            asset = get_object_or_404(draft.assets, pk=asset_id, kind='digital')
            validator = AssetUploadMetadataSerializer(data={'preview_entries': request.data.get('preview_entries', [])})
            validator.is_valid(raise_exception=True)
            asset.preview_entries = validator.validated_data['preview_entries']
            asset.save(update_fields=['preview_entries'])
            draft.revision += 1
            draft.save(update_fields=['revision', 'updated_at'])
        return Response(AssetSerializer(asset).data)

    @action(detail=True, methods=['delete'], url_path=r'assets/(?P<asset_id>[0-9a-f-]+)')
    def remove_asset(self, request, pk=None, asset_id=None):
        with transaction.atomic():
            draft = self.locked_draft()
            self.require_editable(draft)
            if draft.drive_folder_id:
                raise conflict('Product delivery files are frozen after preparation in Google Drive.')
            asset = get_object_or_404(draft.assets, pk=asset_id)
            files, kind = [asset.file, *[p.file for p in asset.previews.all()]], asset.kind
            asset.delete()
            transaction.on_commit(lambda: [file.delete(save=False) for file in files])
            for rank, remaining in enumerate(draft.assets.filter(kind=kind), 1):
                remaining.rank = rank
                remaining.save(update_fields=['rank'])
            draft.revision += 1
            draft.rights_confirmed = False
            draft.save(update_fields=['revision', 'rights_confirmed', 'updated_at'])
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=['get'], url_path=r'assets/(?P<asset_id>[0-9a-f-]+)/content')
    def content(self, request, pk=None, asset_id=None):
        asset = get_object_or_404(self.get_object().assets, pk=asset_id)
        response = FileResponse(asset.file.open('rb'), content_type=asset.content_type, as_attachment=asset.kind == 'digital', filename=asset.name)
        response['Cache-Control'] = 'private, no-store'
        response['X-Content-Type-Options'] = 'nosniff'
        response['Content-Security-Policy'] = "default-src 'none'; sandbox"
        return response

    @action(detail=True, methods=['post'], throttle_classes=[AIThrottle])
    def suggest(self, request, pk=None):
        from .ai_inputs import input_signature
        with transaction.atomic():
            draft = self.locked_draft()
            self.require_editable(draft)
            if request.data.get('automatic') is True and draft.ai_suggestions.get('input_signature') == input_signature(draft):
                return Response(self.get_serializer(draft).data)
            if not settings.GOOGLE_GEMINI_API_KEY:
                raise ValidationError('AI suggestions are not configured. You can enter the details manually.')
            if not draft.assets.filter(kind='digital').exists() or not (draft.assets.filter(kind__in=['reference', 'image']).exists() or draft.assets.filter(kind='digital', content_type__in=['image/png', 'image/jpeg']).exists()):
                raise ValidationError('Add a download file and at least one design reference or listing photo.')
            if not configured():
                raise ValidationError('Etsy must be configured before AI can suggest a valid category and attributes.')
            reserve_listing_ai(draft)
            draft.status, draft.checkpoint, draft.error = 'analyzing', 'ai', ''
            draft.revision += 1
            draft.save(update_fields=['status', 'checkpoint', 'error', 'revision', 'updated_at'])
        return Response(self.get_serializer(draft).data, status=status.HTTP_202_ACCEPTED)

    @action(detail=True, methods=['post'])
    def edit(self, request, pk=None):
        with transaction.atomic():
            draft = self.locked_draft()
            if draft.status != 'attention' or not draft.etsy_listing_id:
                raise conflict('Only an incomplete Etsy draft can be reopened for corrections.')
            self.require_revision(draft)
            draft.status, draft.step, draft.rights_confirmed = 'editing', 3, False
            draft.revision += 1
            draft.save(update_fields=['status', 'step', 'rights_confirmed', 'revision', 'updated_at'])
        return Response(self.get_serializer(draft).data)

    @action(detail=True, methods=['post'])
    def submit(self, request, pk=None):
        with transaction.atomic():
            draft = self.locked_draft()
            if draft.status in ('submitting', 'complete'):
                return Response(self.get_serializer(draft).data)
            if draft.status == 'analyzing' or (draft.status == 'uncertain' and not draft.etsy_listing_id):
                raise conflict('Resolve the unfinished operation before sending this draft again.')
            self.require_revision(draft)
            conn = EtsyConnection.objects.filter(user=request.user, connected=True).first()
            if not conn:
                raise ValidationError('Connect your Etsy shop first.')
            if draft.etsy_shop_id and draft.etsy_shop_id != conn.shop_id:
                raise ValidationError('Reconnect the Etsy shop originally selected for this listing.')
            validate_submission(draft, conn)
            draft.status, draft.error, draft.locked_at = 'submitting', '', None
            draft.etsy_shop_id, draft.currency = conn.shop_id, conn.currency
            draft.revision += 1
            draft.save(update_fields=['status', 'error', 'locked_at', 'etsy_shop_id', 'currency', 'revision', 'updated_at'])
        return Response(self.get_serializer(draft).data, status=status.HTTP_202_ACCEPTED)

    @action(detail=True, methods=['post'])
    def reconcile(self, request, pk=None):
        with transaction.atomic():
            draft = self.locked_draft()
            if draft.status != 'uncertain':
                raise conflict('This listing does not need reconciliation.')
            if draft.checkpoint == 'ai':
                draft.status, draft.checkpoint, draft.error = 'editing', '', ''
            else:
                try:
                    listing_id = int(request.data.get('listing_id', 0))
                    if listing_id < 1:
                        raise ValueError()
                except (ValueError, TypeError):
                    raise ValidationError({'listing_id': 'Enter the numeric Etsy listing ID from Shop Manager.'}) from None
                conn = EtsyConnection.objects.filter(user=request.user, connected=True, shop_id=draft.etsy_shop_id).first()
                if not conn:
                    raise ValidationError('Reconnect the original Etsy shop.')
                remote = EtsyClient(conn).request('GET', f'/listings/{listing_id}')
                if remote.get('shop_id') != conn.shop_id or remote.get('state') != 'draft' or remote.get('title') != draft.title or remote.get('description') != draft.details.get('description'):
                    raise ValidationError('This is not a matching draft in the selected Etsy shop.')
                if ListingDraft.objects.filter(etsy_listing_id=listing_id).exclude(pk=draft.pk).exists():
                    raise ValidationError('This Etsy listing is already linked to another Vizu draft.')
                draft.etsy_listing_id, draft.status, draft.error = listing_id, 'attention', ''
            draft.revision += 1
            draft.save(update_fields=['etsy_listing_id', 'status', 'checkpoint', 'error', 'revision', 'updated_at'])
        return Response(self.get_serializer(draft).data)
