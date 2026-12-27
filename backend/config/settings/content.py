"""Database-only management settings. No web, bucket or email credentials needed."""

from urllib.parse import unquote, urlsplit

from django.core.exceptions import ImproperlyConfigured
from django.db.backends.signals import connection_created

from .base import *

url = urlsplit(env("DATABASE_URL", ""))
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

if not SECRET_KEY or not OTP_PEPPER:
    raise ImproperlyConfigured("Missing management environment.")
