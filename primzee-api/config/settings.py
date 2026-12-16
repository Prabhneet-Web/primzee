"""PRIMZEE API settings. Everything comes from the environment (see .env.example)."""

import os
from datetime import timedelta
from pathlib import Path

env = os.environ.get
BASE_DIR = Path(__file__).resolve().parent.parent

DEBUG = env("DJANGO_DEBUG") == "1"
SECRET_KEY = os.environ["DJANGO_SECRET_KEY"]
ALLOWED_HOSTS = env("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1").split(",")

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django.contrib.postgres",
    "rest_framework",
    "django_filters",
    "drf_spectacular",
    "corsheaders",
]
LOCAL_APPS = [
    "core",
    "identity",
    "catalog",
    "tryon",
    "inventory",
    "optical",
    "shopping",
    "shipping",
    "orders",
    "payments",
    "wallet",
    "accounting",
    "engagement",
    "administration",
    "content",
]
INSTALLED_APPS += LOCAL_APPS

MIDDLEWARE = [
    "core.middleware.request_context",
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.locale.LocaleMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ]
        },
    }
]

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "HOST": env("POSTGRES_HOST", "localhost"),
        "PORT": env("POSTGRES_PORT", "5432"),
        "NAME": env("POSTGRES_DB", "primzee"),
        "USER": env("POSTGRES_USER", "primzee"),
        "PASSWORD": env("POSTGRES_PASSWORD", ""),
        # runserver gives every request its own thread, so kept-open connections pile up past Postgres' limit
        # (a website build's parallel requests hit it); gunicorn workers in production reuse theirs.
        "CONN_MAX_AGE": 0 if DEBUG else 60,
        "CONN_HEALTH_CHECKS": True,
    }
}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

REDIS_URL = env("REDIS_URL", "redis://localhost:6379/0")
CACHES = {"default": {"BACKEND": "django.core.cache.backends.redis.RedisCache", "LOCATION": REDIS_URL}}

AUTH_USER_MODEL = "identity.User"
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 10}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
]

LANGUAGE_CODE = "en"
LANGUAGES = [("en", "English"), ("ar", "Arabic")]
LOCALE_PATHS = [BASE_DIR / "locale"]
TIME_ZONE = "Asia/Qatar"  # the store's days (reports, "today", shelf life); the database still stores UTC
USE_I18N = True
USE_TZ = True

# Uploads (PRIMZEE Admin media library, try-on snapshots). Local disk in development; in production an S3 bucket
# served by CloudFront (docs/deploy/aws-deployment.md). The server's AWS role supplies the credentials. Upload names
# are random or versioned, so browsers and the CDN may keep them for a year.
MEDIA_URL = env("MEDIA_URL", "/media/")
MEDIA_ROOT = BASE_DIR / "media"
if bucket := env("AWS_STORAGE_BUCKET_NAME"):
    STORAGES = {
        "default": {
            "BACKEND": "storages.backends.s3.S3Storage",
            "OPTIONS": {
                "bucket_name": bucket,
                "region_name": env("AWS_S3_REGION_NAME", "ap-south-1"),
                "custom_domain": env("AWS_S3_CUSTOM_DOMAIN") or None,  # cdn.primzee.com: the only host the site allows
                "querystring_auth": False,
                "file_overwrite": False,
                "object_parameters": {"CacheControl": "public, max-age=31536000, immutable"},
            },
        },
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
    }
# PRIMZEE Web refreshes its cached content when the admin saves (empty: the one-minute cache catches up).
WEB_REVALIDATE_URL = env("WEB_REVALIDATE_URL", "")
REVALIDATE_SECRET = env("REVALIDATE_SECRET", "")

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["identity.auth.TokenAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],  # fail closed
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["core.parsers.ObjectJSONParser"],
    "DEFAULT_PAGINATION_CLASS": "core.pagination.PagePagination",
    "PAGE_SIZE": 24,
    "DEFAULT_FILTER_BACKENDS": ["django_filters.rest_framework.DjangoFilterBackend"],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "EXCEPTION_HANDLER": "core.errors.exception_handler",
    # The proxies in front of the API (load balancer, CDN): limits then count the shopper's own address, which a
    # faked X-Forwarded-For can't change. Unset (local): the whole header is trusted.
    "NUM_PROXIES": int(n) if (n := env("NUM_PROXIES")) else None,
    "DEFAULT_THROTTLE_RATES": {
        # Per internet address: many phones share one carrier or mall address, and each number has its own limit
        # (OTP_MAX_PER_HOUR), so this only stops floods (round 4: 10 blocked real shoppers).
        "otp_request": "120/hour",
        "otp_verify": "30/hour",
        "auth": "60/hour",
        "token_refresh": "600/hour",
        "staff_login": "30/hour",
        "contact": "10/hour",
        "gift_card": "20/hour",
        "wallet_top_up": "10/hour",  # balance checks: codes can't be found by guessing
        "geo": "60/hour",  # Use my location: OpenStreetMap's free lookup is shared by the whole shop
        "events": "1200/hour",  # anonymous shop counts; generous, as many phones share one mobile-network address
    },
}

