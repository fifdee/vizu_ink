"""Server-only Etsy Open API v3 client. No automatic retries of mutations."""
import base64
import hashlib
import logging
import re
from datetime import timedelta
from urllib.parse import quote, quote_plus, urlencode, urlparse
from uuid import uuid4

import requests
from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings
from django.core.cache import cache
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import APIException

from .models import EtsyConnection

API_ROOT = 'https://api.etsy.com/v3/application'
TOKEN_URL = 'https://api.etsy.com/v3/public/oauth/token'
SCOPES = 'shops_r listings_r listings_w'
logger = logging.getLogger(__name__)


class EtsyError(APIException):
    status_code = 502

    def __init__(self, detail, *, uncertain=False, http_status=None, diagnostic_id=None, operation=None):
        super().__init__(detail)
        self.uncertain = uncertain
        self.http_status = http_status
        self.diagnostic_id = diagnostic_id
        self.operation = operation


def rejection_reason(response, request=None):
    """Read error messages only, never dump a response or an echoed request."""
    try:
        body = response.json()
    except ValueError:
        return ''
    if not isinstance(body, dict):
        return ''
    parts = []

    def collect(value, depth=0):
        if depth > 3 or len(parts) >= 8:
            return
        if isinstance(value, str):
            parts.append(value)
        elif isinstance(value, list):
            for item in value[:8]:
                collect(item, depth + 1)
        elif isinstance(value, dict):
            for key in ('field', 'code', 'error', 'error_description', 'message', 'errors', 'detail'):
                if key in value:
                    collect(value[key], depth + 1)

    collect(body)
    # Even an error response can contain credential fields; never echo their values.
    secrets = [body.get(key) for key in ('access_token', 'refresh_token', 'client_secret', 'code', 'code_verifier')]
    return safe_diagnostic_text('; '.join(dict.fromkeys(parts)), request or {}, extra_secrets=secrets)


def safe_diagnostic_text(value, request, *, extra_secrets=()):
    # Providers sometimes echo submitted credentials or private listing text in errors.
    secrets = [getattr(settings, key, '') for key in ('ETSY_API_KEY', 'ETSY_SHARED_SECRET', 'ETSY_TOKEN_ENCRYPTION_KEY')]
    secrets.extend(extra_secrets)
    for key, header in request.get('headers', {}).items():
        if key.lower() in ('authorization', 'x-api-key') and isinstance(header, str):
            secrets.extend([header, header.removeprefix('Bearer ')])
    for container in ('data', 'json'):
        data = request.get(container)
        if isinstance(data, dict):
            secrets.extend(data.get(key, '') for key in (
                'access_token', 'refresh_token', 'client_secret', 'client_id', 'code', 'code_verifier',
                'title', 'description', 'alt_text', 'name',
            ))
    for secret in sorted({s for s in secrets if isinstance(s, str) and s}, key=len, reverse=True):
        for encoded in (secret, quote(secret, safe=''), quote_plus(secret)):
            value = value.replace(encoded, '[redacted]')
    value = re.sub(r'(?i)\bBearer\s+[^\s,;]+', 'Bearer [redacted]', value)
    value = re.sub(r'(?i)\b(access_token|refresh_token|client_secret|code_verifier|authorization|x-api-key)\b[\s\"\x27:=]+[^\s,;]+', r'\1=[redacted]', value)
    # One bounded log line, also safe for the seller-facing error text.
    return re.sub(r'[\x00-\x1f\x7f-\x9f]', ' ', value).strip()[:800]


