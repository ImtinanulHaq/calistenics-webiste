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
                if im.format == {
                    ".jpg": "JPEG",
                    ".jpeg": "JPEG",
                    ".png": "PNG",
                    ".webp": "WEBP",
                }.get(extension) and im.width * im.height <= (
                    8000000 if getattr(settings, "INLINE_JOBS", False) else 24000000
                ):
                    im.verify()
                    return
        except (OSError, ValueError, SyntaxError, Image.DecompressionBombError) as exc:
            raise ValidationError("Invalid image.") from exc
    raise ValidationError("Invalid file or unsupported format.")


def store_image(m, path):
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
            name = default_storage.save(name, ContentFile(buf.getvalue()))
            setattr(m, field, name)


def upload(m, f):
    ext = Path(f.name).suffix.lower()
    video = ext in [".mp4", ".webm"]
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
    if video and (not m.description or m.entries.exists() or m.additional.exists()):
        raise ValidationError(
            "Add a video description and use a separate file for covers."
        )
    if not video and m.videos.exists():
        raise ValidationError("This file is used as a video.")
    check(f, ext)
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
            dispatch(process, str(m.pk), str(path))
        m.refresh_from_db()
    else:
        transaction.on_commit(lambda: dispatch(process, str(m.pk), str(path)))


@shared_task
def process(pk, filename):
    path = Path(filename)
    output = None
    inline = getattr(settings, "INLINE_JOBS", False)
    try:
        scan(path)
        m = Media.objects.get(pk=pk)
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
            compatible = (
                stream["codec_name"] == "h264" and stream["pix_fmt"] == "yuv420p"
            )
            audio = next((t for t in info["streams"] if t["codec_type"] == "audio"), {})
            name = uuid.uuid4().hex + ".mp4"
            output = path.with_name(name)
            subprocess.run(
                [
                    "ffmpeg",
                    *opts,
                    "-i",
                    filename,
                    "-map_metadata",
                    "-1",
                    "-map",
                    "0:v:0",
                    "-map",
                    "0:a:0?",
                    "-c:v",
                    "copy" if compatible else "libx264",
                    "-threads",
                    "2",
                    "-c:a",
                    "copy" if audio.get("codec_name") == "aac" else "aac",
                    "-movflags",
                    "+faststart",
                    str(output),
                ],
                timeout=55 if inline else 600,
                check=True,
            )
            if inline and output.stat().st_size > 25000000:
                raise ValueError
            with output.open("rb") as stream:
                m.file = default_storage.save(name, File(stream))
            m.small = ""
        else:
            store_image(m, path)
        m.status = "ready"
        m.save(update_fields=["file", "small", "status"])
        for name in old:
            if name:
                transaction.on_commit(
                    lambda key=name: default_storage.delete(key), robust=True
                )
    except Exception:
        if inline:
            raise MediaFailure() from None
        Media.objects.filter(pk=pk).update(status="failed")
    finally:
        path.unlink(missing_ok=True)
        if output:
            output.unlink(missing_ok=True)
