"""Read-only public data. Never retain requests, users or rendered responses."""

from functools import lru_cache
from time import monotonic

from django.db import connection


def revision():
    # PostgreSQL triggers cover bulk updates, imports, M2M changes and other workers.
    # Never cache an uncommitted view or a backend without the triggers.
    if connection.vendor != "postgresql" or not connection.get_autocommit():
        return None
    with connection.cursor() as cursor:
        cursor.execute("SELECT token FROM core_public_revision")
        row = cursor.fetchone()
    # Refresh well before the 900 second storage signature lifetime.
    return (row[0], int(monotonic() // 120)) if row else None


def public_data(build):
    @lru_cache(maxsize=1)
    def cached(key):
        return build()

    def read(key):
        return build() if key is None else cached(key)

    return read