def request_failure(method, url, request, detail, *, reason='', http_status=None, uncertain=False):
    reference = uuid4().hex[:12]
    path = urlparse(url).path  # Never include query strings (OAuth codes, etc.).
    reason = safe_diagnostic_text(reason, request) or 'No structured Etsy error message.'
    fields = request.get('json', request.get('data', {}))
    # Keys describe the request shape without recording submitted values or file bytes.
    field_names = sorted(str(key) for key in fields) if isinstance(fields, dict) else []
    file_fields = sorted(request.get('files', {}))
    encoding = 'multipart' if file_fields else 'json' if 'json' in request else 'form' if 'data' in request else 'none'
    logger.warning('Etsy request failed; ref=%s; method=%s; path=%s; status=%s; encoding=%s; fields=%s; file_fields=%s; reason=%s',
                   reference, method.upper(), path, http_status, encoding, field_names, file_fields, reason)
    status = f'HTTP {http_status}' if http_status is not None else 'no HTTP response'
    detail = f'{detail} Etsy reason: {reason} [{status}; {method.upper()} {path}; ref {reference}]'
    operation = None
    if path == urlparse(TOKEN_URL).path:
        operation = 'Refreshing Etsy authorization' if request.get('data', {}).get('grant_type') == 'refresh_token' else 'Authorizing Etsy shop'
    return EtsyError(detail, uncertain=uncertain, http_status=http_status, diagnostic_id=reference, operation=operation)


def cipher():
    try:
        return Fernet(settings.ETSY_TOKEN_ENCRYPTION_KEY.encode())
    except (ValueError, TypeError):
        raise EtsyError('The Etsy connection is not configured yet.') from None


def configured():
    if not all((settings.ETSY_API_KEY, settings.ETSY_SHARED_SECRET, settings.ETSY_REDIRECT_URI, settings.ETSY_TOKEN_ENCRYPTION_KEY)):
        return False
    parsed = urlparse(settings.ETSY_REDIRECT_URI)
    if not parsed.netloc or not parsed.path.endswith('/api/commerce/etsy/callback/') or parsed.query or parsed.fragment:
        return False
    if parsed.scheme != 'https' and not (settings.DEBUG and parsed.scheme == 'http'):
        return False
    try:
        cipher()
        return True
    except EtsyError:
        return False


def encrypt(value):
    return cipher().encrypt(value.encode()).decode()


def decrypt(value):
    try:
        return cipher().decrypt(value.encode()).decode()
    except InvalidToken:
        raise EtsyError('Reconnect your Etsy shop to renew its credentials.') from None


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def authorization_url(state, verifier):
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b'=').decode()
    return 'https://www.etsy.com/oauth/connect?' + urlencode({
        'response_type': 'code', 'client_id': settings.ETSY_API_KEY,
        'redirect_uri': settings.ETSY_REDIRECT_URI, 'scope': SCOPES,
        'state': state, 'code_challenge': challenge, 'code_challenge_method': 'S256',
    })


def request_json(method, url, **kwargs):
    token_request = urlparse(url).path == urlparse(TOKEN_URL).path
    # Token refresh happens before the listing request is sent. Its failure cannot
    # mean a listing was created, even if the worker has reached 'creating'.
    mutation = method.upper() not in ('GET', 'HEAD') and not token_request
    try:
        response = requests.request(method, url, timeout=(10, 60), allow_redirects=False, **kwargs)
    except requests.RequestException:
        detail = 'Etsy did not confirm authorization. Try again or reconnect your shop.' if token_request else 'Etsy did not confirm the request. Check the listing before trying again.'
        raise request_failure(method, url, kwargs, detail,
                              reason='Connection failed or timed out.', uncertain=mutation) from None
    if not 200 <= response.status_code < 300:
        messages = {
            400: 'Etsy rejected the listing data. Review the category, attributes, title and files.',
            401: 'Your Etsy authorization has expired. Reconnect your shop.',
            403: 'Etsy has not granted this application access to your shop or this operation.',
            404: 'The Etsy shop or listing could not be found.',
            409: 'Etsy reported a conflict. Check the draft in your shop.',
            429: 'Etsy rate limit reached. Please try again later.',
        }
        # Extract allowlisted error fields, including OAuth error/error_description.
        # Credential fields and raw response bodies remain private.
        reason = rejection_reason(response, kwargs)
        detail = messages.get(response.status_code, 'Etsy is temporarily unavailable. Please try again later.')
        if token_request:
            detail = 'Etsy could not complete the authorization request.'
            if reason.startswith('invalid_grant'):
                detail = 'Etsy rejected the saved authorization. Reconnect your Etsy shop and try again.'
            elif reason.startswith('invalid_client'):
                detail = 'Etsy rejected the application credentials. Check the backend Etsy API key and shared secret.'
        raise request_failure(method, url, kwargs,
                              detail,
                              reason=reason, uncertain=mutation and response.status_code >= 500, http_status=response.status_code)
    if response.status_code == 204:
        return {}
    try:
        return response.json()
    except ValueError:
        raise request_failure(method, url, kwargs, 'Etsy returned an unreadable response.',
                              reason='The response was not valid JSON.', http_status=response.status_code, uncertain=mutation) from None


