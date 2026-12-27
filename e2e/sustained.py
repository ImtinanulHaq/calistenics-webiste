"""Run via a disposable local Compose backend container, separate from Gunicorn."""

import os
import re
import time
from concurrent.futures import ThreadPoolExecutor
from math import ceil
from threading import Lock
from uuid import uuid4

import requests
from apps.accounts.models import User
from django.contrib.sessions.models import Session
from django.db import connection
from django.test import Client

if os.environ.get("DJANGO_SETTINGS_MODULE") != "config.settings.local":
    raise RuntimeError("Use only with the seeded local Compose stack.")

origin = "http://proxy"
headers = {"Host": "localhost"}
home = requests.get(origin + "/", headers=headers, timeout=5, allow_redirects=False)
media = re.search(r"/media/[a-f0-9]{32}\.webp", home.text)
if not media or "initial-site" not in home.text:
    raise RuntimeError("Seeded homepage required.")
guest = ["/", media[0], "/programs", "/skills/planche", "/community", "/events"]
member = ["/api/v1/auth/session/", "/account", "/api/v1/me/", "/events", "/programs"]
staff = ["/api/v1/auth/session/", "/api/v1/admin/overview/", "/api/v1/admin/media/"]


def stage(auth, users, seconds):
    accounts, keys, samples = [], [], []
    active = peak = connections = 0
    lock = Lock()
    try:
        if auth:
            for i in range(users):
                user = User.objects.create(
                    email=f"{uuid4()}@example.test",
                    name="Test",
                    role="admin" if i == 0 else "member",
                )
                accounts.append(user)
                client = Client()
                client.force_login(user)
                session = client.session
                session["start"] = time.time()
                session.save()
                keys.append(session.session_key)

        def visit(i):
            nonlocal active, peak
            routes = (member if i else staff) if auth else guest
            with requests.Session() as http:
                http.trust_env = False
                http.headers.update(headers)
                if auth:
                    http.cookies["sessionid"] = keys[i]
                for j in range(seconds):
                    due = start + j + i / users
                    time.sleep(max(0, due - time.monotonic()))
                    if time.monotonic() - due > 1:
                        raise RuntimeError("Driver behind schedule")
                    route = routes[(i + j) % len(routes)]
                    if not auth and i == 0 and j % 2 == 1:
                        route = "/api/v1/content/skills/?q=plan"
                    with lock:
                        active += 1
                        peak = max(peak, active)
                    t = time.monotonic()
                    try:
                        r = http.get(origin + route, timeout=5, allow_redirects=False)
                        if r.status_code != 200 or not r.content:
                            raise RuntimeError((route, r.status_code))
                        if not route.startswith(
                            "/media/"
                        ) and "no-store" not in r.headers.get("Cache-Control", ""):
                            raise RuntimeError("Unexpected cache policy")
                        if (
                            route == member[0]
                            and r.json()["user"]["email"] != accounts[i].email
                        ):
                            raise RuntimeError("Session mismatch")
                        with lock:
                            samples.append((time.monotonic() - t) * 1000)
                    finally:
                        with lock:
                            active -= 1

        with ThreadPoolExecutor(max_workers=users) as pool:
            start = time.monotonic() + 0.3
            futures = [pool.submit(visit, i) for i in range(users)]
            while any(not f.done() for f in futures):
                with connection.cursor() as c:
                    c.execute(
                        "SELECT count(*) FROM pg_stat_activity WHERE datname=current_database()"
                    )
                    connections = max(connections, c.fetchone()[0])
                time.sleep(1)
            for future in futures:
                future.result()
        samples.sort()
        print(
            "auth",
            auth,
            "users",
            users,
            "seconds",
            seconds,
            "requests",
            len(samples),
            "peak",
            peak,
            "db",
            connections,
            "p50/95/99 ms",
            [round(samples[ceil(len(samples) * q) - 1], 2) for q in (0.5, 0.95, 0.99)],
            flush=True,
        )
    finally:
        Session.objects.filter(session_key__in=keys).delete()
        User.objects.filter(pk__in=[u.pk for u in accounts]).delete()


stage(False, 40, 180)
stage(True, 12, 120)
