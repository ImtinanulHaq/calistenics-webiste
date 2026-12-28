"""A password is always required before a remembered device can replace OTP."""

import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import logout
from django.utils.timezone import now

from apps.accounts.security import digest

from .models import TrustedDevice

AGE = 90 * 86400
PATH = "/api/v1/hub/auth/"


def cookie(user):
    return "crew_device_" + digest(str(user.pk))[:16]


def valid(user):
    return TrustedDevice.objects.filter(
        owner=user, version=user.version, expires__gt=now()
    )


def recognized(request, user):
    token = request.COOKIES.get(cookie(user), "")
    if len(token) != 43:
        return None
    device = valid(user).filter(digest=digest("device:" + token)).first()
    if device and not valid(user).filter(pk=device.pk).update(last_used=now()):
        return None
    return device


def remember(request, response):
    user = request.user
    token = secrets.token_urlsafe(32)
    agent = request.headers.get("User-Agent", "")
    browser = next(
        (
            name
            for name in ("Edge", "Edg", "Firefox", "Chrome", "Safari")
            if name in agent
        ),
        "Browser",
    )
    os = next(
        (
            name
            for name in ("Android", "iPhone", "iPad", "Windows", "Mac", "Linux")
            if name in agent
        ),
        "device",
    )
    TrustedDevice.objects.filter(owner=user).exclude(
        pk__in=valid(user).values("pk")
    ).delete()
    device = TrustedDevice.objects.create(
        owner=user,
        version=user.version,
        digest=digest("device:" + token),
        label=f"{browser} · {os}",
        expires=now() + timedelta(seconds=AGE),
    )
    request.session["trusted_device"] = str(device.pk)
    response.set_cookie(
        cookie(user),
        token,
        max_age=AGE,
        secure=settings.SESSION_COOKIE_SECURE,
        httponly=True,
        samesite="Strict",
        path=PATH,
    )


def active(request):
    device = request.session.get("trusted_device")
    if device and not valid(request.user).filter(pk=device).exists():
        logout(request)
        return False
    return True
