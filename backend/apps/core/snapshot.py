"""Read-only public data. Never retain requests, users or rendered responses."""

from functools import lru_cache
from threading import Lock
from time import monotonic

from django.conf import settings
from django.db import connection


def revision():
    # PostgreSQL triggers cover bulk updates, imports, M2M changes and other workers.
    # Never cache an uncommitted view or a backend without the triggers.
    if connection.vendor != "postgresql" or not connection.get_autocommit():
        return None
    with connection.cursor() as cursor:
        cursor.execute("SELECT token FROM core_public_revision")
        row = cursor.fetchone()
    if not row:
        return None
    # Render public serializers emit same-origin paths, never expiring S3
    # signatures. The database token still invalidates every committed edit.
    if getattr(settings, "RENDER_PUBLIC", False):
        return row[0]
    return (row[0], int(monotonic() // 120))


def public_data(build):
    lock = Lock()

    @lru_cache(maxsize=1)
    def cached(key):
        return build(key)

    def read(key):
        if key is None:
            return build(None)
        # lru_cache alone can run the same cold build in two Gunicorn threads.
        with lock:
            return cached(key)

    return read
