from django.conf import settings
from django.core.files.storage import storages
from rest_framework.exceptions import APIException


def private_storage():
    return storages['commerce']


def storage_ready():
    bucket = settings.ETSY_PRIVATE_BUCKET_NAME
    return bool(bucket and bucket != settings.R2_BUCKET_NAME and settings.R2_ACCOUNT_ID and settings.R2_ACCESS_KEY_ID and settings.R2_SECRET_ACCESS_KEY) or (settings.DEBUG and not bucket)


def require_storage():
    if not storage_ready():
        raise APIException('Private product storage is not configured. Ask the Vizu administrator to configure a separate private bucket.')
