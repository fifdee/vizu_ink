"""Server-only Etsy Open API v3 client. No automatic retries of mutations."""
import base64
import hashlib
from datetime import timedelta
from urllib.parse import urlencode, urlparse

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


class EtsyError(APIException):
    status_code = 502

    def __init__(self, detail, *, uncertain=False, http_status=None):
        super().__init__(detail)
        self.uncertain = uncertain
        self.http_status = http_status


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
    mutation = method.upper() not in ('GET', 'HEAD')
    try:
        response = requests.request(method, url, timeout=(10, 60), allow_redirects=False, **kwargs)
    except requests.RequestException:
        raise EtsyError('Etsy did not confirm the request. Check the listing before trying again.', uncertain=mutation) from None
    if not 200 <= response.status_code < 300:
        messages = {
            400: 'Etsy rejected the listing data. Review the category, attributes, title and files.',
            401: 'Your Etsy authorization has expired. Reconnect your shop.',
            403: 'Etsy has not granted this application access to your shop or this operation.',
            404: 'The Etsy shop or listing could not be found.',
            409: 'Etsy reported a conflict. Check the draft in your shop.',
            429: 'Etsy rate limit reached. Please try again later.',
        }
        raise EtsyError(messages.get(response.status_code, 'Etsy is temporarily unavailable. Please try again later.'),
                        uncertain=mutation and response.status_code >= 500, http_status=response.status_code)
    if response.status_code == 204:
        return {}
    try:
        return response.json()
    except ValueError:
        raise EtsyError('Etsy returned an unreadable response.', uncertain=mutation) from None


def exchange_token(**data):
    return request_json('POST', TOKEN_URL, data={'client_id': settings.ETSY_API_KEY, **data})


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
