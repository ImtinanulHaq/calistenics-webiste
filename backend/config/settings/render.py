"""Single public Render web service. No private network callers."""

import re
from urllib.parse import unquote, urlsplit

from botocore.config import Config
from django.core.exceptions import ImproperlyConfigured
from django.db.backends.signals import connection_created

from .base import *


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
url = urlsplit(required("DATABASE_URL"))
if (
    url.scheme not in ("postgres", "postgresql")
    or not url.hostname
    or not url.password
    or not url.username
    or url.port != 5432
    or url.path in ("", "/")
):
    raise ImproperlyConfigured(
        "Use the Session pooler URI with port 5432 and an encoded password."
    )
options = {"connect_timeout": 8, "sslmode": "require", "prepare_threshold": None}
if env("PGSSLROOTCERT"):
    options.update(sslmode="verify-full", sslrootcert=env("PGSSLROOTCERT"))
db = dict(
    ENGINE="django.db.backends.postgresql",
    NAME=unquote(url.path[1:]),
    HOST=url.hostname,
    PORT=5432,
    USER=unquote(url.username),
    PASSWORD=unquote(url.password),
    CONN_MAX_AGE=60,
    CONN_HEALTH_CHECKS=True,
    OPTIONS=options,
)
DATABASES = {"default": db, "limits": db.copy()}


def private_schema(sender, connection, **kwargs):
    with connection.cursor() as cursor:
        cursor.execute("SET search_path TO fitness")


connection_created.connect(private_schema)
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
