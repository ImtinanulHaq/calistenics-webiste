"""Single public Render web service. No private network callers."""

import re

from botocore.config import Config
from django.core.exceptions import ImproperlyConfigured

from .content import *


def required(key, length=1):
    value = env(key, "").strip()
    if len(value) < length or "local-only" in value:
        raise ImproperlyConfigured("Configure " + key)
    return value


SECRET_KEY = required("DJANGO_SECRET_KEY", 50)
OTP_PEPPER = required("OTP_PEPPER", 50)
if SECRET_KEY == OTP_PEPPER:
    raise ImproperlyConfigured("Use independent secrets.")
ALLOWED_HOSTS = [required("RENDER_EXTERNAL_HOSTNAME")]
if env("DOMAIN"):
    ALLOWED_HOSTS.append(env("DOMAIN"))
CSRF_TRUSTED_ORIGINS = ["https://" + host for host in ALLOWED_HOSTS]
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_SSL_REDIRECT = True
SECURE_REDIRECT_EXEMPT = ["^healthz$", "^readyz$"]
SESSION_COOKIE_SECURE = CSRF_COOKIE_SECURE = True
SECURE_HSTS_SECONDS = 86400
RENDER_PUBLIC = True
MIDDLEWARE = [
    "config.edge.Headers",
    "config.jobs.FinishMail",
    MIDDLEWARE[0],
    "whitenoise.middleware.WhiteNoiseMiddleware",
    *MIDDLEWARE[1:],
]
WHITENOISE_ROOT = BASE_DIR.parent / "frontend/dist"
WHITENOISE_INDEX_FILE = False
WHITENOISE_IMMUTABLE_FILE_TEST = r"^/assets/[^/]+-[A-Za-z0-9_-]{8}\.(js|css|woff2?)$"
WHITENOISE_ALLOW_ALL_ORIGINS = False
CACHES = {
    "default": dict(
        BACKEND="django.core.cache.backends.db.DatabaseCache", LOCATION="fitness_cache"
    )
}
AXES_HANDLER = "axes.handlers.database.AxesDatabaseHandler"
INLINE_JOBS = True
EMAIL_BACKEND = "config.brevo.Backend"
DEFAULT_FROM_EMAIL = required("FROM_EMAIL")
BREVO_KEY = required("BREVO_API_KEY")
MAIL_LIMIT = min(300, int(env("MAIL_LIMIT", "290")))
ref = required("SUPABASE_PROJECT_REF")
if not re.fullmatch("[a-z0-9]+", ref):
    raise ImproperlyConfigured("Invalid project reference.")
STORAGE_ORIGIN = f"https://{ref}.storage.supabase.co"
STORAGES = {
    "default": {
        "BACKEND": "storages.backends.s3.S3Storage",
        "OPTIONS": dict(
            access_key=required("S3_ACCESS_KEY_ID"),
            secret_key=required("S3_SECRET_ACCESS_KEY"),
            region_name=required("S3_REGION"),
            bucket_name="fitness-media",
            endpoint_url=STORAGE_ORIGIN + "/storage/v1/s3",
            addressing_style="path",
            client_config=Config(
                signature_version="s3v4",
                s3={"addressing_style": "path"},
                connect_timeout=4,
                read_timeout=10,
                retries={"max_attempts": 1},
                request_checksum_calculation="when_required",
                response_checksum_validation="when_required",
            ),
            querystring_auth=True,
            querystring_expire=900,
            file_overwrite=True,
            max_memory_size=1024 * 1024,
        ),
    },
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
}
FILE_UPLOAD_MAX_MEMORY_SIZE = 256000
DATA_UPLOAD_MAX_NUMBER_FILES = 1
