"""OAuth uses one-time state, PKCE and a first-party, browser-bound callback."""
import hmac
import secrets
from datetime import timedelta
from urllib.parse import urlencode

from django.conf import settings
from django.db import transaction
from django.http import HttpResponseRedirect
from django.urls import reverse
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from . import drive
from .etsy import digest
from .models import GoogleDriveConnection, GoogleDriveOAuthAttempt, ListingDraft
from .views import CommerceThrottle, conflict


def state(user):
    conn = GoogleDriveConnection.objects.filter(user=user, connected=True).first()
    return {'configured': drive.configured(), 'account': {'email': conn.email} if conn else None,
            'max_files': settings.GOOGLE_DRIVE_MAX_FILES, 'max_file_size': settings.GOOGLE_DRIVE_MAX_FILE_SIZE}


@api_view(['GET', 'DELETE'])
def connection(request):
    if request.method == 'DELETE':
        with transaction.atomic():
            conn = GoogleDriveConnection.objects.select_for_update().filter(user=request.user).first()
            if ListingDraft.objects.filter(user=request.user, delivery_method='google_drive', status='submitting').exists():
                raise conflict('Wait for the current Google Drive delivery to finish before disconnecting.')
            if conn:
                conn.connected = False
                conn.access_token = conn.refresh_token = ''
                conn.save(update_fields=['connected', 'access_token', 'refresh_token'])
            GoogleDriveOAuthAttempt.objects.filter(user=request.user).delete()
        return Response(status=204)
    return Response(state(request.user))


@api_view(['POST'])
@throttle_classes([CommerceThrottle])
def connect(request):
    if not drive.configured():
        raise drive.DriveError('Google Drive is awaiting configuration by the Vizu administrator.')
    token, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
    GoogleDriveOAuthAttempt.objects.filter(expires_at__lt=timezone.now()).delete()
    GoogleDriveOAuthAttempt.objects.filter(user=request.user).delete()
    GoogleDriveOAuthAttempt.objects.create(user=request.user, state_hash=digest(token), verifier=drive.encrypt(verifier), expires_at=timezone.now() + timedelta(minutes=10))
    bridge = settings.GOOGLE_DRIVE_REDIRECT_URI.rsplit('/callback/', 1)[0] + '/begin/'
    return Response({'url': bridge + '?' + urlencode({'state': token})})


def redirect(result):
    response = HttpResponseRedirect(settings.FRONTEND_URL.rstrip('/') + '/#shops?' + urlencode({'drive': result}))
    response['Cache-Control'] = 'no-store'
    response['Referrer-Policy'] = 'no-referrer'
    response.delete_cookie('vizu_drive_oauth', path=reverse('drive-callback'))
    return response


@api_view(['GET'])
@permission_classes([AllowAny])
def begin(request):
    token = request.query_params.get('state', '')
    with transaction.atomic():
        attempt = GoogleDriveOAuthAttempt.objects.select_for_update().filter(state_hash=digest(token), expires_at__gt=timezone.now(), browser_hash='').first()
        if not attempt:
            return redirect('expired')
        browser = secrets.token_urlsafe(32)
        attempt.browser_hash = digest(browser)
        attempt.save(update_fields=['browser_hash'])
        response = HttpResponseRedirect(drive.authorization_url(token, drive.decrypt(attempt.verifier)))
    response.set_cookie('vizu_drive_oauth', browser, max_age=600, httponly=True, secure=not settings.DEBUG, samesite='Lax', path=reverse('drive-callback'))
    response['Cache-Control'] = 'no-store'
    response['Referrer-Policy'] = 'no-referrer'
    return response


@api_view(['GET'])
@permission_classes([AllowAny])
def callback(request):
    with transaction.atomic():
        attempt = GoogleDriveOAuthAttempt.objects.select_for_update().filter(state_hash=digest(request.query_params.get('state', '')), expires_at__gt=timezone.now()).first()
        browser = request.COOKIES.get('vizu_drive_oauth', '')
        if not attempt or not browser or not hmac.compare_digest(attempt.browser_hash, digest(browser)):
            return redirect('expired')
        user, verifier = attempt.user, drive.decrypt(attempt.verifier)
        attempt.delete()
    if request.query_params.get('error') or not request.query_params.get('code'):
        return redirect('cancelled')
    try:
        token = drive.token_request(grant_type='authorization_code', code=request.query_params['code'], code_verifier=verifier, redirect_uri=settings.GOOGLE_DRIVE_REDIRECT_URI)
        if drive.SCOPE not in token.get('scope', '').split():
            return redirect('failed')
        account = drive.DriveClient(access_token=token['access_token']).request('GET', '/about', params={'fields': 'user(permissionId,emailAddress)'})['user']
        with transaction.atomic():
            existing = GoogleDriveConnection.objects.select_for_update().filter(user=user).first()
            if ListingDraft.objects.filter(user=user, status='submitting', delivery_method='google_drive').exists():
                return redirect('busy')
            same = existing and existing.account_id == account['permissionId']
            refresh = drive.encrypt(token['refresh_token']) if token.get('refresh_token') else existing.refresh_token if same else ''
            if not refresh:
                return redirect('failed')
            GoogleDriveConnection.objects.update_or_create(user=user, defaults={
                'account_id': account['permissionId'], 'email': account['emailAddress'], 'access_token': drive.encrypt(token['access_token']),
                'refresh_token': refresh, 'expires_at': timezone.now() + timedelta(seconds=int(token.get('expires_in', 3600))),
                'root_folder_id': existing.root_folder_id if same else '', 'connected': True,
            })
    except (drive.DriveError, KeyError, ValueError, TypeError):
        return redirect('failed')
    return redirect('connected')
