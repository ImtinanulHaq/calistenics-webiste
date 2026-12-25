from django.core.exceptions import ImproperlyConfigured

from .base import *

for key in [
    "DOMAIN",
    "DJANGO_SECRET_KEY",
    "OTP_PEPPER",
    "POSTGRES_PASSWORD",
    "REDIS_PASSWORD",
    "SMTP_HOST",
    "SMTP_USER",
    "SMTP_PASSWORD",
    "FROM_EMAIL",
]:
    value = env(key, "").strip().lower()
    if (
        len(value)
        < (
            16
            if key == "SMTP_PASSWORD"
            else 32
            if key.endswith(("KEY", "PASSWORD", "PEPPER"))
            else 4
        )
        or any(
            x in value
            for x in [
                "example",
                "placeholder",
                "change-me",
                "changeme",
                "local-only",
                "localhost",
            ]
        )
        or len(set(value)) < 4
    ):
        raise ImproperlyConfigured("Configure " + key)
ALLOWED_HOSTS = [env("DOMAIN"), "127.0.0.1"]
CSRF_TRUSTED_ORIGINS = ["https://" + env("DOMAIN")]
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_SSL_REDIRECT = True
SECURE_REDIRECT_EXEMPT = ["^health/$"]
SESSION_COOKIE_SECURE = CSRF_COOKIE_SECURE = True
SECURE_HSTS_SECONDS = int(env("HSTS_SECONDS", "300"))
EMAIL_HOST = env("SMTP_HOST")
EMAIL_PORT = int(env("SMTP_PORT", "587"))
EMAIL_HOST_USER = env("SMTP_USER")
EMAIL_HOST_PASSWORD = env("SMTP_PASSWORD")
EMAIL_USE_TLS = True
DEFAULT_FROM_EMAIL = env("FROM_EMAIL")
