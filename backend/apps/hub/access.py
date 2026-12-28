from uuid import uuid4

from django.db import transaction
from django.middleware.csrf import get_token
from django.views.decorators.csrf import csrf_protect
from drf_spectacular.utils import extend_schema
from rest_framework import serializers as s
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.accounts.models import User
from apps.accounts.security import ip, limit, password
from apps.accounts.services import auth
from apps.core.services import profile

from . import devices
from .journal import check, save, today


class Personal(s.Serializer):
    name = s.CharField(max_length=100)
    age = s.IntegerField(min_value=13, max_value=120)


class Registration(Personal):
    email = s.EmailField(max_length=254)
    password = s.CharField(max_length=128, trim_whitespace=False)
    confirmation = s.CharField(max_length=128, trim_whitespace=False)
    profile = s.DictField(required=False)
    body = s.DictField(required=False)


def verified(r):
    return (
        r.user.is_authenticated
        and r.user.role == "member"
        and r.session.get("email_verified") is True
    )


def register(r):
    limit("hub-signup" + ip(r), 5, 3600)
    form = Registration(data=r.data)
    form.is_valid(raise_exception=True)
    d = form.validated_data
    if d["confirmation"] != d["password"]:
        raise ValidationError("Passwords do not match.")
    value = password(d["password"])
    email = d["email"].lower()
    u = User(email=email, role="member", age=d["age"], name=d["name"])
    u.set_password(value)
    with transaction.atomic():
        if User.objects.filter(email__iexact=email).exists():
            raise ValidationError(
                "This address cannot be registered. Sign in or use account recovery."
            )
        u.save(force_insert=True)
        for kind in ("profile", "body"):
            if d.get(kind):
                save(
                    u,
                    check(
                        dict(
                            id=uuid4(),
                            day=str(today()),
                            kind=kind,
                            version=0,
                            data=d[kind],
                        )
                    ),
                )
    return Response({"next": "sign-in"}, 201)


@extend_schema(request=dict, responses=dict)
@api_view(["GET", "POST"])
@permission_classes([AllowAny])
@csrf_protect
def access(r, action):
    if not r.hub_scope or (r.user.is_authenticated and r.user.role != "member"):
        raise PermissionDenied()
    if r.user.is_authenticated and r.query_params.get("owner", str(r.user.pk)) != str(
        r.user.pk
    ):
        raise PermissionDenied()
    if r.user.is_authenticated:
        devices.active(r)
    if verified(r) and action == "devices":
        records = devices.valid(r.user)
        if r.method == "GET":
            return Response(
                [
                    dict(
                        id=d.pk,
                        label=d.label,
                        created=d.created,
                        last=d.last_used,
                        expires=d.expires,
                        current=str(d.pk) == r.session.get("trusted_device"),
                    )
                    for d in records.order_by("-last_used")
                ]
            )
        if not isinstance(r.data, dict):
            raise ValidationError("Choose a remembered device.")
        pk = str(s.UUIDField().run_validation(r.data.get("id")))
        records.filter(pk=pk).delete()
        current = r.session.get("trusted_device") == pk
        response = Response({"current": current})
        if current:
            response.delete_cookie(devices.cookie(r.user), path=devices.PATH)
            devices.active(r)
        return response
    if r.method == "GET" and action == "session":
        get_token(r)
        return Response(
            {
                "user": {**profile(r.user), "created": r.user.created}
                if verified(r)
                else None
            }
        )
    if r.method != "POST":
        raise PermissionDenied()
    if action == "signup" and not r.user.is_authenticated:
        return register(r)
    if action == "personal" and verified(r):
        form = Personal(data=r.data)
        form.is_valid(raise_exception=True)
        u = r.user
        u.name = form.validated_data["name"]
        u.age = form.validated_data["age"]
        u.approved = False
        if u.age < 18:
            u.consent = False
        u.save(update_fields=["name", "age", "consent", "approved"])
        return Response({"ok": True})
    public = {"login", "verify", "resend"}
    private = {"password", "email", "verify", "resend", "logout", "revoke", "delete"}
    if action not in (private if verified(r) else public):
        raise PermissionDenied()
    was_verified = verified(r)
    result = auth(r, action)
    response = Response(result, 400 if "error" in result else 200)
    if (
        action == "verify"
        and not was_verified
        and result.get("next") == "account"
        and r.data.get("remember") is True
    ):
        devices.remember(r._request, response)
    return response
