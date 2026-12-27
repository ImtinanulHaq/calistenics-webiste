import json
import shutil
import subprocess

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.core.models import Entry, Media

pytestmark = pytest.mark.django_db(transaction=True)


@pytest.fixture
def admin(settings, tmp_path):
    settings.INLINE_JOBS = True
    settings.PENDING_ROOT = settings.MEDIA_ROOT = tmp_path
    client = APIClient()
    client.force_authenticate(
        User.objects.create(email="staff@example.test", role="admin")
    )
    return client


def send(client, content, mime="video/mp4", asset=None):
    data = {
        "permission": "yes",
        "alt": "Clip",
        "description": "Training",
        "homepage_loop": "yes",
        "upload": SimpleUploadedFile("clip.mp4", content, content_type=mime),
    }
    base = "/api/v1/admin/media/"
    if asset:
        return client.patch(base + str(asset.pk) + "/", data, format="multipart")
    return client.post(base, data, format="multipart")


def test_loop_restrictions(admin):
    assert send(APIClient(), b"bad").status_code == 403
    assert send(admin, b"bad", mime="image/png").status_code == 400
    assert send(admin, b"bad").status_code == 400
    assert not Media.objects.exists()


def make_clip(duration):
    return subprocess.check_output(
        [
            "ffmpeg",
            "-v",
            "error",
            "-f",
            "lavfi",
            "-i",
            f"color=blue:s=160x120:r=30:d={duration}",
            "-f",
            "lavfi",
            "-i",
            f"sine=frequency=440:duration={duration}",
            "-threads",
            "1",
            "-c:v",
            "libx264",
            "-movflags",
            "frag_keyframe+empty_moov",
            "-f",
            "mp4",
            "pipe:1",
        ],
        timeout=20,
    )


@pytest.mark.skipif(
    not shutil.which("ffmpeg"), reason="Needs the existing video toolchain"
)
def test_loop_lifecycle(admin):
    content = make_clip(1)
    assert send(admin, content, mime="video/webm").status_code == 400
    assert send(admin, make_clip(21)).status_code == 503
    assert not Media.objects.exists()
    response = send(admin, content)
    assert response.status_code == 200
    clip = Media.objects.get()
    guest = APIClient()
    path = response.json()["file"]
    assert path.endswith(".mp4") and path.startswith("/published-media/")
    assert guest.get(path).status_code == 404
    with Image.open(clip.small.path) as poster:
        assert poster.format == "WEBP"
    info = json.loads(
        subprocess.check_output(
            ["ffprobe", "-v", "error", "-show_streams", "-of", "json", clip.file.path],
            timeout=10,
        )
    )
    (stream,) = info["streams"]
    assert stream["codec_name"] == "h264" and stream["avg_frame_rate"] == "24/1"
    entry = Entry.objects.create(
        kind="homepage", title="Test", slug="hero", published=True
    )
    url = f"/api/v1/admin/homepage/{entry.pk}/"
    assert admin.patch(url, {"video": str(clip.pk)}, format="json").status_code == 200
    partial = guest.get(path, HTTP_RANGE="bytes=0-15")
    assert partial.status_code == 206 and b"ftyp" in b"".join(partial.streaming_content)
    partial.close()
    assert guest.get(path, HTTP_RANGE="bytes=99999999-").status_code == 416
    assert guest.get(path + "other").status_code == 404
    media_url = f"/api/v1/admin/media/{clip.pk}/"
    assert admin.delete(media_url).status_code == 400
    old = [clip.file, clip.small]
    assert send(admin, content, asset=clip).status_code == 200
    clip.refresh_from_db()
    assert guest.get(path).status_code == 404
    assert all(not f.storage.exists(f.name) for f in old)
    assert admin.patch(url, {"video": None}, format="json").status_code == 200
    assert admin.delete(media_url).status_code == 200
    assert all(not f.storage.exists(f.name) for f in [clip.file, clip.small])
