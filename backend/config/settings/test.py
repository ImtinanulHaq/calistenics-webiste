from .base import *

SECRET_KEY = OTP_PEPPER = "test-only"
DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}}
CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
CELERY_TASK_ALWAYS_EAGER = True
BREACH_CHECK = False
MEDIA_ROOT = "/tmp/caltest-media"
AXES_HANDLER = "axes.handlers.database.AxesDatabaseHandler"
