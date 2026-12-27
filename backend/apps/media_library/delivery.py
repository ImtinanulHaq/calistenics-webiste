"""Serve published private-bucket objects without returning storage credentials."""

import re
from pathlib import Path

from django.conf import settings
from django.core.cache.backends.locmem import LocMemCache
from django.db.models import Exists, OuterRef, Q
from django.http import Http404, HttpResponse, StreamingHttpResponse
from django.shortcuts import get_object_or_404
from django.views.decorators.http import require_safe

from apps.core.models import Media, live

# Private process memory only. Never cache access decisions, S3 credentials,
# response headers or video streams. Payload budget <= 32 x 256 KiB.
images = LocMemCache("published-webp", {"OPTIONS": {"MAX_ENTRIES": 32}})


def image_response(body):
    return HttpResponse(
        body,
        content_type="image/webp",
        headers={"Content-Length": str(len(body)), "Accept-Ranges": "bytes"},
    )


def delivery_url(asset, field):
    name = getattr(asset, field).name
    return f"/published-media/{asset.pk}/{field}/{Path(name).name}" if name else None


class Chunks:
    def __init__(self, stream, remaining):
        self.stream = stream
        self.remaining = remaining

    def __iter__(self):
        while self.remaining:
            chunk = self.stream.read(min(65536, self.remaining))
            if not chunk:
                break
            self.remaining -= len(chunk)
            yield chunk

    def close(self):
        self.stream.close()


@require_safe
def published(request, pk, field, filename):
    cloud = getattr(settings, "RENDER_PUBLIC", False)
    if field not in ("file", "small"):
        raise Http404
    records = Media.objects.all()
    staff = request.user.is_authenticated and request.user.staff
    if not staff:
        references = live().filter(
            Q(image_id=OuterRef("pk"))
            | Q(video_id=OuterRef("pk"))
            | Q(extras=OuterRef("pk"))
        )
        records = records.filter(Exists(references), hidden=False, status="ready")
    asset = get_object_or_404(records, pk=pk)
    source = getattr(asset, field)
    if not source or Path(source.name).name != filename:
        raise Http404
    if not cloud and not source.name.startswith("loops/"):
        raise Http404
    byte_range = request.headers.get("Range")
    if byte_range and not re.fullmatch(
        r"bytes=(?:[0-9]{1,18}-[0-9]{0,18}|-[0-9]{1,18})", byte_range
    ):
        return HttpResponse(status=416)
    if cloud:
        from botocore.exceptions import BotoCoreError, ClientError

        # Only consult the byte cache after the current visibility, reference
        # and filename checks. Updated rows always get a new key.
        cacheable = (
            not staff
            and not byte_range
            and request.method == "GET"
            and filename.endswith(".webp")
        )
        if cacheable:
            key = f"{pk}:{field}:{filename}:{asset.updated.timestamp()}"
            cached = images.get(key)
            if cached is not None:
                return image_response(cached)
        try:
            obj = source.storage.bucket.Object(source.name)
            data = obj.get(**({"Range": byte_range} if byte_range else {}))
            if (
                cacheable
                and 0 < data["ContentLength"] <= 256 * 1024
                and "ContentRange" not in data
            ):
                stream = data["Body"]
                try:
                    body = stream.read()
                finally:
                    stream.close()
                if len(body) != data["ContentLength"]:
                    return HttpResponse(status=502)
                images.set(key, body, timeout=300)
                return image_response(body)
        except ClientError as exc:
            code = exc.response["ResponseMetadata"]["HTTPStatusCode"]
            return HttpResponse(status=code if code in (404, 416) else 502)
        except BotoCoreError:
            return HttpResponse(status=502)
        stream = data["Body"]
    else:
        try:
            size = source.size
            stream = source.open("rb")
        except FileNotFoundError as exc:
            raise Http404 from exc
        data = {"ContentLength": size}
        if byte_range:
            first, last = byte_range[6:].split("-")
            start = int(first) if first else max(0, size - int(last))
            end = min(size - 1, int(last)) if first and last else size - 1
            if start > end:
                stream.close()
                return HttpResponse(
                    status=416, headers={"Content-Range": f"bytes */{size}"}
                )
            stream.seek(start)
            data.update(
                ContentRange=f"bytes {start}-{end}/{size}",
                ContentLength=end - start + 1,
            )
    if request.method == "HEAD":
        stream.close()
        response = HttpResponse()
    else:
        response = StreamingHttpResponse(Chunks(stream, data["ContentLength"]))
    if "ContentRange" in data:
        response["Content-Range"] = data["ContentRange"]
        response.status_code = 206
    response["Content-Type"] = (
        "video/mp4" if filename.endswith(".mp4") else "image/webp"
    )
    response["Content-Length"] = data["ContentLength"]
    response["Accept-Ranges"] = "bytes"
    return response
