import json
import os
import socket
import struct
import subprocess
import uuid
from io import BytesIO
from pathlib import Path
from threading import Lock

from celery import shared_task
from django.conf import settings
from django.core.files.base import ContentFile, File
from django.core.files.storage import default_storage
from django.db import transaction
from PIL import Image, ImageOps
from rest_framework.exceptions import APIException, ValidationError

from apps.core.models import Media
from config.jobs import dispatch

media_lock = Lock()


class MediaFailure(APIException):
    status_code = 503
    default_detail = "Media processing failed. Check storage, file size and format."


def scan(path):
    if os.getenv("SCAN_UPLOADS") != "1":
        return
    with (
        socket.create_connection(("antivirus", 3310), timeout=30) as sock,
        path.open("rb") as f,
    ):
        sock.sendall(b"zINSTREAM\0")
        while chunk := f.read(65536):
            sock.sendall(struct.pack("!I", len(chunk)) + chunk)
        sock.sendall(bytes(4))
        if not sock.recv(512).startswith(b"stream: OK"):
            raise ValidationError("Scan failed.")


def image_limits():
    inline = getattr(settings, "INLINE_JOBS", False)
    mb = int(os.getenv("IMAGE_MB", "10"))
    return {"mb": min(mb, 6) if inline else mb, "mp": 8 if inline else 24}


def check(file, extension):
    file.seek(0)
    header = file.read(32)
    file.seek(0)
    if extension in [".webm", ".mp4"]:
        if (extension == ".mp4" and header[4:8] == b"ftyp") or (
            extension == ".webm" and header.startswith(b"\x1aE\xdf\xa3")
        ):
            return
    else:
        try:
            with Image.open(file, formats=["JPEG", "PNG", "WEBP"]) as im:
                if (
                    im.format
                    == {
                        ".jpg": "JPEG",
                        ".jpeg": "JPEG",
                        ".png": "PNG",
                        ".webp": "WEBP",
                    }.get(extension)
                    and im.width * im.height <= image_limits()["mp"] * 1000000
                ):
                    im.verify()
                    return
        except (OSError, ValueError, SyntaxError, Image.DecompressionBombError) as exc:
            raise ValidationError("Invalid image.") from exc
    raise ValidationError("Invalid file or unsupported format.")


def store_image(m, path, *, store=None):
    with Image.open(path) as im:
        image = ImageOps.exif_transpose(im).convert("RGBA")
        image.info.clear()
        for field, width in [("file", 2000), ("small", 720)]:
            image.thumbnail((width, width), Image.Resampling.LANCZOS)
            name = uuid.uuid4().hex + ".webp"
            if getattr(settings, "INLINE_JOBS", False) and m._state.adding and m.slot:
                name = f"defaults/{m.slot}-{field}.webp"
            buf = BytesIO()
            image.save(buf, format="WEBP", quality=85)
            name = (store or default_storage.save)(name, ContentFile(buf.getvalue()))
            setattr(m, field, name)


def store_upload(asset, path, store):
    """Keep the validated input separate from the two metadata-free display files."""
    store_image(asset, path, store=store)
    with path.open("rb") as stream:
        key = store(f"originals/{uuid.uuid4().hex}{path.suffix}", File(stream))
    asset.originals = [*asset.originals, key]


def validate_upload(m, f, homepage):
    ext = Path(f.name).suffix.lower()
    video = ext in [".mp4", ".webm"]
    homepage = homepage or bool(m.file and m.file.name.endswith(".mp4") and m.small)
    if homepage and (
        not video
        or f.size > 25000000
        or f.content_type != {".mp4": "video/mp4", ".webm": "video/webm"}[ext]
    ):
        raise ValidationError("Choose a matching MP4 or WebM video up to 25 MB.")
    if (
        f.size
        > int(os.getenv("VIDEO_MB", "100") if video else os.getenv("IMAGE_MB", "10"))
        * 1000000
    ):
        raise ValidationError("File too large.")
    if getattr(settings, "INLINE_JOBS", False) and f.size > (
        25000000 if video else 6000000
    ):
        raise ValidationError("Maximum 6 MB per image or 25 MB per video.")
    validate_usage(m, video, homepage)
    check(f, ext)
    return ext, homepage


def upload(m, f, *, homepage=False):
    ext, homepage = validate_upload(m, f, homepage)
    path = Path(getattr(settings, "PENDING_ROOT", "/pending")) / (
        uuid.uuid4().hex + ext
    )
    with path.open("wb") as out:
        for chunk in f.chunks():
            out.write(chunk)
    m.status = "processing"
    m.save()
    if getattr(settings, "INLINE_JOBS", False):
        with media_lock:
            dispatch(process, str(m.pk), str(path), homepage)
        m.refresh_from_db()
    else:
        transaction.on_commit(lambda: dispatch(process, str(m.pk), str(path), homepage))