def exchange_token(**data):
    return request_json('POST', TOKEN_URL,
                        headers={'x-api-key': f'{settings.ETSY_API_KEY}:{settings.ETSY_SHARED_SECRET}'},
                        data={'client_id': settings.ETSY_API_KEY, **data})


def token_values(data):
    try:
        return {'access_token': encrypt(data['access_token']), 'refresh_token': encrypt(data['refresh_token']),
                'expires_at': timezone.now() + timedelta(seconds=int(data['expires_in']))}
    except (KeyError, TypeError, ValueError):
        raise EtsyError('Etsy returned incomplete authorization details. Reconnect your shop.') from None


class EtsyClient:
    def __init__(self, connection=None, access_token=None):
        self.connection = connection
        self.access_token = access_token

    def token(self):
        if self.access_token:
            return self.access_token
        with transaction.atomic():
            conn = EtsyConnection.objects.select_for_update().get(pk=self.connection.pk)
            if not conn.connected:
                raise EtsyError('Connect your Etsy shop before sending this listing.')
            if conn.expires_at <= timezone.now() + timedelta(seconds=90):
                values = token_values(exchange_token(grant_type='refresh_token', refresh_token=decrypt(conn.refresh_token)))
                for key, value in values.items():
                    setattr(conn, key, value)
                conn.save(update_fields=[*values, 'updated_at'])
            return decrypt(conn.access_token)

    def request(self, method, path, **kwargs):
        if not configured():
            raise EtsyError('The Etsy connection is not configured yet.')
        headers = {'x-api-key': f'{settings.ETSY_API_KEY}:{settings.ETSY_SHARED_SECRET}'}
        if self.connection or self.access_token:
            headers['Authorization'] = f'Bearer {self.token()}'
        return request_json(method, f'{API_ROOT}{path}', headers=headers, **kwargs)

    def update_listing_property(self, listing_path, entry):
        # Etsy expects form fields with comma-separated arrays, not a JSON body.
        data = {
            'value_ids': ','.join(str(value) for value in entry.get('value_ids', [])),
            'values': ','.join(entry.get('values', [])),
        }
        if entry.get('scale_id') is not None:
            data['scale_id'] = entry['scale_id']
        return self.request('PUT', f"{listing_path}/properties/{entry['property_id']}", data=data)


def taxonomy_nodes():
    result = cache.get('etsy:seller-taxonomy:v1')
    if result is None:
        raw = EtsyClient().request('GET', '/seller-taxonomy/nodes')
        result = []

        def flatten(nodes, parents=()):
            for node in nodes:
                names = (*parents, node['name'])
                result.append({'id': node['id'], 'name': ' > '.join(names)})
                flatten(node.get('children', []), names)

        flatten(raw.get('results', []))
        cache.set('etsy:seller-taxonomy:v1', result, 86400)
    return result


def taxonomy_properties(taxonomy_id):
    key = f'etsy:taxonomy-properties:{taxonomy_id}'
    result = cache.get(key)
    if result is None:
        result = EtsyClient().request('GET', f'/seller-taxonomy/nodes/{taxonomy_id}/properties').get('results', [])
        for definition in result:
            # Null IDs denote values that cannot be submitted as predefined selections.
            definition['possible_values'] = [value for value in definition.get('possible_values', []) if value.get('value_id')]
        cache.set(key, result, 86400)
    return result
