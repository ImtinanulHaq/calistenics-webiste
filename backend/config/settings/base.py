import os
from pathlib import Path
from urllib.parse import quote

from celery.schedules import crontab

env = os.environ.get
BASE_DIR = Path(__file__).resolve().parents[2]
SECRET_KEY = env("DJANGO_SECRET_KEY")
OTP_PEPPER = env("OTP_PEPPER")
DEBUG = False
ALLOWED_HOSTS = ["localhost", "127.0.0.1", "backend"]
CSRF_TRUSTED_ORIGINS = ["http://localhost:8080"]
INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.staticfiles",
    "rest_framework",
    "drf_spectacular",
    "axes",
    "apps.accounts",
    "apps.core",
    "apps.hub",
]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "apps.accounts.sessions.ScopedSessions",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "apps.accounts.security.Timeout",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "axes.middleware.AxesMiddleware",
]
ROOT_URLCONF = "config.urls"
AUTH_USER_MODEL = "accounts.User"
AUTHENTICATION_BACKENDS = [
    "axes.backends.AxesStandaloneBackend",
    "django.contrib.auth.backends.ModelBackend",
]
AXES_FAILURE_LIMIT = int(env("LOGIN_LIMIT", "5"))
AXES_COOLOFF_TIME = 0.25
AXES_LOCKOUT_PARAMETERS = [["username", "ip_address"]]
AXES_CLIENT_IP_CALLABLE = "apps.accounts.security.ip"
AXES_USERNAME_FORM_FIELD = "email"
AXES_HANDLER = "axes.handlers.cache.AxesCacheHandler"
AXES_RESET_ON_SUCCESS = True
AXES_ENABLED = True
PASSWORD_HASHERS = ["django.contrib.auth.hashers.Argon2PasswordHasher"]
SESSION_COOKIE_AGE = 604800
SESSION_SAVE_EVERY_REQUEST = False
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
SECURE_REFERRER_POLICY = "strict-origin-when-cross-origin"
DATABASES = {
    "default": dict(
        ENGINE="django.db.backends.postgresql",
        HOST="db",
        NAME="community",
        CONN_MAX_AGE=60,
        CONN_HEALTH_CHECKS=True,
        OPTIONS={"connect_timeout": 5},
        USER="postgres",
        PASSWORD=env("POSTGRES_PASSWORD"),
    )
}
REDIS = "redis://:" + quote(env("REDIS_PASSWORD", ""), safe="") + "@redis:6379/"
CACHES = {
    "default": dict(
        BACKEND="django.core.cache.backends.redis.RedisCache",
        LOCATION=REDIS + "1",
        OPTIONS={"socket_timeout": 3, "socket_connect_timeout": 3},
    )
}
CELERY_BROKER_URL = REDIS + "0"
CELERY_BEAT_SCHEDULE = {
    "workout-reminders": {
        "task": "apps.hub.tasks.workout_reminders",
        "schedule": crontab(minute="*"),
        "options": {"expires": 55},
    },
    "cleanup": {"task": "apps.accounts.tasks.cleanup", "schedule": crontab(minute=0)},
}
CELERY_TASK_IGNORE_RESULT = True
STATIC_URL = "/static/"
STATIC_ROOT = "/static-data"
MEDIA_ROOT = "/media-data"
MEDIA_URL = "/media/"
USE_TZ = True
TIME_ZONE = "UTC"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
EMAIL_HOST = "mailpit"
EMAIL_PORT = 1025
EMAIL_TIMEOUT = 10
DEFAULT_FROM_EMAIL = "hello@localhost.test"
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.SessionAuthentication"
    ],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_THROTTLE_CLASSES": ["apps.accounts.security.Limit"],
    "DEFAULT_SCHEMA_CLASS": "apps.core.schema.RouteSchema",
    "EXCEPTION_HANDLER": "apps.accounts.security.error",
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
}
DATA_UPLOAD_MAX_MEMORY_SIZE = 8 * 1024 * 1024
BREACH_CHECK = True
AXES_LOCKOUT_CALLABLE = "apps.accounts.security.locked"
CSRF_FAILURE_VIEW = "apps.accounts.security.denied"
ADMIN_TRUST_DAYS = min(90, max(1, int(env("ADMIN_TRUST_DAYS", "30"))))
