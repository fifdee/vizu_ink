"""Narrow-scope Google Drive client. Saved IDs make uploads safe to resume."""
import base64
import hashlib
from datetime import timedelta
from urllib.parse import urlencode, urlparse

import requests
from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import APIException

from .models import GoogleDriveConnection

ROOT = 'https://www.googleapis.com/drive/v3'
TOKEN_URL = 'https://oauth2.googleapis.com/token'
SCOPE = 'https://www.googleapis.com/auth/drive.file'


class DriveError(APIException):
    status_code = 502


def cipher():
    try:
        return Fernet(settings.GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY.encode())
    except (ValueError, TypeError):
        raise DriveError('Google Drive integration is not configured.') from None


def configured():
    if not all((settings.GOOGLE_DRIVE_CLIENT_ID, settings.GOOGLE_DRIVE_CLIENT_SECRET, settings.GOOGLE_DRIVE_REDIRECT_URI, settings.GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY)):
        return False
    uri = urlparse(settings.GOOGLE_DRIVE_REDIRECT_URI)
    if not uri.netloc or not uri.path.endswith('/api/commerce/drive/callback/') or uri.query or uri.fragment:
        return False
    if uri.scheme != 'https' and not (settings.DEBUG and uri.scheme == 'http'):
        return False
    try:
        cipher()
        return True
    except DriveError:
        return False


def encrypt(value):
    return cipher().encrypt(value.encode()).decode()


def decrypt(value):
    try:
        return cipher().decrypt(value.encode()).decode()
    except InvalidToken:
        raise DriveError('Reconnect Google Drive to renew its credentials.') from None


def token_request(**data):
    try:
        response = requests.post(TOKEN_URL, data={**data, 'client_id': settings.GOOGLE_DRIVE_CLIENT_ID,
                                                'client_secret': settings.GOOGLE_DRIVE_CLIENT_SECRET}, timeout=(10, 30))
        if response.status_code != 200:
            raise DriveError('Google Drive authorization expired or was declined. Reconnect your account.')
        result = response.json()
        if not result.get('access_token'):
            raise ValueError()
        return result
    except (requests.RequestException, ValueError):
        raise DriveError('Google Drive could not confirm authorization. Please try again.') from None


def authorization_url(state, verifier):
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b'=').decode()
    return 'https://accounts.google.com/o/oauth2/v2/auth?' + urlencode({
        'client_id': settings.GOOGLE_DRIVE_CLIENT_ID, 'redirect_uri': settings.GOOGLE_DRIVE_REDIRECT_URI,
        'response_type': 'code', 'scope': SCOPE, 'access_type': 'offline', 'prompt': 'consent select_account',
        'state': state, 'code_challenge': challenge, 'code_challenge_method': 'S256',
    })


