"""
Django settings for mockup_generator project.
"""
from pathlib import Path
from decouple import config
from dj_database_url import parse as db_url_parse

# Build paths inside the project like this: BASE_DIR / 'subdir'.
BASE_DIR = Path(__file__).resolve().parent.parent


# Quick-start development settings - unsuitable for production
# See https://docs.djangoproject.com/en/5.0/howto/deployment/checklist/

# SECURITY WARNING: keep the secret key used in production secret!
SECRET_KEY = config('SECRET_KEY', default='django-insecure-change-me')

# SECURITY WARNING: don't run with debug turned on in production!
DEBUG = config('DEBUG', default=True, cast=bool)

ALLOWED_HOSTS = config('ALLOWED_HOSTS', default='localhost,127.0.0.1', cast=lambda v: [s.strip() for s in v.split(',')])


# =============================================================================
# SENTRY INTEGRATION (Error Monitoring)
# =============================================================================
SENTRY_DSN = config('SENTRY_DSN', default='')
if SENTRY_DSN and not DEBUG:
    import sentry_sdk
    from sentry_sdk.integrations.django import DjangoIntegration
    
    sentry_sdk.init(
        dsn=SENTRY_DSN,
        integrations=[DjangoIntegration()],
        traces_sample_rate=0.2,  # 20% of transactions for performance monitoring
        environment=config('SENTRY_ENVIRONMENT', default='production'),
    )


# Application definition

INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'django.contrib.sites',
    'django.contrib.sitemaps',

    # Third party apps
    'rest_framework',
    'corsheaders',
    'django_filters',

    # Local apps
    'apps.authentication',
    'apps.mockups',
    'apps.generated',
    'apps.common',
    'apps.subscriptions',
    'apps.commerce',
    
    # Auth
    'allauth',
    'allauth.account',
    'allauth.socialaccount',
    'rest_framework.authtoken',
    'dj_rest_auth',
    'dj_rest_auth.registration',
    'django_ses',
]

MIDDLEWARE = [
    'corsheaders.middleware.CorsMiddleware',
    'django.middleware.security.SecurityMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',  # Static files for Railway
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'allauth.account.middleware.AccountMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
    'apps.common.middleware.UTF8Middleware',
    'apps.common.middleware.CORPMiddleware',
    'django.middleware.gzip.GZipMiddleware',
]

ROOT_URLCONF = 'mockup_generator.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [BASE_DIR / 'templates'],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.debug',
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'mockup_generator.wsgi.application'
ASGI_APPLICATION = 'mockup_generator.asgi.application'


# Database
# https://docs.djangoproject.com/en/5.0/ref/settings/#databases

DATABASE_URL = config('DATABASE_URL', default='sqlite:///db.sqlite3')
DATABASES = {
    'default': db_url_parse(DATABASE_URL, conn_max_age=60, conn_health_checks=True)
}

if DATABASES['default']['ENGINE'] == 'django.db.backends.postgresql':
    DATABASES['default'].setdefault('OPTIONS', {}).setdefault('connect_timeout', 10)

# Password validation
# https://docs.djangoproject.com/en/5.0/ref/settings/#auth-password-validators

AUTH_PASSWORD_VALIDATORS = [
    {
        'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator',
    },
]

AUTHENTICATION_BACKENDS = [
    'django.contrib.auth.backends.ModelBackend',
    'allauth.account.auth_backends.AuthenticationBackend',
]


# Internationalization
# https://docs.djangoproject.com/en/5.0/topics/i18n/

LANGUAGE_CODE = 'en-us'

TIME_ZONE = 'UTC'

USE_I18N = True

USE_TZ = True


# Static files (CSS, JavaScript, Images)
# https://docs.djangoproject.com/en/5.0/howto/static-files/

STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'

STATICFILES_DIRS = [BASE_DIR / 'static'] if (BASE_DIR / 'static').is_dir() else []

# Note: Static file storage is configured in STORAGES dict below (Django 4.2+)

MEDIA_URL = '/media/'
MEDIA_ROOT = BASE_DIR / 'media'