@shared_task
def process(pk, filename, homepage=False):
    path = Path(filename)
    output = None
    created = []
    inline = getattr(settings, "INLINE_JOBS", False)
    try:
        m = Media.objects.get(pk=pk)
        if m.status != "processing":
            return
        scan(path)
        old = [m.file.name, m.small.name]
        if path.suffix in [".mp4", ".webm"]:
            opts = [
                "-v",
                "error",
                "-protocol_whitelist",
                "file",
                "-f",
                "mov" if path.suffix == ".mp4" else "matroska",
            ]
            info = json.loads(
                subprocess.check_output(
                    [
                        "ffprobe",
                        *opts,
                        "-show_streams",
                        "-show_format",
                        "-of",
                        "json",
                        filename,
                    ],
                    timeout=20,
                )
            )
            stream = next(t for t in info["streams"] if t["codec_type"] == "video")
            duration = float(info["format"]["duration"])
            if not 0 < duration <= 180 or stream["width"] * stream["height"] > (
                2073600 if inline else 8294400
            ):
                raise ValueError
            if homepage and (
                duration > 20 or stream["width"] < 2 or stream["height"] < 2
            ):
                raise ValueError
            compatible = (
                stream["codec_name"] == "h264" and stream["pix_fmt"] == "yuv420p"
            )
            audio = next((t for t in info["streams"] if t["codec_type"] == "audio"), {})
            name = uuid.uuid4().hex + ".mp4"
            output = path.with_name(name)
            encoding = [
                "-map",
                "0:a:0?",
                "-c:v",
                "copy" if compatible else "libx264",
                "-c:a",
                "copy" if audio.get("codec_name") == "aac" else "aac",
            ]
            if homepage:
                encoding = [
                    "-an",
                    "-sn",
                    "-dn",
                    "-t",
                    "20",
                    "-vf",
                    "fps=24,scale=w='min(1280,iw)':h='min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1",
                    "-c:v",
                    "libx264",
                    "-pix_fmt",
                    "yuv420p",
                    "-preset",
                    "veryfast",
                    "-crf",
                    "24",
                    "-maxrate",
                    "1800k",
                    "-bufsize",
                    "3600k",
                ]
            subprocess.run(
                [
                    "ffmpeg",
                    *opts,
                    "-threads",
                    "2",
                    "-i",
                    filename,
                    "-map_metadata",
                    "-1",
                    "-map",
                    "0:v:0",
                    *encoding,
                    "-threads",
                    "2",
                    "-movflags",
                    "+faststart",
                    str(output),
                ],
                timeout=55 if inline else 600,
                check=True,
            )
            if (inline or homepage) and output.stat().st_size > 25000000:
                raise ValueError
            m.small = ""
            if homepage:
                frame = subprocess.check_output(
                    [
                        "ffmpeg",
                        "-v",
                        "error",
                        "-threads",
                        "1",
                        "-i",
                        str(output),
                        "-frames:v",
                        "1",
                        "-f",
                        "image2pipe",
                        "-vcodec",
                        "png",
                        "-threads",
                        "1",
                        "pipe:1",
                    ],
                    timeout=10,
                )
                poster = BytesIO()
                with Image.open(BytesIO(frame)) as image:
                    image.save(poster, format="WEBP", quality=84)
                m.small = default_storage.save(
                    "loops/" + uuid.uuid4().hex + ".webp",
                    ContentFile(poster.getvalue()),
                )
                created.append(m.small.name)
            with output.open("rb") as stream:
                m.file = default_storage.save(
                    "loops/" + name if homepage else name, File(stream)
                )
                created.append(m.file.name)
        else:

            def save_image(name, content):
                key = default_storage.save(name, content)
                created.append(key)
                return key

            store_upload(m, path, save_image)
        m.status = "ready"
        m.save(update_fields=["file", "small", "originals", "status"])
        for name in old:
            if name:
                transaction.on_commit(
                    lambda key=name: default_storage.delete(key), robust=True
                )
    except Exception:
        for key in created:
            try:
                default_storage.delete(key)
            except OSError:
                pass
        if inline:
            raise MediaFailure() from None
        Media.objects.filter(pk=pk).update(status="failed")
    finally:
        path.unlink(missing_ok=True)
        if output:
            output.unlink(missing_ok=True)


def validate_usage(m, video, homepage):
    if homepage and m.videos.exclude(kind="homepage").exists():
        raise ValidationError("Upload a separate homepage loop to preserve reel audio.")
    if video and (not m.description or m.entries.exists() or m.additional.exists()):
        raise ValidationError(
            "Add a video description and use a separate file for covers."
        )
    if not video and m.videos.exists():
        raise ValidationError("This file is used as a video.")