class DriveClient:
    def __init__(self, connection=None, access_token=None):
        self.connection = connection
        self.access_token = access_token

    def token(self, force=False):
        if not self.connection:
            return self.access_token
        with transaction.atomic():
            conn = GoogleDriveConnection.objects.select_for_update().get(pk=self.connection.pk)
            if not conn.connected or conn.account_id != self.connection.account_id:
                raise DriveError('Reconnect the Google Drive account selected for this listing.')
            if force or conn.expires_at <= timezone.now() + timedelta(seconds=60):
                result = token_request(grant_type='refresh_token', refresh_token=decrypt(conn.refresh_token))
                conn.access_token = encrypt(result['access_token'])
                if result.get('refresh_token'):
                    conn.refresh_token = encrypt(result['refresh_token'])
                conn.expires_at = timezone.now() + timedelta(seconds=int(result.get('expires_in', 3600)))
                conn.save(update_fields=['access_token', 'refresh_token', 'expires_at'])
            return decrypt(conn.access_token)

    def request(self, method, path, *, allowed=(), raw=False, **kwargs):
        url = path if path.startswith('https://') else ROOT + path
        parsed = urlparse(url)
        if parsed.scheme != 'https' or parsed.netloc != 'www.googleapis.com' or not parsed.path.startswith(('/drive/v3/', '/upload/drive/v3/')):
            raise DriveError('Google Drive returned an invalid upload address.')
        headers = kwargs.pop('headers', {})
        for attempt in range(2):
            try:
                response = requests.request(method, url, headers={**headers, 'Authorization': 'Bearer ' + self.token(force=bool(attempt))},
                                            timeout=(10, 90), allow_redirects=False, **kwargs)
            except requests.RequestException:
                raise DriveError('Google Drive did not confirm the transfer. Resume sending to continue safely.') from None
            if response.status_code != 401 or not self.connection or attempt:
                break
        if response.status_code in allowed:
            return response if raw else None
        if not 200 <= response.status_code < 300:
            errors = {401: 'Reconnect Google Drive to renew access.', 403: 'Google Drive refused access or sharing. Check available storage and whether your account permits anyone-with-link sharing.',
                      404: 'A Google Drive folder or file is missing. Restore it in Drive before resuming.',
                      429: 'Google Drive is temporarily limiting requests. Resume sending later.'}
            raise DriveError(errors.get(response.status_code, 'Google Drive could not complete the transfer. Resume sending to retry.'))
        if raw:
            return response
        try:
            return response.json() if response.content else {}
        except ValueError:
            raise DriveError('Google Drive returned an unreadable response. Resume sending to verify the transfer.') from None

    def reserve_id(self):
        return self.request('GET', '/files/generateIds', params={'count': 1, 'space': 'drive', 'type': 'files'})['ids'][0]

    def folder(self, folder_id, name, parent=None):
        existing = self.request('GET', f'/files/{folder_id}', allowed=(404,), params={'fields': 'id,mimeType,trashed'})
        if existing:
            if existing.get('trashed') or existing.get('mimeType') != 'application/vnd.google-apps.folder':
                raise DriveError('Restore the product folder in Google Drive before resuming.')
            return
        metadata = {'id': folder_id, 'name': name, 'mimeType': 'application/vnd.google-apps.folder'}
        if parent:
            metadata['parents'] = [parent]
        self.request('POST', '/files', json=metadata)

    def upload(self, asset, folder_id, heartbeat):
        fields = 'id,size,appProperties,trashed,md5Checksum'
        existing = self.request('GET', f'/files/{asset.drive_file_id}', allowed=(404,), params={'fields': fields})
        if existing:
            if existing.get('trashed') or int(existing.get('size', -1)) != asset.size or existing.get('appProperties', {}).get('sha256') != asset.checksum:
                raise DriveError('A product file was changed in Google Drive. Restore the original before resuming.')
            return
        response = self.request('POST', 'https://www.googleapis.com/upload/drive/v3/files', raw=True,
            params={'uploadType': 'resumable', 'fields': fields},
            json={'id': asset.drive_file_id, 'name': asset.name, 'parents': [folder_id], 'appProperties': {'sha256': asset.checksum}},
            headers={'X-Upload-Content-Type': asset.content_type, 'X-Upload-Content-Length': str(asset.size)})
        location = response.headers.get('Location', '')
        if not location:
            raise DriveError('Google Drive did not provide an upload session.')
        offset = 0
        checksum = hashlib.md5()
        with asset.file.open('rb') as source:
            while offset < asset.size:
                heartbeat()
                chunk = source.read(min(8 * 1024 * 1024, asset.size - offset))
                if not chunk:
                    raise DriveError('The stored product file is incomplete. Upload it again.')
                checksum.update(chunk)
                end = offset + len(chunk) - 1
                result = self.request('PUT', location, raw=True, allowed=(308,), data=chunk,
                    headers={'Content-Type': asset.content_type, 'Content-Range': f'bytes {offset}-{end}/{asset.size}'})
                offset = end + 1
                if offset < asset.size and result.status_code != 308:
                    raise DriveError('Google Drive ended the upload before the file was complete.')
        final = self.request('GET', f'/files/{asset.drive_file_id}', params={'fields': fields})
        if int(final.get('size', -1)) != asset.size or final.get('md5Checksum') != checksum.hexdigest():
            raise DriveError('Google Drive has not confirmed the complete original file. Resume sending to check it.')

    def share_folder(self, folder_id):
        permissions = self.request('GET', f'/files/{folder_id}/permissions', params={'fields': 'permissions(id,type,role,allowFileDiscovery)'})
        if not any(p.get('type') == 'anyone' and p.get('role') == 'reader' for p in permissions.get('permissions', [])):
            self.request('POST', f'/files/{folder_id}/permissions', json={'type': 'anyone', 'role': 'reader', 'allowFileDiscovery': False})

    def link(self, file_id, folder=False):
        meta = self.request('GET', f'/files/{file_id}', params={'fields': 'id,resourceKey'})
        base = f'https://drive.google.com/drive/folders/{file_id}' if folder else 'https://drive.google.com/uc?' + urlencode({'export': 'download', 'id': file_id})
        if meta.get('resourceKey'):
            base += ('&' if '?' in base else '?') + urlencode({'resourcekey': meta['resourceKey']})
        return base
