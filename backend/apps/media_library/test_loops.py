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


def test_render_admission():
    from django.test import RequestFactory

    from config.edge import Headers

    edge = Headers(None)
    with edge.media_slot:
        response = edge(RequestFactory().post("/api/v1/admin/media/", {"a": "b"}))
        assert response.status_code == 409
        assert edge(RequestFactory().get("/healthz")).status_code == 200


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="Needs FFmpeg")
def test_render_upload(admin, settings, tmp_path, monkeypatch):
    from django.core.files.storage import default_storage
    from django.db import connection

    from apps.media_library import ready

    settings.RENDER_PUBLIC = True
    # Generate a real non-fragmented file, including audio that a loop must drop.
    source = tmp_path / "input.mp4"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-i", "pipe:0", "-c", "copy", str(source)],
        input=make_clip(1),
        check=True,
        timeout=10,
    )
    content = source.read_bytes()
    source.unlink()
    incompatible = tmp_path / "other.mp4"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-i", "pipe:0", "-c:v", "mpeg4", str(incompatible)],
        input=content,
        check=True,
        timeout=10,
    )
    assert send(admin, incompatible.read_bytes()).status_code == 400
    incompatible.unlink()
    assert send(admin, content[: len(content) // 2]).status_code == 400
    assert send(admin, content + b"x" * 25000000).status_code == 400
    assert not Media.objects.exists()
    original = ready.checked_video

    def verify(*args):
        assert not connection.in_atomic_block
        return original(*args)

    monkeypatch.setattr(ready, "checked_video", verify)
    response = send(admin, content)
    assert response.status_code == 200, response.data
    asset = Media.objects.get()
    assert asset.status == "ready"
    old = {asset.file.name, asset.small.name}
    with Image.open(asset.small.path) as image:
        assert image.format == "WEBP"
    streams = json.loads(
        subprocess.check_output(
            ["ffprobe", "-v", "error", "-show_streams", "-of", "json", asset.file.path],
            timeout=10,
        )
    )["streams"]
    assert len(streams) == 1 and streams[0]["codec_name"] == "h264"
    save = default_storage.save

    def interrupted(name, data):
        result = save(name, data)
        if name.endswith(".mp4"):
            raise OSError("Simulated lost acknowledgement")
        return result

    with monkeypatch.context() as patch:
        patch.setattr(default_storage, "save", interrupted)
        assert send(admin, content, asset=asset).status_code == 503
    asset.refresh_from_db()
    assert {asset.file.name, asset.small.name} == old
    assert {
        str(p.relative_to(tmp_path)) for p in tmp_path.rglob("*") if p.is_file()
    } == old
    with monkeypatch.context() as patch:

        def fail(*args):
            raise RuntimeError("Write aborted")

        patch.setattr("apps.core.views.audit", fail)
        assert send(admin, content).status_code == 503
    assert Media.objects.count() == 1
    assert {
        str(p.relative_to(tmp_path)) for p in tmp_path.rglob("*") if p.is_file()
    } == old
    assert send(admin, content, asset=asset).status_code == 200
    assert all(not default_storage.exists(name) for name in old)


@pytest.mark.parametrize("render", [False, True])
def test_image_framing_preserves_source(admin, settings, tmp_path, render):
    from io import BytesIO

    settings.RENDER_PUBLIC = render
    base = "/api/v1/admin/media/"

    def photo(width, height):
        output = BytesIO()
        Image.new("RGB", (width, height), "gold").save(output, format="PNG")
        return output.getvalue()

    def upload_data(source):
        return {
            "permission": "yes",
            "alt": "Planche",
            "upload": SimpleUploadedFile(
                "original.png", source, content_type="image/png"
            ),
            "fit": "cover",
            "zoom": 1.5,
            "x": 96,
            "y": 0,
        }

    source = photo(2400, 3000)
    response = admin.post(base, upload_data(source), format="multipart")
    assert response.status_code == 200, response.data
    asset = Media.objects.get()
    assert (asset.fit, asset.zoom, asset.x, asset.y) == ("cover", 1.5, 96, 0)
    assert len(asset.originals) == 1
    key = asset.originals[0]
    assert key.startswith("originals/") and (tmp_path / key).read_bytes() == source
    assert "originals" not in response.data
    assert "originals" not in admin.get(base).data[0]
    assert (
        APIClient()
        .get(f"/published-media/{asset.pk}/originals/{key.split('/')[-1]}")
        .status_code
        == 404
    )
    for field, size in [(asset.file, (1600, 2000)), (asset.small, (576, 720))]:
        with Image.open(field.path) as image:
            assert image.size == size and image.format == "WEBP"
    url = base + str(asset.pk) + "/"
    for invalid in [
        {"zoom": "NaN"},
        {"zoom": 5},
        {"fit": "contain"},
        {"x": 101},
        {"fit": "stretch"},
    ]:
        assert admin.patch(url, invalid, format="multipart").status_code == 400
    assert (
        admin.post(url, {"fit": "contain", "zoom": 1}, format="multipart").status_code
        == 200
    )
    filename = asset.file.name
    asset.refresh_from_db()
    assert (
        asset.fit == "contain"
        and asset.file.name == filename
        and asset.originals == [key]
    )
    second = photo(800, 450)
    assert admin.post(url, upload_data(second), format="multipart").status_code == 200
    asset.refresh_from_db()
    assert len(asset.originals) == 2
    assert [(tmp_path / name).read_bytes() for name in asset.originals] == [
        source,
        second,
    ]


def test_webp_only_bucket(admin, settings, tmp_path, monkeypatch):
    from io import BytesIO

    from django.core.files.storage import default_storage

    settings.RENDER_PUBLIC = True
    save = default_storage.save

    class BlockedFormat(Exception):
        response = {"Error": {"Code": "InvalidMimeType"}}

    def restricted(name, content):
        if name.endswith((".png", ".jpg")):
            raise BlockedFormat()
        return save(name, content)

    monkeypatch.setattr(default_storage, "save", restricted)
    for ext, fmt in [("png", "PNG"), ("jpg", "JPEG"), ("webp", "WEBP")]:
        data = BytesIO()
        Image.new("RGB", (64, 64)).save(data, fmt)
        response = admin.post(
            "/api/v1/admin/media/",
            {
                "permission": "yes",
                "alt": "Test",
                "upload": SimpleUploadedFile(
                    "photo." + ext, data.getvalue(), content_type="image/" + fmt.lower()
                ),
            },
            format="multipart",
        )
        if ext == "webp":
            assert response.status_code == 200 and Media.objects.count() == 1
        else:
            assert response.status_code == 400 and "WebP copy" in response.data["error"]
            assert not Media.objects.exists()
            assert not any(p.is_file() for p in tmp_path.rglob("*"))
