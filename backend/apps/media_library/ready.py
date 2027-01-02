"""Bounded, pre-encoded uploads for the single Render web worker."""

import json
import logging
import subprocess
import uuid
from contextlib import contextmanager
from fractions import Fraction
from pathlib import Path
from tempfile import TemporaryDirectory

from django.conf import settings
from django.core.files.base import ContentFile, File
from django.core.files.storage import default_storage
from rest_framework.exceptions import ValidationError

from .service import MediaFailure, scan, store_upload, validate_upload


def checked_video(source, target, homepage):
    # Whitelist the container and local files. Only selected streams survive remux.
    opts = ["-v", "error", "-protocol_whitelist", "file", "-f", "mov"]
    try:
        info = json.loads(
            subprocess.check_output(
                [
                    "ffprobe",
                    *opts,
                    "-show_entries",
                    "stream=codec_type,codec_name,pix_fmt,width,height,avg_frame_rate,duration:format=duration",
                    "-of",
                    "json",
                    str(source),
                ],
                timeout=6,
                stderr=subprocess.DEVNULL,
            )
        )
        streams = info["streams"]
        videos = [s for s in streams if s["codec_type"] == "video"]
        audio = [s for s in streams if s["codec_type"] == "audio"]
        if len(videos) != 1 or len(audio) > 1 or len(streams) != 1 + len(audio):
            raise ValueError
        video = videos[0]
        width, height = video["width"], video["height"]
        seconds = 20 if homepage else 180
        if not all(
            0 < float(s["duration"]) <= seconds for s in [info["format"], *streams]
        ):
            raise ValidationError(f"Choose a clip up to {seconds} seconds.")
        if (
            video["codec_name"] != "h264"
            or video["pix_fmt"] != "yuv420p"
            or not 2 <= min(width, height) <= 720
            or max(width, height) > 1280
            or width % 2
            or height % 2
            or not 0 < Fraction(video["avg_frame_rate"]) <= 30
            or any(a["codec_name"] != "aac" for a in audio)
        ):
            raise ValueError

        # Decode to a null sink with strict error reporting, and stream-copy a
        # sanitized MP4 in the same pass. No server-side H.264 encoder.
        output = ["-map", "0:v:0"]
        if not homepage:
            output += ["-map", "0:a:0?"]
        subprocess.run(
            [
                "ffmpeg",
                "-nostdin",
                *opts,
                "-xerror",
                "-err_detect",
                "explode",
                "-threads",
                "1",
                "-filter_threads",
                "1",
                "-i",
                str(source),
                *output,
                "-map_metadata",
                "-1",
                "-map_chapters",
                "-1",
                "-c",
                "copy",
                "-movflags",
                "+faststart",
                str(target),
                "-map",
                "0:v:0",
                "-map",
                "0:a:0?",
                "-threads",
                "1",
                "-f",
                "null",
                "-",
            ],
            check=True,
            timeout=42,
            stderr=subprocess.DEVNULL,
        )
        if not 0 < target.stat().st_size <= 25_000_000:
            raise ValidationError("Prepare a smaller MP4 under 25 MB.")
        if homepage:
            frame = subprocess.check_output(
                [
                    "ffmpeg",
                    "-nostdin",
                    "-v",
                    "error",
                    "-xerror",
                    "-threads",
                    "1",
                    "-i",
                    str(target),
                    "-frames:v",
                    "1",
                    "-threads",
                    "1",
                    "-c:v",
                    "libwebp",
                    "-quality",
                    "84",
                    "-f",
                    "image2pipe",
                    "pipe:1",
                ],
                timeout=8,
                stderr=subprocess.DEVNULL,
            )
            if frame[8:12] != b"WEBP":
                raise ValueError
            return frame
    except subprocess.TimeoutExpired as exc:
        raise ValidationError(
            "Video checking took too long. Prepare a shorter or lower-resolution MP4 locally."
        ) from exc
    except (
        ValueError,
        KeyError,
        TypeError,
        ZeroDivisionError,
        subprocess.CalledProcessError,
    ) as exc:
        raise ValidationError(
            "Invalid or damaged video. Prepare an H.264 MP4 (720p, up to 30 fps, yuv420p, optional AAC audio) locally."
        ) from exc


@contextmanager
def staged(asset, file, homepage):
    ext, homepage = validate_upload(asset, file, homepage)
    created = []

    def store(name, content):
        # Render uses unique keys and overwrite=True. Record before PUT so a
        # lost acknowledgement also triggers cleanup.
        created.append(name)
        try:
            key = default_storage.save(name, content)
        except Exception as exc:
            # The S3 SDK is only installed on Render.
            response = getattr(exc, "response", None)
            if not isinstance(response, dict):
                raise
            code = response.get("Error", {}).get("Code")
            status = response.get("ResponseMetadata", {}).get("HTTPStatusCode")
            if (
                name.startswith("originals/")
                and name.endswith((".jpg", ".jpeg", ".png"))
                and (
                    status in (400, 415)
                    or code in ("InvalidMimeType", "UnsupportedMediaType")
                )
            ):
                raise ValidationError(
                    "Storage rejected the original. Check the private bucket’s JPEG and PNG permissions "
                    "or choose a WebP copy and keep the original on your device."
                ) from exc
            raise
        if key != name:
            created.append(key)
        return key

    prepared = False
    try:
        with TemporaryDirectory(
            dir=getattr(settings, "PENDING_ROOT", "/pending")
        ) as folder:
            source = Path(folder) / ("source" + ext)
            with source.open("wb") as out:
                for chunk in file.chunks():
                    out.write(chunk)
            scan(source)
            if ext in (".mp4", ".webm"):
                if ext != ".mp4":
                    raise ValidationError(
                        "Prepare this video as H.264 MP4 locally before uploading."
                    )
                output = Path(folder) / "ready.mp4"
                poster = checked_video(source, output, homepage)
                prefix = "loops/" if homepage else ""
                asset.small = (
                    store(f"loops/{uuid.uuid4().hex}.webp", ContentFile(poster))
                    if poster
                    else ""
                )
                with output.open("rb") as stream:
                    asset.file = store(f"{prefix}{uuid.uuid4().hex}.mp4", File(stream))
            else:
                store_upload(asset, source, store)
        prepared = True
        yield
    except Exception as exc:
        for key in created:
            try:
                default_storage.delete(key)
            except Exception:
                logging.exception("Staged upload cleanup failed for %s", key)
        if prepared or isinstance(exc, (ValidationError, MediaFailure)):
            raise
        raise MediaFailure() from exc
