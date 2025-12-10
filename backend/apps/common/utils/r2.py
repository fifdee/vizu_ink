import boto3
from botocore.config import Config
from django.conf import settings

def get_r2_client():
    return boto3.client(
        's3',
        endpoint_url=settings.R2_ENDPOINT_URL,
        aws_access_key_id=settings.R2_ACCESS_KEY_ID,
        aws_secret_access_key=settings.R2_SECRET_ACCESS_KEY,
        config=Config(signature_version='s3v4'),
        region_name='auto' # R2 requires region to be 'auto' or 'us-east-1' usually, but 'auto' is safest
    )

def generate_presigned_put_url(key, content_type, expiration=3600):
    """
    Generate a presigned URL to upload a file to R2.
    """
    client = get_r2_client()
    try:
        response = client.generate_presigned_url(
            'put_object',
            Params={
                'Bucket': settings.R2_BUCKET_NAME,
                'Key': key,
                'ContentType': content_type
            },
            ExpiresIn=expiration
        )
        return response
    except Exception as e:
        print(f"Error generating presigned PUT URL: {e}")
        return None

def generate_presigned_get_url(key, expiration=3600):
    """
    Generate a URL to download a file from R2.
    If R2_CUSTOM_DOMAIN is set, returns a public URL.
    Otherwise, generates a pre-signed URL.
    """
    if not key:
        return None
        
    # If custom domain is configured, return public URL
    if settings.R2_CUSTOM_DOMAIN:
        # Ensure domain doesn't end with slash and key doesn't start with slash
        domain = settings.R2_CUSTOM_DOMAIN.rstrip('/')
        clean_key = key.lstrip('/')
        # Check if domain starts with http/https, if not assume https
        if not domain.startswith('http'):
            domain = f'https://{domain}'
            
        return f"{domain}/{clean_key}"

    # Fallback to pre-signed URL if no custom domain
    client = get_r2_client()
    try:
        response = client.generate_presigned_url(
            'get_object',
            Params={
                'Bucket': settings.R2_BUCKET_NAME,
                'Key': key
            },
            ExpiresIn=expiration
        )
        return response
    except Exception as e:
        print(f"Error generating presigned GET URL: {e}")
        return None

def delete_object(key):
    """
    Delete an object from R2.
    """
    if not key:
        return
        
    client = get_r2_client()
    try:
        client.delete_object(Bucket=settings.R2_BUCKET_NAME, Key=key)
    except Exception as e:
        print(f"Error deleting object from R2: {e}")

def upload_file_content(key, content, content_type):
    """
    Upload bytes content directly to R2.
    """
    client = get_r2_client()
    try:
        client.put_object(
            Bucket=settings.R2_BUCKET_NAME,
            Key=key,
            Body=content,
            ContentType=content_type
        )
        return True
    except Exception as e:
        print(f"Error uploading to R2: {e}")
        return False
