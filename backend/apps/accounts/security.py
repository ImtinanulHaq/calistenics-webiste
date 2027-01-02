import base64
import hashlib
import hmac
import json
import logging
import os
import time

import requests
from cryptography.fernet import Fernet
from django.conf import settings
from django.contrib.auth import logout
from django.contrib.auth.password_validation import CommonPasswordValidator
from django.core.cache import cache, caches
from django.core.cache.backends.redis import RedisCache
from django.core.exceptions import ValidationError as Invalid
from django.db import IntegrityError
from rest_framework.exceptions import APIException, Throttled, ValidationError
from rest_framework.response import Response
from rest_framework.throttling import BaseThrottle

from .models import Audit


def ip(request):
    if getattr(settings, "RENDER_PUBLIC", False):
        from config.edge import client_ip

        return client_ip(request)
    return request.META.get(
        "HTTP_X_REAL_IP", request.META.get("REMOTE_ADDR", "127.0.0.1")
    )


def audit(r, event):
    actor = getattr(r.user, "pk", None)
    Audit.objects.create(actor=actor, action=event)
    logging.warning(json.dumps({"actor": str(actor), "event": event}))


def error(exc, context):
    from rest_framework.views import exception_handler

    if isinstance(exc, Invalid):
        return Response({"error": "Check the submitted fields."}, 400)
    if isinstance(exc, IntegrityError):
        return Response({"error": "Record conflicts with an existing entry."}, 409)
    r = exception_handler(exc, context)
    if r is None:
        logging.error("API failure %s", type(exc).__name__)
        return Response({"error": "Service temporarily unavailable."}, 503)
    if r.status_code == 403:
        audit(context["request"], "permission denied")
    data = r.data
    if isinstance(exc, ValidationError) and isinstance(data, dict):
        fields = {}
        for key, errors in data.items():
            if isinstance(errors, list) and errors:
                fields[key] = str(errors[0])
        if fields:
            messages = [
                (
                    key.replace("_", " ").capitalize() + " — "
                    if key != "non_field_errors"
                    else ""
                )
                + message
                for key, message in fields.items()
            ]
            r.data = {"error": " ".join(messages), "fields": fields}
            return r
    while isinstance(data, (list, dict)) and data:
        data = next(iter(data.values())) if isinstance(data, dict) else data[0]
    r.data = {"error": str(data)}
    return r


class Timeout:
    def __init__(self, get_response):
        self.next = get_response

    def __call__(self, r):
        if r.user.is_authenticated and r.user.staff:
            from .devices import valid

            device = r.session.get("admin_device")
            if time.time() - r.session.get("start", 0) >= 28800 or (
                device and not valid(r.user).filter(pk=device).exists()
            ):
                logout(r)
            elif time.time() - r.session.get("touch", 0) > 30:
                r.session["touch"] = time.time()
                r.session.set_expiry(1800)
        elif r.user.is_authenticated and r.session.get("email_verified"):
            elapsed = time.time() - r.session.get("start", 0)
            if elapsed >= 180 * 86400:
                logout(r)
            elif time.time() - r.session.get("touch", 0) > 86400:
                r.session["touch"] = time.time()
                r.session.set_expiry(
                    min(30 * 86400, max(1, int(180 * 86400 - elapsed)))
                )
        response = self.next(r)
        response["Cache-Control"] = "private, no-store"
        return response


def digest(value):
    return hmac.new(settings.OTP_PEPPER.encode(), value.encode(), "sha256").hexdigest()


def cipher():
    return Fernet(
        base64.urlsafe_b64encode(hashlib.sha256(settings.SECRET_KEY.encode()).digest())
    )


def counter(key, seconds):
    # A separate autocommit connection keeps limits even after validation rollback.
    from django.db import connections

    with connections["limits"].cursor() as cur:
        cur.execute(
            """INSERT INTO request_limits AS t (id,hits,expires)
            VALUES (%s,1,now()+%s * interval '1 second')
            ON CONFLICT (id) DO UPDATE SET
            hits=CASE WHEN t.expires<=now() THEN 1 ELSE t.hits+1 END,
            expires=CASE WHEN t.expires<=now() THEN excluded.expires ELSE t.expires END
            RETURNING hits""",
            [key, seconds],
        )
        return cur.fetchone()[0]


def limit(key, n, seconds):
    key = digest(key)
    try:
        if getattr(settings, "RENDER_PUBLIC", False):
            if counter(key, seconds) > n:
                raise Throttled(seconds)
            return
        backend = caches["default"]
        if isinstance(backend, RedisCache):
            # Match Django's integer encoding and namespace. MULTI/EXEC prevents
            # expiry between operations. NX preserves the original window.
            name = backend.make_and_validate_key(key)
            client = backend._cache.get_client(name, write=True)
            with client.pipeline(transaction=True) as pipe:
                pipe.incr(name)
                pipe.expire(name, seconds, nx=True)
                hits, _ = pipe.execute()
            if hits > n:
                raise Throttled(seconds)
            return
        if not cache.add(key, 1, seconds) and cache.incr(key) > n:
            raise Throttled(seconds)
    except Throttled:
        raise
    except Exception:
        raise Unavailable() from None


class Unavailable(APIException):
    status_code = 503
    default_detail = "Service temporarily unavailable. Try again later."


class Limit(BaseThrottle):
    def allow_request(self, r, view):
        if not r.user.is_authenticated:
            limit("anon" + ip(r), int(os.getenv("ANON_LIMIT", "100")), 60)
        return True


def password(value, staff=False):
    minimum = 15 if staff else 12
    if not isinstance(value, str) or not minimum <= len(value) <= 128:
        raise ValidationError(f"Use {minimum} to 128 characters.")
    try:
        CommonPasswordValidator().validate(value)
    except Invalid:
        raise ValidationError("Choose a less common password.") from None
    if settings.BREACH_CHECK:
        key = hashlib.sha1(value.encode(), usedforsecurity=False).hexdigest().upper()
        try:
            res = requests.get(
                "https://api.pwnedpasswords.com/range/" + key[:5],
                headers={"Add-Padding": "true"},
                timeout=6,
            )
            res.raise_for_status()
            rows = dict(row.split(":") for row in res.text.splitlines())
            if not rows:
                raise Unavailable()
        except Exception:
            raise Unavailable() from None
        if int(rows.get(key[5:], 0)):
            raise ValidationError("This password appeared in a breach. Choose another.")
    return value


def locked(request, *args, **kwargs):
    from django.http import JsonResponse

    return JsonResponse(
        {"error": "Too many attempts. Try again in 15 minutes."},
        status=429,
        headers={"Retry-After": "900"},
    )


def denied(request, reason=""):
    from django.http import JsonResponse

    return JsonResponse(
        {"error": "Security check failed. Reload and retry."}, status=403
    )


def browser_label(request):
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
    return f"{browser} · {os}"
