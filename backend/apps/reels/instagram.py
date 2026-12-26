"""Only import covers from the account authorised by the site operator."""

import os
from io import BytesIO
from urllib.parse import urlsplit

import requests
from django.db import IntegrityError, transaction
from rest_framework.exceptions import ValidationError

from apps.core.models import Media
from apps.media_library.service import check, store_image


def cover(code, url, alt):
    slot = "ig-" + code
    existing = Media.objects.filter(slot=slot).first()
    if existing:
        return existing
    source = urlsplit(url)
    if (
        source.scheme != "https"
        or not source.hostname
        or not source.hostname.endswith((".cdninstagram.com", ".fbcdn.net"))
        or source.port not in (None, 443)
    ):
        return None
    buf = BytesIO()
    with requests.get(url, stream=True, timeout=(2, 4), allow_redirects=False) as r:
        if r.status_code != 200:
            return None
        ext = {"image/jpeg": ".jpg", "image/webp": ".webp", "image/png": ".png"}.get(
            r.headers.get("Content-Type", "").split(";")[0]
        )
        if not ext:
            return None
        for chunk in r.iter_content(65536):
            if buf.tell() + len(chunk) > 6_000_000:
                return None
            buf.write(chunk)
    check(buf, ext)
    try:
        with transaction.atomic():
            item = Media.objects.create(
                slot=slot,
                alt=alt or "Instagram Reel",
                category="Instagram",
                status="ready",
            )
            store_image(item, buf)
            item.save()
            return item
    except IntegrityError:
        return Media.objects.get(slot=slot)


def account_clip(code):
    token = os.getenv("INSTAGRAM_ACCESS_TOKEN")
    if not token:
        return None
    try:
        r = requests.get(
            "https://graph.instagram.com/v27.0/me/media",
            headers={"Authorization": "Bearer " + token},
            params={"fields": "caption,permalink,thumbnail_url,username", "limit": 100},
            timeout=(2, 4),
            allow_redirects=False,
        )
        r.raise_for_status()
        for item in r.json().get("data", []):
            if urlsplit(item.get("permalink", "")).path.strip("/") not in (
                "reel/" + code,
                "p/" + code,
            ):
                continue
            caption = item.get("caption", "").strip()
            title = caption.split("\n")[0][:150]
            asset = None
            try:
                asset = cover(code, item.get("thumbnail_url", ""), title)
            except (requests.RequestException, ValidationError, OSError, ValueError):
                pass
            return {
                "title": title,
                "author": caption[:6000] or item.get("username", ""),
                "thumbnail": asset.file.url if asset and not asset.hidden else "",
                "image": str(asset.pk) if asset and not asset.hidden else "",
            }
    except (requests.RequestException, ValueError, AttributeError):
        return None
    return None
