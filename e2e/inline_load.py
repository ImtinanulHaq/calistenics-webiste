"""Only run via the internal Docker network in e2e/render-smoke."""

import subprocess
import time
from concurrent.futures import ThreadPoolExecutor

import requests
from apps.accounts.models import User
from apps.core.models import Entry
from apps.media_library.delivery import delivery_url
from django.conf import settings
from django.db import connection
from django.test import Client

if settings.STORAGE_ORIGIN != "https://mock.storage.supabase.co":
    raise RuntimeError("Expected isolated S3 double")
origin = "http://web:10001"
headers = {"Host": "localhost", "X-Forwarded-Proto": "https"}
clients = []
for i in range(2):
    u = User.objects.create(email=f"load{i}@example.test", role="admin")
    c = Client()
    c.force_login(u)
    session = c.session
    session["start"] = time.time()
    session.save()
    h = requests.Session()
    h.trust_env = False
    h.headers.update(headers)
    h.cookies["sessionid"] = session.session_key
    r = h.get(origin + "/api/v1/auth/session/", timeout=10)
    assert r.json()["user"]["email"] == u.email
    token = r.cookies["csrftoken"]
    h.headers.update(
        {
            "Origin": "https://localhost",
            "X-CSRFToken": token,
            "Cookie": f"sessionid={session.session_key}; csrftoken={token}",
        }
    )
    clients.append(h)


def clip(seconds):
    return subprocess.check_output(
        [
            "ffmpeg",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            f"testsrc2=s=1280x720:d={seconds}",
            "-c:v",
            "libx264",
            "-threads",
            "2",
            "-movflags",
            "frag_keyframe+empty_moov",
            "-f",
            "mp4",
            "pipe:1",
        ]
    )


def send(h, data):
    t = time.monotonic()
    r = h.post(
        origin + "/api/v1/admin/media/",
        files={"upload": ("exercise.mp4", data, "video/mp4")},
        data={
            "permission": "yes",
            "description": "Training",
            "alt": "Exercise",
            "homepage_loop": "yes",
        },
        timeout=150,
    )
    print(
        "upload", len(data), r.status_code, round(time.monotonic() - t, 2), flush=True
    )
    if r.status_code not in (200, 503):
        raise RuntimeError(r.status_code)
    if r.status_code == 200:
        assert r.json()["status"] == "ready"
        return r.json()["id"]


def read(path):
    t = time.monotonic()
    r = requests.get(origin + path, headers=headers, timeout=130)
    assert r.status_code == 200 and r.content
    return (round((time.monotonic() - t) * 1000), len(r.content))


with ThreadPoolExecutor(max_workers=10) as pool:
    for seconds, count in [(2, 1), (2, 2), (20, 1)]:
        data = clip(seconds)
        tasks = [pool.submit(send, h, data) for h in clients[:count]]
        time.sleep(0.45)
        visitors = [pool.submit(read, p) for p in ["/healthz", "/", "/", "/", "/"]]
        time.sleep(0.4)
        with connection.cursor() as c:
            c.execute(
                "select count(*),count(*) filter(where wait_event_type='Lock') from pg_stat_activity where datname=current_database()"
            )
            print("DB total, waiting", c.fetchone())
        print("health and home ms", [v.result()[0] for v in visitors])
        ids = [t.result() for t in tasks]
        if seconds == 2:
            assert all(ids)
            hero = Entry.objects.get(kind="homepage", slug="hero")
            hero.video_id = ids[0]
            hero.save()
            paths = [
                "/",
                delivery_url(hero.video, "small"),
                delivery_url(hero.video, "file"),
            ]
            results = list(pool.map(read, paths * 10))
            print(
                "30 mixed reads, total bytes, p95 ms",
                sum(b for _, b in results),
                sorted(t for t, _ in results)[28],
            )
