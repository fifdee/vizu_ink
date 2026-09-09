import boto3
from botocore.config import Config
from decouple import config

# Load config directly from .env or environment
# We can use the same logic as settings.py
try:
    R2_ACCOUNT_ID = config('VIZU_R2_ACCOUNT_ID')
    R2_ACCESS_KEY_ID = config('VIZU_R2_ACCESS_KEY_ID')
    R2_SECRET_ACCESS_KEY = config('VIZU_R2_SECRET_ACCESS_KEY')
    R2_BUCKET_NAME = config('VIZU_R2_BUCKET_NAME')
except Exception as e:
    print(f"Error loading configuration: {e}")
    print("Make sure .env file is present or environment variables are set.")
    exit(1)

R2_ENDPOINT_URL = f"https://{R2_ACCOUNT_ID}.r2.cloudflarestorage.com"

def set_cors():
    print(f"Connecting to R2 endpoint: {R2_ENDPOINT_URL}")
    print(f"Bucket: {R2_BUCKET_NAME}")

    s3 = boto3.client(
        's3',
        endpoint_url=R2_ENDPOINT_URL,
        aws_access_key_id=R2_ACCESS_KEY_ID,
        aws_secret_access_key=R2_SECRET_ACCESS_KEY,
        config=Config(signature_version='s3v4'),
        region_name='auto' # R2 uses 'auto'
    )

    cors_configuration = {
        'CORSRules': [{
            'AllowedHeaders': ['*'],
            'AllowedMethods': ['GET', 'PUT', 'POST', 'DELETE', 'HEAD'],
            'AllowedOrigins': ['*'], # Allow all for development
            'ExposeHeaders': ['ETag'],
            'MaxAgeSeconds': 3000
        }]
    }

    try:
        s3.put_bucket_cors(Bucket=R2_BUCKET_NAME, CORSConfiguration=cors_configuration)
        print("Successfully set CORS configuration.")
    except Exception as e:
        print(f"Error setting CORS: {e}")

if __name__ == "__main__":
    set_cors()
