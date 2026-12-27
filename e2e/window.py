"""Check fixed-window counts against the actual local Redis cache."""
import os
from concurrent.futures import ThreadPoolExecutor
from time import sleep
from uuid import uuid4

from apps.accounts.security import digest, limit
from django.core.cache import cache
from rest_framework.exceptions import Throttled

if os.environ.get("DJANGO_SETTINGS_MODULE") != "config.settings.local":
    raise RuntimeError("Only for the local Compose backend.")

raw = "window-test-" + uuid4().hex
key = digest(raw)


def attempt(_):
    try:
        limit(raw, 5, 60)
        return True
    except Throttled:
        return False


try:
    with ThreadPoolExecutor(max_workers=8) as pool:
        assert sum(pool.map(attempt, range(20))) == 5
    assert cache.get(key) == 20
    # Simulate a counter near expiry, including one created by the old code.
    cache.set(key, 5, timeout=1)
    assert not attempt(0)
    sleep(1.2)
    assert attempt(0)
    assert cache.get(key) == 1
    print("Concurrent limit, throttling, expiry and fresh window passed")
finally:
    cache.delete(key)
