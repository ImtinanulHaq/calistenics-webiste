"""Only run via the internal Docker network in e2e/render-smoke."""

import subprocess
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory

import requests
from apps.accounts.models import User
from apps.core.models import Entry, Media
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
    with TemporaryDirectory() as tmp:
        source = Path(tmp) / "fixture.mp4"
        subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-f",
                "lavfi",
                "-i",
                f"testsrc2=s=1280x720:r=24:d={seconds}",
                "-c:v",
                "libx264",
                "-threads",
                "2",
                "-preset",
                "veryfast",
                "-crf",
                "24",
                "-maxrate",
                "1800k",
                "-bufsize",
                "3600k",
                "-movflags",
                "+faststart",
                str(source),
            ],
            check=True,
        )
        return source.read_bytes()


def send(h, data, expected=(200, 409)):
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
    if r.status_code not in expected:
        raise RuntimeError((r.status_code, r.text[:140]))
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
        before = Media.objects.count()
        tasks = [pool.submit(send, h, data) for h in clients[:count]]
        time.sleep(0.45)
        visitors = [pool.submit(read, p) for p in ["/healthz", "/", "/", "/", "/"]]
        time.sleep(0.4)
        with connection.cursor() as c:
            c.execute(
                "select count(*),count(*) filter(where wait_event_type='Lock') from pg_stat_activity where datname=current_database()"
            )
            print("DB total, waiting", c.fetchone())
        latencies = [v.result()[0] for v in visitors]
        print("health and home ms", latencies)
        assert max(latencies) < 5000
        ids = [t.result() for t in tasks]
        ids = [key for key in ids if key]
        assert len(ids) == 1 and Media.objects.count() == before + 1
        assert not Media.objects.filter(status="processing").exists()
        if ids:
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

before = Media.objects.count()
for invalid in [b"not video", data[: len(data) // 2], b"x" * 25000001]:
    send(clients[0], invalid, (400, 413))
    assert Media.objects.count() == before
print("Invalid, truncated and oversized files rejected without new rows")
