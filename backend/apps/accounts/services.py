import hmac
import os
import secrets
import time
from datetime import timedelta

import pyotp
from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.db import transaction
from django.utils.timezone import now
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, Throttled, ValidationError

from config.jobs import dispatch

from . import devices
from .models import Challenge, User
from .security import audit, cipher, digest, ip, limit, password
from .tasks import deliver


class Input(serializers.Serializer):
    remember = serializers.BooleanField(required=False)
    email = serializers.EmailField(max_length=254, required=False)
    password = serializers.CharField(
        trim_whitespace=False, max_length=128, required=False
    )
    new_password = serializers.CharField(
        trim_whitespace=False, max_length=128, required=False
    )
    code = serializers.CharField(max_length=64, required=False)
    name = serializers.CharField(max_length=100, required=False)
    age = serializers.IntegerField(min_value=13, max_value=120, required=False)
    guardian = serializers.CharField(max_length=255, required=False, allow_blank=True)
    website = serializers.CharField(max_length=0, required=False, allow_blank=True)


def start(r, purpose, email, payload):
    limit("send-ip" + ip(r), int(os.getenv("SEND_LIMIT", "15")), 3600)
    limit(
        (
            "hub-cooldown"
            if purpose == "hub"
            else "login-cooldown"
            if purpose in ("member", "staff")
            else "cooldown"
        )
        + email,
        1,
        60,
    )
    limit("send" + email, 5, 3600)
    with transaction.atomic():
        Challenge.objects.filter(email=email, purpose=purpose).delete()
        c = Challenge.objects.create(email=email, purpose=purpose, payload=payload)
        r.session["pending"] = str(c.pk)
        transaction.on_commit(lambda: dispatch(deliver, challenge=str(c.pk)))
    audit(r, "requested " + purpose)
    return {"next": "verify-otp", "purpose": purpose}


def signed_in(r, u, device=None):
    login(r, u, backend="django.contrib.auth.backends.ModelBackend")
    r.session["start"] = time.time()
    r.session["email_verified"] = True
    if not u.staff:
        r.session.set_expiry(30 * 86400)
    r.session.pop("pending", None)
    if u.staff:
        r.session.pop("admin_device", None)
        if device:
            r.session["admin_device"] = device
        r.session.set_expiry(1800)
    audit(r, "login")
    return {"next": "account"}


def factor(u, code, secret=None):
    step = int(time.time() / 30)
    if step > u.last_step and pyotp.TOTP(
        secret or cipher().decrypt(u.factor.encode()).decode()
    ).verify(code):
        u.last_step = step
        u.save(update_fields=["last_step"])
        return True
    if not secret:
        for key in u.recovery:
            if hmac.compare_digest(digest(code), key):
                u.recovery.remove(key)
                u.save(update_fields=["recovery"])
                return True
    return False


def attempt(r, data, action):
    invalid = {"error": "Invalid or expired code. Request another if needed."}
    with transaction.atomic():
        c = (
            Challenge.objects.select_for_update()
            .filter(
                pk=r.session.get("pending"),
                attempts__lt=5,
                created__gt=now() - timedelta(minutes=10),
            )
            .first()
        )
        if not c or c.purpose == "signup":
            return invalid
        if action == "resend":
            if c.verified or c.purpose == "totp":
                return invalid
            return start(r, c.purpose, c.email, c.payload)
        u = User.objects.select_for_update().filter(email=c.email, active=True).first()
        if action == "finish":
            if not c.verified or c.purpose != "reset":
                return invalid
            if not u:
                return invalid
            u.set_password(password(data.get("new_password"), u.staff))
            u.revoke("password")
            c.delete()
            if c.purpose == "reset":
                transaction.on_commit(
                    lambda: dispatch(
                        deliver, u.email, "Password reset", "Your password was reset."
                    )
                )
                logout(r)
                return {"next": "login"}
            return signed_in(r, u)
        if c.verified:
            return invalid
        code = data.get("code", "")
        if (c.purpose == "hub") != getattr(r, "hub_scope", False) and c.purpose in (
            "member",
            "staff",
            "hub",
            "totp",
        ):
            return invalid
        if c.purpose in ("member", "hub") and (
            not u or u.role != "member" or str(u.version) != c.payload.get("version")
        ):
            return invalid
        if c.purpose in ["staff", "totp"] and (
            not u or not u.staff or str(u.version) != c.payload["version"]
        ):
            return invalid
        ok = (
            factor(u, code)
            if c.purpose == "totp"
            else hmac.compare_digest(c.digest, digest(str(c.pk) + code))
        )
        if not ok:
            c.attempts += 1
            c.save()
            audit(r, "code rejected")
            return invalid
        audit(r, "verified " + c.purpose)
        if c.purpose == "reset":
            c.verified = True
            c.digest = ""
            c.save()
            r.session.cycle_key()
            return {"next": "reset-password", "purpose": c.purpose}
        c.delete()
        if c.purpose == "totp":
            return start(r, "staff", u.email, c.payload)
        if c.purpose == "email":
            if (
                u
                or str(r.user.pk) != c.payload["user"]
                or str(r.user.version) != c.payload["version"]
            ):
                return invalid
            old = r.user.email
            r.user.email = c.email
            r.user.revoke("email")
            update_session_auth_hash(r, r.user)
            transaction.on_commit(
                lambda: dispatch(
                    deliver, old, "Address changed", "Your account email was changed."
                )
            )
            return {"next": "account"}
        if c.purpose == "staff" and c.payload.get("remember") is True:
            return signed_in(r, u, devices.rotate(r, u, enroll=True))
        return signed_in(r, u)


