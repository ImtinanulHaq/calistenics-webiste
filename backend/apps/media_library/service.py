import json
import os
import socket
import struct
import subprocess
import uuid
from pathlib import Path

from celery import shared_task
from django.conf import settings
from django.db import transaction
from PIL import Image, ImageOps
from rest_framework.exceptions import ValidationError

from apps.core.models import Media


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
                if (
                    im.format
                    == {
                        ".jpg": "JPEG",
                        ".jpeg": "JPEG",
                        ".png": "PNG",
                        ".webp": "WEBP",
                    }.get(extension)
                    and im.width * im.height <= 24000000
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
            image.save(Path(settings.MEDIA_ROOT) / name, quality=85)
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
    if video and (
        m.category != "gallery"
        or not m.description
        or m.entries.exclude(kind="gallery").exists()
        or m.additional.exclude(kind="gallery").exists()
    ):
        raise ValidationError("Video needs a description and gallery category.")
    check(f, ext)
    path = Path("/pending") / (uuid.uuid4().hex + ext)
    with path.open("wb") as out:
        for chunk in f.chunks():
            out.write(chunk)
    m.status = "processing"
    m.save()
    transaction.on_commit(lambda: process.delay(str(m.pk), str(path)))


@shared_task
def process(pk, filename):
    path = Path(filename)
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
                    ["ffprobe", *opts, "-show_streams", "-of", "json", filename],
                    timeout=20,
                )
            )
            if not any(
                t["codec_type"] == "video" and t["width"] * t["height"] <= 8294400
                for t in info["streams"]
            ):
                raise ValueError
            name = uuid.uuid4().hex + ".mp4"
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
                    "libx264",
                    "-threads",
                    "2",
                    "-c:a",
                    "aac",
                    "-movflags",
                    "+faststart",
                    str(Path(settings.MEDIA_ROOT) / name),
                ],
                timeout=600,
                check=True,
            )
            m.file = name
            m.small = ""
        else:
            store_image(m, path)
        m.status = "ready"
        m.save(update_fields=["file", "small", "status"])
        for name in old:
            if name:
                (Path(settings.MEDIA_ROOT) / name).unlink(missing_ok=True)
    except Exception:
        Media.objects.filter(pk=pk).update(status="failed")
    finally:
        path.unlink(missing_ok=True)
