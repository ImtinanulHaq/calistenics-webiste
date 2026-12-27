import os
import re
from urllib.parse import parse_qs, urlsplit

import requests
from django.core.validators import validate_email
from drf_spectacular.utils import extend_schema
from rest_framework.decorators import api_view
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.accounts.security import limit
from apps.reels.validation import shortcode


def external(url):
    if not isinstance(url, str) or len(url) > 500 or not url.startswith("https://"):
        raise ValidationError("Use a public YouTube or Instagram Reel HTTPS link.")
    try:
        u = urlsplit(url)
    except ValueError:
        raise ValidationError("Invalid video address.") from None
    if u.netloc in ("instagram.com", "www.instagram.com"):
        code = shortcode(url)
        return "instagram", code, f"https://www.instagram.com/reel/{code}/"
    key = ""
    if u.netloc == "youtu.be":
        key = u.path.strip("/")
    if u.netloc in (
        "youtube.com",
        "m.youtube.com",
        "www.youtube.com",
        "www.youtube-nocookie.com",
    ):
        if u.path == "/watch":
            key = parse_qs(u.query).get("v", [""])[0]
        elif u.path.startswith(("/embed/", "/shorts/", "/live/")):
            key = u.path.rstrip("/").split("/")[-1]
    if not re.fullmatch("[A-Za-z0-9_-]{11}", key):
        raise ValidationError("Use a YouTube video or Instagram Reel URL.")
    return "youtube", key, "https://www.youtube.com/watch?v=" + key


@extend_schema(request=dict, responses=dict)
@api_view(["POST"])
def metadata(request):
    if not request.user.staff:
        raise PermissionDenied()
    limit("metadata" + str(request.user.pk), 60, 3600)
    provider, code, url = external(request.data.get("url"))
    headers = {}
    endpoint = "https://www.youtube.com/oembed"
    if provider == "instagram":
        from apps.reels.instagram import account_clip

        if result := account_clip(code):
            return Response(result)
        endpoint = "https://graph.facebook.com/v27.0/instagram_oembed"
        if token := os.getenv("META_OEMBED_TOKEN"):
            headers["Authorization"] = "Bearer " + token
    try:
        r = requests.get(
            endpoint,
            params={"url": url, "format": "json"},
            headers=headers,
            timeout=(2, 4),
            allow_redirects=False,
        )
        r.raise_for_status()
        info = r.json()
        if not isinstance(info, dict):
            raise ValueError
    except (requests.RequestException, ValueError):
        return Response(
            {
                "error": "Provider unavailable. Enter a title and choose a cover manually."
            },
            400,
        )
    return Response(
        {
            "title": str(info.get("title") or "")[:150],
            "author": str(info.get("author_name") or "")[:150],
            "thumbnail": f"https://i.ytimg.com/vi/{code}/hqdefault.jpg"
            if provider == "youtube"
            else "",
        }
    )


def validate_entry(kind, data, get, instance, *, partial_profile=False):
    if kind == "navigation" and get("link").rstrip("/") in (
        "/login",
        "/signup",
        "/account",
        "/join",
        "/gallery",
        "/admin",
    ):
        raise ValidationError("This page is not part of public navigation.")
    for name, domain in [
        ("instagram", "instagram.com"),
        ("facebook", "facebook.com"),
        ("whatsapp", None),
        ("contact", None),
    ]:
        value = (
            get("body")
            if kind == "settings" and get("slug") == name
            else get(name)
            if name != "contact"
            else None
        )
        if not value:
            continue
        if domain and not re.fullmatch(
            r"https://(?:www\.)?" + re.escape(domain) + r"/[^\s\\]+", value
        ):
            raise ValidationError(f"Use an HTTPS profile link on {domain}.")
        if name == "contact":
            validate_email(value)
        if name == "whatsapp" and not re.fullmatch(r"\+?[1-9]\d{6,14}", value):
            raise ValidationError("Enter WhatsApp with country code, digits only.")
    if kind in ("athletes", "community"):
        # Imports can contain sparse profiles. An existing sparse profile must
        # also remain editable, including when attaching its first photo.
        level = get("category")
        if level and level not in (
            "Beginner",
            "Intermediate",
            "Advanced",
            "Experienced",
            "Professional-level",
        ):
            raise ValidationError("Choose a training level.")
        if kind == "athletes" and get("image") and get("image").hidden:
            raise ValidationError("Choose a visible picture.")
        if not partial_profile:
            if kind == "athletes" and not level and (not instance or instance.category):
                raise ValidationError("Choose a training level.")
            if kind == "athletes" and any(
                not get(k) and (not instance or getattr(instance, k))
                for k in ("body", "details")
            ):
                raise ValidationError("Include an introduction and an about section.")
    if (
        kind == "locations"
        and get("link")
        and not re.fullmatch(
            r"https://(?:(?:www\.)?google\.com/maps(?:/|\?).+|maps\.google\.com/.*|maps\.app\.goo\.gl/[^/]+|goo\.gl/maps/[^/]+)",
            get("link"),
        )
    ):
        raise ValidationError("Use a Google Maps location or share link.")
    video = get("video")
    if video and (
        kind not in ("reels", "homepage")
        or (kind == "homepage" and not video.small)
        or video.status != "ready"
        or video.hidden
        or not video.file.name.endswith(".mp4")
    ):
        raise ValidationError("Choose a ready video.")
    if kind == "reels":
        link = data.pop("reel", get("link")) or ""
        if (
            not link
            and instance
            and instance.shortcode
            and "link" not in data
            and not video
        ):
            link = f"https://www.instagram.com/reel/{instance.shortcode}/"
        if bool(link) == bool(video):
            raise ValidationError("Choose either a video upload or a video URL.")
        if link:
            provider, code, url = external(link)
            data.update(category=provider, link=url, shortcode=code)
        else:
            data.update(category="upload", link="", shortcode="")