# File upload settings
FILE_UPLOAD_MAX_MEMORY_SIZE = 10485760  # 10MB
DATA_UPLOAD_MAX_MEMORY_SIZE = 10485760  # 10MB
FILE_UPLOAD_PERMISSIONS = 0o644
FILE_UPLOAD_DIRECTORY_PERMISSIONS = 0o755

# Character encoding
DEFAULT_CHARSET = 'utf-8'


# Default primary key field type
# https://docs.djangoproject.com/en/5.0/ref/settings/#default-auto-field

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'


# Django REST Framework Configuration
REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': (
        'rest_framework_simplejwt.authentication.JWTAuthentication',
        'rest_framework.authentication.SessionAuthentication',
    ),
    'DEFAULT_PERMISSION_CLASSES': (
        'rest_framework.permissions.IsAuthenticated',
    ),
    'DEFAULT_PAGINATION_CLASS': 'rest_framework.pagination.PageNumberPagination',
    'PAGE_SIZE': 20,
    'DEFAULT_RENDERER_CLASSES': [
        'rest_framework.renderers.JSONRenderer',
    ],
    'DEFAULT_PARSER_CLASSES': [
        'rest_framework.parsers.JSONParser',
        'rest_framework.parsers.MultiPartParser',
        'rest_framework.parsers.FileUploadParser',
    ],
    'UNICODE_JSON': True,
    'COMPACT_JSON': False,
}


# =============================================================================
# CORS Configuration
# =============================================================================
CORS_ALLOWED_ORIGINS = config(
    'CORS_ALLOWED_ORIGINS',
    default='http://localhost:5173,http://127.0.0.1:5173',
    cast=lambda v: [s.strip() for s in v.split(',')]
)

CORS_ALLOW_CREDENTIALS = True

# SECURITY: Only allow all origins in DEBUG mode
CORS_ALLOW_ALL_ORIGINS = DEBUG

CORS_ALLOW_HEADERS = [
    'accept',
    'accept-encoding',
    'authorization',
    'content-type',
    'dnt',
    'origin',
    'user-agent',
    'x-csrftoken',
    'x-requested-with',
]
CORS_EXPOSE_HEADERS = [
    'Content-Type',
]


# =============================================================================
# PRODUCTION SECURITY SETTINGS
# =============================================================================
if not DEBUG:
    # HTTPS enforcement
    SECURE_SSL_REDIRECT = True
    SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
    
    # Secure cookies
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    
    # HSTS (HTTP Strict Transport Security)
    SECURE_HSTS_SECONDS = 31536000  # 1 year
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD = True
    
    # Content security
    SECURE_CONTENT_TYPE_NOSNIFF = True
    X_FRAME_OPTIONS = 'DENY'


# AI Generation Settings
RUNWARE_API_KEY = config('VIZU_RUNWARE_API_KEY', default='')
AWS_ACCESS_KEY_ID = config('VIZU_AWS_ACCESS_KEY_ID', default='')
AWS_SECRET_ACCESS_KEY = config('VIZU_AWS_SECRET_ACCESS_KEY', default='')
AWS_REGION_NAME = config('VIZU_AWS_REGION_NAME', default='us-east-1')
TURNSTILE_SECRET_KEY = config('VIZU_TURNSTILE_SECRET_KEY', default='')
REPLICATE_API_KEY = config('VIZU_REPLICATE_API_KEY', default='')
FAL_API_KEY = config('VIZU_FAL_API_KEY', default='')
GOOGLE_GEMINI_API_KEY = config('VIZU_GOOGLE_API_KEY', default='')

# Generator Script Settings (for automated template creation)
GENERATOR_ADMIN_EMAIL = config('GENERATOR_ADMIN_EMAIL', default='')
GENERATOR_ADMIN_PASSWORD = config('GENERATOR_ADMIN_PASSWORD', default='')