SPECTACULAR_SETTINGS = {
    "TITLE": "PRIMZEE API",
    "VERSION": "1.0.0",
    "SCHEMA_PATH_PREFIX": "/api/v1",
    "COMPONENT_SPLIT_REQUEST": True,
    "ENUM_NAME_OVERRIDES": {
        "PaymentMethodEnum": "administration.store_settings.PAYMENT_METHODS",  # what a shopper can choose
        "AnyPaymentMethodEnum": "payments.models.PaymentMethod",  # also gift_card (recorded, never chosen)
        "CardPaymentMethodEnum": ["card", "apple_pay", "google_pay"],
        "ActiveStatusEnum": "catalog.models.VariantStatus",  # shades and SKUs: active / inactive
        "TransferKindEnum": "accounting.models.TransferKind",  # courier / gateway payouts, owner money
        "GiftCardStatusEnum": "payments.models.GiftCardStatus",
        "ReorderIntervalEnum": [(30, 30), (60, 60), (90, 90)],  # subscribe & reorder: 30, 60 or 90 days
        "PrismBaseEnum": "identity.models.PrismBase",
        "LensUseEnum": "optical.models.LensUse",
        "LabJobStatusEnum": "optical.models.JobStatus",
    },
    # HTTP docs are staff-only outside dev; codegen uses `manage.py spectacular --file` instead.
    "SERVE_PERMISSIONS": ["rest_framework.permissions.AllowAny" if DEBUG else "rest_framework.permissions.IsAdminUser"],
    # Leave the docs endpoint out of the schema: its access depends on DEBUG, so the committed file would differ
    # between a dev machine and CI.
    "SERVE_INCLUDE_SCHEMA": False,
}

ACCESS_TOKEN_LIFETIME = timedelta(minutes=15)
REFRESH_TOKEN_LIFETIME = timedelta(days=30)
SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": ACCESS_TOKEN_LIFETIME,
    "REFRESH_TOKEN_LIFETIME": REFRESH_TOKEN_LIFETIME,
    "SIGNING_KEY": env("JWT_SIGNING_KEY", SECRET_KEY),
    "UPDATE_LAST_LOGIN": False,
}

# Web and admin keep tokens in httpOnly cookies on the API's own host, so they never reach cdn. or tryon. Only the
# readable sign-in hint goes on this parent domain (.primzee.com), where the sites read it. Apps send headers.
AUTH_COOKIE_DOMAIN = env("AUTH_COOKIE_DOMAIN") or None
AUTH_COOKIE_SECURE = not DEBUG
OTP_TTL = timedelta(minutes=5)
STAFF_LOGIN_MAX_FAILURES = 10
STAFF_LOGIN_LOCKOUT = timedelta(minutes=15)
# Shopper sign-in: WhatsApp OTP (Cloud API authentication template), Google, Apple.
WHATSAPP_TOKEN = env("WHATSAPP_TOKEN", "")
WHATSAPP_PHONE_NUMBER_ID = env("WHATSAPP_PHONE_NUMBER_ID", "")
WHATSAPP_OTP_TEMPLATE = env("WHATSAPP_OTP_TEMPLATE", "primzee_login_code")
WHATSAPP_API_VERSION = env("WHATSAPP_API_VERSION", "v24.0")
GOOGLE_CLIENT_IDS = [c for c in env("GOOGLE_CLIENT_IDS", "").split(",") if c]  # web, iOS and Android client ids
VTO_BASE_URL = env("VTO_BASE_URL", "https://vto.imailcode.workers.dev")  # tryon.primzee.com once its domain is set up
# Publish in PRIMZEE Admin starts the VTO's Publish catalogue workflow (GitHub Actions) with the published list; it
# checks every lens and deploys the try-on. Token: fine-grained, that one repository, Actions read and write only.
# Empty: Publish only saves the snapshot (a VTO built on a laptop can read it), and the admin says so.
VTO_DEPLOY_REPO = env("VTO_DEPLOY_REPO", "Prabhneet-Web/vto")
VTO_DEPLOY_TOKEN = env("VTO_DEPLOY_TOKEN", "")
APPLE_CLIENT_IDS = [c for c in env("APPLE_CLIENT_IDS", "").split(",") if c]  # Services ID (web) and bundle id (app)
OTP_MAX_ATTEMPTS = 5
OTP_MAX_PER_HOUR = 5
# Local testing only: every WhatsApp sign-in code is this (e.g. 123456). Ignored unless DEBUG is on and WhatsApp
# isn't connected, so a live server can never use it.
DEV_OTP_CODE = env("DEV_OTP_CODE", "")

