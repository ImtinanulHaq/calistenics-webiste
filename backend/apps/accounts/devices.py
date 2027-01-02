"""Admin-only second factor replacement, never a standalone login credential."""

import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import logout
from django.utils.timezone import now
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied

from .models import AdminDevice
from .security import audit, browser_label, digest

PATH = "/api/v1/auth/"


def cookie(user):
    return "crew_admin_" + digest(str(user.pk))[:16]


def binding(user):
    return digest(f"admin:{user.role}:{user.get_session_auth_hash()}")


def valid(user):
    return AdminDevice.objects.filter(
        owner=user, binding=binding(user), expires__gt=now()
    )


def token_hash(token):
    return digest("admin-device:" + token)


def rotate(request, user, enroll=False):
    if not user.staff or not user.active or getattr(request, "hub_scope", False):
        return None
    token = secrets.token_urlsafe(32)
    if enroll:
        AdminDevice.objects.filter(owner=user).exclude(
            pk__in=valid(user).values("pk")
        ).delete()
        device = AdminDevice.objects.create(
            owner=user,
            binding=binding(user),
            digest=token_hash(token),
            label=browser_label(request),
            expires=now() + timedelta(days=settings.ADMIN_TRUST_DAYS),
        )
    else:
        old = request.COOKIES.get(cookie(user), "")
        if len(old) != 43:
            return None
        matches = valid(user).filter(digest=token_hash(old))
        device = matches.first()
        # Consume the old digest exactly once, including competing requests.
        if not device or not matches.filter(pk=device.pk).update(
            digest=token_hash(token), last_used=now()
        ):
            return None
    request.admin_cookie = (
        cookie(user),
        token,
        int((device.expires - now()).total_seconds()),
    )
    return str(device.pk)


def manage(request, action):
    user = request.user
    if (
        not user.is_authenticated
        or not user.staff
        or not user.active
        or getattr(request, "hub_scope", False)
    ):
        raise PermissionDenied()
    records = valid(user)
    current = request.session.get("admin_device")
    if action == "devices":
        return {
            "devices": [
                {
                    "id": d.pk,
                    "label": d.label,
                    "last_used": d.last_used,
                    "expires": d.expires,
                    "current": str(d.pk) == current,
                }
                for d in records.order_by("-last_used")
            ]
        }
    if action == "forget":
        pk = serializers.UUIDField().run_validation(request.data.get("id"))
        records = records.filter(pk=pk)
    ending = bool(current and records.filter(pk=current).exists())
    records.delete()
    audit(request, "admin " + action)
    if ending or action == "forget-all":
        request.admin_cookie = (cookie(user), "", 0)
    if ending:
        logout(request)
        return {"next": "login"}
    return {"ok": True}