# Cloudflare R2 Settings
R2_ACCOUNT_ID = config('VIZU_R2_ACCOUNT_ID', default='')
R2_ACCESS_KEY_ID = config('VIZU_R2_ACCESS_KEY_ID', default='')
R2_SECRET_ACCESS_KEY = config('VIZU_R2_SECRET_ACCESS_KEY', default='')
R2_BUCKET_NAME = config('VIZU_R2_BUCKET_NAME', default='')
R2_CUSTOM_DOMAIN = config('VIZU_R2_CUSTOM_DOMAIN', default='assets.vizu.ink')
R2_ENDPOINT_URL = f"https://{R2_ACCOUNT_ID}.r2.cloudflarestorage.com"

# Stripe Settings
STRIPE_SECRET_KEY = config('STRIPE_SECRET_KEY', default='')
STRIPE_PUBLISHABLE_KEY = config('STRIPE_PUBLISHABLE_KEY', default='')
STRIPE_WEBHOOK_SECRET = config('STRIPE_WEBHOOK_SECRET', default='')
STRIPE_COMMUNITY_PRICE_ID = config('STRIPE_COMMUNITY_PRICE_ID', default='')
STRIPE_PRO_PRICE_ID = config('STRIPE_PRO_PRICE_ID', default='')

# Email Configuration (AWS SES)
EMAIL_BACKEND = 'django_ses.SESBackend'
AWS_SES_ACCESS_KEY_ID = AWS_ACCESS_KEY_ID
AWS_SES_SECRET_ACCESS_KEY = AWS_SECRET_ACCESS_KEY
AWS_SES_REGION_NAME = AWS_REGION_NAME
DEFAULT_FROM_EMAIL = 'noreply@vizu.ink'

# AllAuth / dj-rest-auth Configuration
SITE_ID = 1

# Email-only login and registration; usernames are generated internally.
ACCOUNT_LOGIN_METHODS = {'email'}
ACCOUNT_SIGNUP_FIELDS = ['email*', 'password1*', 'password2*']
ACCOUNT_UNIQUE_EMAIL = True

# 2. Weryfikacja emaila
ACCOUNT_EMAIL_VERIFICATION = 'mandatory'
ACCOUNT_CONFIRM_EMAIL_ON_GET = True
ACCOUNT_LOGIN_ON_EMAIL_CONFIRMATION = True

# 3. Przekierowania (Frontend URL)
FRONTEND_URL = config('FRONTEND_URL', default='http://localhost:5173')
# The API proxy preserves the backend Host but the browser sends the frontend Origin.
CSRF_TRUSTED_ORIGINS = config(
    'CSRF_TRUSTED_ORIGINS',
    default=FRONTEND_URL.rstrip('/'),
    cast=lambda value: [origin.strip() for origin in value.split(',') if origin.strip()],
)
LOGIN_URL = f'{FRONTEND_URL}/#login'
ACCOUNT_EMAIL_CONFIRMATION_AUTHENTICATED_REDIRECT_URL = f'{FRONTEND_URL}/'
ACCOUNT_EMAIL_CONFIRMATION_ANONYMOUS_REDIRECT_URL = f'{FRONTEND_URL}/#login?confirmed=true'
PASSWORD_RESET_CONFIRM_URL = 'password-reset/confirm/{uid}/{token}'

# 4. Integracja z dj-rest-auth
REST_AUTH = {
    'USE_JWT': True,
    'JWT_AUTH_COOKIE': 'jwt-auth',
    'JWT_AUTH_REFRESH_COOKIE': 'jwt-refresh-auth',
    'USER_DETAILS_SERIALIZER': 'apps.authentication.serializers.UserSerializer',
    'REGISTER_SERIALIZER': 'apps.authentication.serializers.EmailRegisterSerializer',
}

# Ważne dla JWT:
from datetime import timedelta
SIMPLE_JWT = {
    'ACCESS_TOKEN_LIFETIME': timedelta(days=7),
    'REFRESH_TOKEN_LIFETIME': timedelta(days=14),
    'ROTATE_REFRESH_TOKENS': True,
    'BLACKLIST_AFTER_ROTATION': True,
    'UPDATE_LAST_LOGIN': True,
    'AUTH_HEADER_TYPES': ('Bearer',),
    'AUTH_HEADER_NAME': 'HTTP_AUTHORIZATION',
    'ALGORITHM': 'HS256',
    'SIGNING_KEY': SECRET_KEY,
    'USER_ID_FIELD': 'id',
    'USER_ID_CLAIM': 'user_id',
    'AUTH_TOKEN_CLASSES': ('rest_framework_simplejwt.tokens.AccessToken',),
    'TOKEN_TYPE_CLAIM': 'token_type',
}