CORS_ALLOWED_ORIGINS = [o for o in env("CORS_ALLOWED_ORIGINS", "").split(",") if o]
CORS_ALLOW_CREDENTIALS = True
CORS_EXPOSE_HEADERS = ["X-Cart-Token", "X-Request-ID"]
CORS_ALLOW_HEADERS = [
    "accept",
    "accept-language",
    "authorization",
    "content-type",
    "idempotency-key",
    "x-cart-token",
    "x-client",
    "x-order-token",
    "x-request-id",
]

EMAIL_BACKEND = env("EMAIL_BACKEND", "django.core.mail.backends.console.EmailBackend")
DEFAULT_FROM_EMAIL = env("DEFAULT_FROM_EMAIL", "PRIMZEE <no-reply@primzee.com>")
# The email provider's SMTP, once EMAIL_BACKEND is the SMTP one (docs/owner-inputs.md #2).
EMAIL_HOST = env("EMAIL_HOST", "localhost")
EMAIL_PORT = int(env("EMAIL_PORT", "587"))
EMAIL_HOST_USER = env("EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = env("EMAIL_HOST_PASSWORD", "")
EMAIL_USE_TLS = env("EMAIL_USE_TLS", "1") == "1"

CELERY_BROKER_URL = REDIS_URL
CELERY_TASK_ALWAYS_EAGER = env("CELERY_TASK_ALWAYS_EAGER") == "1"  # local dev without a worker
CELERY_TASK_ACKS_LATE = True
# The beat hours in config/celery.py are UTC. Without this Celery takes TIME_ZONE (Doha) and runs every job 3 hours
# early: 08:00 reminders at 05:00.
CELERY_TIMEZONE = "UTC"

APP_ENV = env("APP_ENV", "development")  # development | staging | production
SITE_URL = env("SITE_URL", "http://localhost:3000")  # PRIMZEE Web, for payment return links
# OpenStreetMap asks every app to name itself on each address lookup (Use my location).
GEOCODER_USER_AGENT = env("GEOCODER_USER_AGENT", f"PRIMZEE shop (+{SITE_URL})")
ADMIN_URL = env("ADMIN_URL", "http://localhost:5173")  # PRIMZEE Admin, for staff invite and reset links
# This API's own public address: links to uploaded images made outside a request (seed, imports). Not needed when
# MEDIA_URL is already a full address (a CDN).
API_PUBLIC_URL = env("API_PUBLIC_URL", "http://localhost:8000")
PAYMENT_PROVIDER = env("PAYMENT_PROVIDER", "fake")  # the real gateway is chosen in phase 4 (open item)

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {"json": {"()": "core.logging.JsonFormatter"}},
    "handlers": {"stdout": {"class": "logging.StreamHandler", "formatter": "json"}},
    "root": {"handlers": ["stdout"], "level": env("LOG_LEVEL", "INFO")},
}

if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SECURE_SSL_REDIRECT = True
    SECURE_REDIRECT_EXEMPT = [r"^api/v1/health$"]
    SECURE_HSTS_SECONDS = 31536000
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD = True
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True

if dsn := env("SENTRY_DSN"):
    import sentry_sdk

    sentry_sdk.init(dsn=dsn, environment=env("SENTRY_ENVIRONMENT", "production"), send_default_pii=False)
