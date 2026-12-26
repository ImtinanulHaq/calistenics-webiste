"""Local-only HTTP contention check via Compose backend manage.py shell."""

import os
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier
from uuid import uuid4

import requests
from apps.accounts.models import User
from apps.core.models import Entry, Registration
from django.contrib.sessions.models import Session
from django.test import Client
from django.utils.timezone import now

if os.environ.get("DJANGO_SETTINGS_MODULE") != "config.settings.local":
    raise RuntimeError("Use the local Compose backend.")

base = "http://proxy/api/v1/"
barrier = Barrier(8)


def browse(pair):
    user, key = pair
    with requests.Session() as http:
        http.trust_env = False
        http.cookies["sessionid"] = key
        http.headers["Host"] = "localhost"
        response = http.get(base + "auth/session/", timeout=8)
        assert response.json()["user"]["email"] == user.email
        assert "no-store" in response.headers["Cache-Control"]
        http.headers["X-CSRFToken"] = http.cookies["csrftoken"]
        barrier.wait(timeout=12)
        if user.staff:
            for section in ("overview", "media", "homepage"):
                admin = http.get(base + "admin/" + section + "/", timeout=8)
                assert admin.ok and "no-store" in admin.headers["Cache-Control"]
            return None
        url = base + "me/events/" + str(event.pk) + "/"
        response = http.post(url, json={"medical": True}, timeout=8)
        if response.status_code == 400:
            assert "full" in response.json()["error"]
        return response.status_code


accounts = []
keys = []
event = Entry.objects.create(
    kind="events",
    title="Local concurrency test",
    slug=str(uuid4()),
    starts=now() + timedelta(hours=1),
    capacity=2,
    published=True,
)
try:
    for i in range(barrier.parties):
        user = User.objects.create(
            email=f"{uuid4()}@example.test",
            name="Test",
            role="admin" if i >= 6 else "member",
        )
        accounts.append(user)
        client = Client()
        client.force_login(user)
        session = client.session
        session["start"] = time.time()
        session.save()
        keys.append(session.session_key)
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(browse, zip(accounts, keys)))
    assert (
        results.count(200) == 2 and results.count(400) == 4 and results.count(None) == 2
    )
    assert (
        Registration.objects.filter(event=event).values("user").distinct().count() == 2
    )
    print(
        "Eight isolated sessions, two admin readers and six contenders for two seats passed."
    )
finally:
    Session.objects.filter(session_key__in=keys).delete()
    User.objects.filter(pk__in=[user.pk for user in accounts]).delete()
    event.delete()
