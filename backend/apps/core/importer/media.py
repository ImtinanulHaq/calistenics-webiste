"""Pin the TLS socket to a checked public address. Never follow redirects."""

import base64
import hashlib
import ipaddress
import socket
import time
from io import BytesIO
from urllib.parse import urlsplit
from uuid import UUID

import urllib3
from django.core.cache import cache
from django.core.files.storage import default_storage
from PIL import Image, ImageOps
from rest_framework import serializers as s

from apps.media_library.service import check, store_image

from ..models import Media
from .schema import url


def key(user, src):
    return (
        "import-photo:" + str(user.pk) + ":" + hashlib.sha256(src.encode()).hexdigest()
    )


def fetch(src):
    url(src)
    parts = urlsplit(src)
    if len(src) > 1000 or parts.port not in (None, 443) or parts.fragment:
        raise ValueError
    host = parts.hostname.encode("idna").decode("ascii")
    addresses = [
        ipaddress.ip_address(i[4][0])
        for i in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    ]
    if not addresses or any(
        not ip.is_global
        or ip.is_multicast
        or getattr(ip, "ipv4_mapped", None)
        or getattr(ip, "sixtofour", None)
        or getattr(ip, "teredo", None)
        or ip in ipaddress.ip_network("64:ff9b::/96")
        for ip in addresses
    ):
        raise ValueError
    with urllib3.HTTPSConnectionPool(
        str(addresses[0]),
        port=443,
        server_hostname=host,
        assert_hostname=host,
        cert_reqs="CERT_REQUIRED",
        timeout=urllib3.Timeout(connect=3, read=4),
        retries=False,
    ) as pool:
        with pool.urlopen(
            "GET",
            (parts.path or "/") + ("?" + parts.query if parts.query else ""),
            headers={"Host": host, "Accept-Encoding": "identity"},
            redirect=False,
            preload_content=False,
            decode_content=False,
        ) as r:
            ext = {
                "image/jpeg": ".jpg",
                "image/png": ".png",
                "image/webp": ".webp",
            }.get(r.headers.get("Content-Type", "").split(";")[0])
            if (
                r.status != 200
                or not ext
                or int(r.headers.get("Content-Length", "0")) > 6000000
            ):
                raise ValueError
            buf = BytesIO()
            deadline = time.monotonic() + 7
            while part := r.read1(65536, decode_content=False):
                if time.monotonic() > deadline or buf.tell() + len(part) > 6000000:
                    raise ValueError
                buf.write(part)
    check(buf, ext)
    with Image.open(buf) as im:
        if im.width * im.height > 8000000:
            raise ValueError
        photo = ImageOps.exif_transpose(im).convert("RGBA")
        photo.info.clear()
        photo.thumbnail((2000, 2000))
        output = BytesIO()
        photo.save(output, format="WEBP", quality=85)
        if output.tell() > 1500000:
            raise ValueError
        photo.thumbnail((150, 150))
        thumb = BytesIO()
        photo.save(thumb, format="WEBP")
        return output.getvalue(), "data:image/webp;base64," + base64.b64encode(
            thumb.getvalue()
        ).decode()


def stage(user, src):
    if not isinstance(src, str):
        raise s.ValidationError("Choose a public image URL.")
    try:
        name = key(user, src)
        if not cache.get(name):
            cache.set(name, fetch(src), 1800)
    except (
        ValueError,
        OSError,
        urllib3.exceptions.HTTPError,
        s.ValidationError,
        Image.DecompressionBombError,
        SyntaxError,
    ):
        raise s.ValidationError(
            "Photo unavailable. Use a direct public HTTPS JPG, PNG or WebP up to 6 MB and 8 megapixels, or upload it in Media library."
        ) from None


class Reference(s.PrimaryKeyRelatedField):
    def to_internal_value(self, value):
        return self.context["library"].resolve(value, self.field_name == "video")


class Library:
    def __init__(self, user, lock):
        self.user = user
        self.lock = lock
        self.assets = {}
        self.sources = {}
        self.saved = []
        self.versions = {}
        self.thumbs = {}
        self.size = 0

    def resolve(self, value, video=False):
        if not isinstance(value, str):
            raise s.ValidationError("Use a Media library ID or photo URL.")
        if value not in self.assets:
            if value.startswith("https://") and not video:
                cached = cache.get(key(self.user, value))
                if not cached:
                    raise s.ValidationError(
                        "Photo not ready. Check rights and try again, or select a photo from Media library."
                    )
                raw, thumb = cached
                self.size += len(raw)
                if self.size > 20000000 or len(self.sources) >= 30:
                    raise s.ValidationError(
                        "Split the upload into smaller photo batches (30 photos or 20 MB processed)."
                    )
                obj = Media(
                    file="preview.webp",
                    status="ready",
                    category="Import",
                    fit="contain",
                )
                self.sources[obj] = raw
                self.thumbs[value] = thumb
                self.versions[value] = hashlib.sha256(raw).hexdigest()
            else:
                qs = Media.objects.filter(hidden=False, status="ready")
                if self.lock:
                    qs = qs.select_for_update()
                try:
                    obj = qs.get(pk=UUID(value))
                except (ValueError, Media.DoesNotExist):
                    raise s.ValidationError(
                        "Choose a visible, ready file from Media library."
                    ) from None
                self.versions[value] = obj.updated.isoformat()
                self.thumbs[value] = obj.small.url if obj.small else obj.file.url
            self.assets[value] = obj
        obj = self.assets[value]
        if not obj.file.name.endswith(".mp4" if video else ".webp"):
            raise s.ValidationError("Choose the correct file type in Media library.")
        return obj

    def persist(self, data, title):
        for obj in [data.get("image"), *data.get("extras", [])]:
            if obj in self.sources and obj._state.adding:
                obj.alt = title
                obj.file = ""
                self.saved.append(obj)
                store_image(obj, BytesIO(self.sources[obj]))
                obj.save(force_insert=True)

    def cleanup(self):
        for obj in self.saved:
            for file in (obj.file, obj.small):
                if file:
                    default_storage.delete(file.name)