# Storage Configuration (Django 4.2+)
STORAGES = {
    "default": {
        "BACKEND": "storages.backends.s3boto3.S3Boto3Storage",
        "OPTIONS": {
            "access_key": R2_ACCESS_KEY_ID,
            "secret_key": R2_SECRET_ACCESS_KEY,
            "bucket_name": R2_BUCKET_NAME,
            "endpoint_url": R2_ENDPOINT_URL,
            "region_name": "auto",
            "custom_domain": R2_CUSTOM_DOMAIN,
            "querystring_auth": False,
            "file_overwrite": False,
        },
    },
    "staticfiles": {
        "BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage",
    },
}

# Logging for production
if not DEBUG:
    LOGGING = {
        'version': 1,
        'disable_existing_loggers': False,
        'formatters': {
            'verbose': {
                'format': '{levelname} {asctime} {module} {message}',
                'style': '{',
            },
        },
        'handlers': {
            'console': {
                'class': 'logging.StreamHandler',
                'formatter': 'verbose',
            },
        },
        'root': {
            'handlers': ['console'],
            'level': 'INFO',
        },
        'loggers': {
            'django': {
                'handlers': ['console'],
                'level': 'INFO',
                'propagate': False,
            },
        },
    }
# Etsy commerce: tokens stay on the server; sale files never use the public R2 bucket.
ETSY_API_KEY = config('ETSY_API_KEY', default='')
ETSY_SHARED_SECRET = config('ETSY_SHARED_SECRET', default='')
ETSY_REDIRECT_URI = config('ETSY_REDIRECT_URI', default='')
ETSY_TOKEN_ENCRYPTION_KEY = config('ETSY_TOKEN_ENCRYPTION_KEY', default='')
ETSY_PRIVATE_BUCKET_NAME = config('ETSY_PRIVATE_BUCKET_NAME', default='')
ETSY_AI_MODEL = config('ETSY_AI_MODEL', default='gemini-3.1-flash-lite')
ETSY_MAX_LISTING_IMAGES = 20
if ETSY_PRIVATE_BUCKET_NAME:
    STORAGES['commerce'] = {
        'BACKEND': 'storages.backends.s3.S3Storage',
        'OPTIONS': {
            'access_key': R2_ACCESS_KEY_ID, 'secret_key': R2_SECRET_ACCESS_KEY,
            'bucket_name': ETSY_PRIVATE_BUCKET_NAME, 'endpoint_url': R2_ENDPOINT_URL,
            'region_name': 'auto', 'custom_domain': None, 'querystring_auth': True,
            'default_acl': None, 'file_overwrite': False, 'max_memory_size': 8 * 1024 * 1024,
        },
    }
else:
    STORAGES['commerce'] = {
        'BACKEND': 'django.core.files.storage.FileSystemStorage',
        'OPTIONS': {'location': BASE_DIR / 'private_uploads', 'base_url': None,
                    'file_permissions_mode': 0o600, 'directory_permissions_mode': 0o700},
    }

# Google Drive delivery: separate OAuth credentials; tokens use server-only Fernet encryption.
GOOGLE_DRIVE_CLIENT_ID = config('GOOGLE_DRIVE_CLIENT_ID', default='')
GOOGLE_DRIVE_CLIENT_SECRET = config('GOOGLE_DRIVE_CLIENT_SECRET', default='')
GOOGLE_DRIVE_REDIRECT_URI = config('GOOGLE_DRIVE_REDIRECT_URI', default='')
GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY = config('GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY', default=ETSY_TOKEN_ENCRYPTION_KEY)
GOOGLE_DRIVE_MAX_FILE_SIZE = 500 * 1024 * 1024
GOOGLE_DRIVE_MAX_FILES = 25
GOOGLE_DRIVE_MAX_TOTAL_SIZE = 2 * 1024 * 1024 * 1024