def auth(r, action):
    serializer = Input(data=r.data)
    serializer.is_valid(raise_exception=True)
    d = serializer.validated_data
    email = d.get("email", "").lower()
    pwd = d.get("password", "")
    if action in ["signup", "reset", "email", "login"] and not email:
        raise ValidationError("Enter your email.")
    if action == "signup":
        raise PermissionDenied("Public registration is closed.")
    if action == "reset":
        return start(r, action, email, {})
    if action == "login":
        hub = getattr(r, "hub_scope", False)
        limit("login-ip" + ip(r), 30, 900)
        u = authenticate(r, email=email, password=pwd)
        if not u or (hub and u.role != "member"):
            audit(r, "login rejected")
            try:
                limit(
                    "bad" + email + ip(r), int(os.getenv("LOGIN_LIMIT", "5")) - 1, 900
                )
            except Throttled:
                try:
                    limit("alert" + email, 1, 900)
                except Throttled:
                    raise Throttled(900) from None
                for address in User.objects.filter(role="owner").values_list(
                    "email", flat=True
                ):
                    dispatch(
                        deliver,
                        address,
                        "Security notice",
                        "Repeated sign-in failures recorded.",
                    )
                raise
            raise ValidationError("Invalid email or password.")
        if not u.staff:
            if hub:
                from apps.hub.devices import recognized

                device = recognized(r, u)
                if device:
                    result = signed_in(r, u)
                    r.session["trusted_device"] = str(device.pk)
                    return result
            return start(
                r, "hub" if hub else "member", email, {"version": str(u.version)}
            )
        device = devices.rotate(r, u)
        if device:
            return signed_in(r, u, device)
        payload = {"version": str(u.version), "remember": d.get("remember", False)}
        if u.factor:
            Challenge.objects.filter(email=u.email, purpose="totp").delete()
            c = Challenge.objects.create(email=u.email, purpose="totp", payload=payload)
            r.session["pending"] = str(c.pk)
            return {"next": "verify-otp", "purpose": "totp"}
        return start(r, "staff", email, payload)
    if action in ["verify", "finish", "resend"]:
        limit("verify-ip" + ip(r), 60, 900)
        return attempt(r, d, action)
    u = r.user
    if not u.is_authenticated:
        raise PermissionDenied()
    if action == "logout":
        logout(r)
        return {"next": "login"}
    limit("sensitive" + str(u.pk), 10, 900)
    if not u.check_password(pwd):
        raise ValidationError("Check your current password.")
    if action == "email":
        return start(r, action, email, {"user": str(u.pk), "version": str(u.version)})
    if action == "enroll" and u.staff and not u.factor:
        if "code" not in d:
            secret = pyotp.random_base32()
            r.session["enroll"] = cipher().encrypt(secret.encode()).decode()
            return {"secret": secret}
        if "enroll" not in r.session:
            raise ValidationError("Start enrollment again.")
        secret = cipher().decrypt(r.session["enroll"].encode()).decode()
        if not factor(u, d["code"], secret):
            raise ValidationError("Invalid code.")
        u.factor = r.session.pop("enroll")
        codes = [secrets.token_hex(8) for _ in range(10)]
        u.recovery = [digest(x) for x in codes]
        u.revoke("factor", "recovery")
        update_session_auth_hash(r, u)
        return {"codes": codes}
    if action == "password":
        u.set_password(password(d.get("new_password"), u.staff))
        u.revoke("password")
        update_session_auth_hash(r, u)
        return {"next": "account"}
    if action == "revoke":
        u.revoke()
    elif action == "delete" and not u.staff:
        with transaction.atomic():
            Challenge.objects.filter(email=u.email).delete()
            u.delete()
    else:
        raise PermissionDenied()
    logout(r)
    return {"next": "login"}
