import os

from django.core.cache import cache
from django.core.validators import validate_email
from django.db import transaction
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.shortcuts import get_object_or_404
from django.utils.text import slugify
from django.views.decorators.csrf import csrf_protect
from drf_spectacular.utils import extend_schema
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.accounts.models import Audit, User
from apps.accounts.security import audit, ip, limit, password
from apps.accounts.tasks import deliver
from apps.media_library.service import upload
from config.jobs import dispatch

from .models import KINDS, Application, Entry, Media, Message, Registration, brand, live
from .routes import ERROR_PAGES, PRIVATE
from .serializers import Asset, Contact, Content, Join
from .services import account, allowed, profile, reserve, review


def health(request):
    Entry.objects.exists()
    cache.set("health", True, 15)
    return JsonResponse({"healthy": True})


def public_people():
    return User.objects.filter(
        age__gte=18, consent=True, approved=True, active=True, role="member"
    ).values("id", "name", "bio")


def content():
    return live().select_related("image").prefetch_related("extras")


@extend_schema(request=dict, responses=dict)
@api_view(["GET"])
@permission_classes([AllowAny])
def config(r):
    return Response(public_settings())


def public_settings():
    return {
        **brand(),
        "maps": os.getenv("MAPS_KEY", ""),
        "assets": {
            x.slug: Asset(x.image).data
            for x in live().filter(kind="settings").select_related("image")
            if x.image and not x.image.hidden
        },
    }


@extend_schema(responses=dict)
@api_view(["GET"])
@permission_classes([AllowAny])
def session(r):
    get_token(r)
    return Response({"user": profile(r.user) if r.user.is_authenticated else None})


def public_bundle():
    return {
        "items": Content(content().exclude(kind="settings"), many=True).data,
        "people": list(public_people()),
    }


@extend_schema(request=dict, responses=dict)
@api_view(["GET"])
@permission_classes([AllowAny])
def public(r, kind=None, slug=None):
    if kind == "athletes":
        return Response(list(public_people()))
    items = content().exclude(kind="settings")
    if kind:
        items = items.filter(kind=kind)
    if slug:
        return Response(Content(get_object_or_404(items, slug=slug)).data)
    if q := r.GET.get("q"):
        items = items.filter(title__icontains=q[:100])
    if r.GET.get("order") in ["title", "-starts", "starts"]:
        items = items.order_by(r.GET["order"])
    if kind:
        raw = r.GET.get("page", "1")
        if not raw.isdecimal() or len(raw) > 6 or int(raw) < 1:
            raise ValidationError("Invalid page number.")
        offset = (int(raw) - 1) * 30
        return Response(
            {
                "count": items.count(),
                "items": Content(items[offset : offset + 30], many=True).data,
            }
        )
    return Response(public_bundle())


@extend_schema(request=dict, responses=dict)
@api_view(["POST"])
@permission_classes([AllowAny])
@csrf_protect
def contact(r):
    limit("contact" + ip(r), int(os.getenv("CONTACT_LIMIT", "5")), 3600)
    if r.data.get("website"):
        raise ValidationError("Invalid form.")
    s = Contact(data=r.data)
    s.is_valid(raise_exception=True)
    s.save(user=r.user if r.user.is_authenticated else None)
    return Response({"ok": True}, 201)


@extend_schema(request=dict, responses=dict)
@api_view(["GET", "PATCH", "POST", "DELETE"])
def me(r, action=None, id=None):
    u = r.user
    if action not in (None, "export", "events", "apply") or (
        action == "export" and r.method != "GET"
    ):
        raise ValidationError("Unknown account operation.")
    if action == "events" and id and r.method in ["POST", "DELETE"]:
        if r.method == "POST" and r.data.get("medical") is not True:
            raise ValidationError("Acknowledge the health notice.")
        return Response(reserve(u, id, r.method == "DELETE"))
    if action == "apply" and r.method == "POST":
        if Application.objects.filter(user=u).exists():
            raise ValidationError("Already submitted.")
        s = Join(data=r.data, context={"user": u})
        s.is_valid(raise_exception=True)
        s.save(user=u)
        dispatch(
            deliver,
            u.email,
            "Application received",
            "Your application is pending review.",
        )
        return Response(s.data, 201)
    if r.method == "PATCH":
        if not all(isinstance(r.data.get(k, ""), str) for k in ["name", "bio"]):
            raise ValidationError("Expected text.")
        name = r.data.get("name", "").strip()
        bio = r.data.get("bio", "").strip()
        if not 1 <= len(name) <= 100 or len(bio) > 1000:
            raise ValidationError("Check profile length.")
        u.name = name
        u.bio = bio
        u.consent = r.data.get("consent") is True and (u.age or 0) >= 18
        u.approved = False
        u.save(update_fields=["name", "bio", "consent", "approved"])
    if action == "export":
        return Response(
            {
                **account(u),
                "guardian": u.guardian,
                "messages": list(
                    Message.objects.filter(user=u).values(
                        "name", "email", "body", "created"
                    )
                ),
            },
            headers={"Content-Disposition": "attachment; filename=account.json"},
        )
    return Response(account(u))


def listing(section):
    if section == "overview":
        return {
            "counts": {
                "Members": User.objects.filter(role="member").count(),
                "Published": live().count(),
                "Samples": live().filter(sample=True).count(),
                "Default images": Media.objects.filter(
                    slot__isnull=False,
                    hidden=False,
                    category="Starter",
                    entries__deleted=False,
                )
                .distinct()
                .count(),
            },
            "recent": list(
                Audit.objects.order_by("-created").values("action", "created")[:8]
            ),
        }
    if section in ["members", "staff", "athletes"]:
        users = (
            User.objects.filter(role="member")
            if section != "staff"
            else User.objects.exclude(role="member")
        )
        if section == "athletes":
            users = users.filter(age__gte=18, consent=True)
        return [profile(u) | {"active": u.active} for u in users]
    if section == "registrations":
        return list(
            Registration.objects.values("id", "user__name", "event__title", "created")
        )
    if section == "applications":
        return Join(Application.objects.all(), many=True).data
    if section == "messages":
        return Contact(Message.objects.all(), many=True).data
    if section == "audit":
        return list(
            Audit.objects.order_by("-created").values(
                "id", "actor", "action", "created"
            )[:500]
        )
    if section == "media":
        return [
            Asset(m).data
            | {"usage": [e.title for e in [*m.entries.all(), *m.additional.all()]]}
            for m in Media.objects.prefetch_related("entries", "additional")
        ]
    return Content(
        Entry.objects.filter(kind=section)
        .select_related("image")
        .prefetch_related("extras"),
        many=True,
        context={"admin": True},
    ).data


@extend_schema(request=dict, responses=dict)
@api_view(["GET", "POST", "PATCH", "DELETE"])
def manage(r, section, id=None):
    allowed(r.user, section)
    if section not in [
        *KINDS,
        "overview",
        "members",
        "staff",
        "applications",
        "athletes",
        "registrations",
        "media",
        "messages",
        "audit",
    ]:
        raise ValidationError("Unknown section.")
    if r.method == "GET":
        return Response(listing(section))
    with transaction.atomic():
        result = change(r, section, id)
        audit(r, f"{r.method} {section} {id or ''}")
        return Response(result or {"ok": True})


def change(r, section, id):
    d = r.data
    if section == "overview" and d.get("unpublish") is True:
        allowed(r.user, "settings")
        Entry.objects.filter(sample=True).update(published=False)
        return
    if section == "media":
        m = get_object_or_404(Media.objects.select_for_update(), pk=id) if id else None
        if m and m.entries.filter(kind="settings").exists():
            allowed(r.user, "settings")
        if m and m.status == "processing" and "upload" in r.FILES:
            raise ValidationError("Wait for processing.")
        if r.method == "DELETE" and m:
            if m.entries.exists() or m.additional.exists() or m.status == "processing":
                raise ValidationError("Remove references or wait for processing.")
            from django.core.files.storage import default_storage

            for key in [m.file.name, m.small.name]:
                if key:
                    transaction.on_commit(
                        lambda path=key: default_storage.delete(path), robust=True
                    )
            m.delete()
            transaction.on_commit(
                lambda: [f.delete(save=False) for f in [m.file, m.small] if f]
            )
            return
        s = Asset(m, data=d, partial=bool(m))
        s.is_valid(raise_exception=True)
        m = s.save()
        if "upload" in r.FILES:
            if d.get("permission") != "yes":
                raise ValidationError(
                    "Confirm publication rights and guardian consent."
                )
            upload(m, r.FILES["upload"])
        elif not id:
            raise ValidationError("Choose a file.")
        return Asset(m).data
    if section in KINDS:
        obj = (
            get_object_or_404(Entry.objects.select_for_update(), pk=id, kind=section)
            if id
            else None
        )
        if section == "pages" and obj and obj.slug in PRIVATE + ERROR_PAGES:
            allowed(r.user, "settings")
        if r.method == "DELETE" and obj:
            obj.deleted = True
            obj.published = False
            obj.save()
            return
        data = {**d, "kind": section}
        if not obj and not data.get("title"):
            raise ValidationError("Enter a title.")
        if not data.get("slug") and obj:
            data["slug"] = obj.slug
        if not obj and not data.get("slug"):
            data["slug"] = slugify(d.get("title", ""))
        if section == "pages" and data.get("slug") in PRIVATE + ERROR_PAGES:
            allowed(r.user, "settings")
        if data.pop("restore", False) and obj:
            data["image"] = (
                Media.objects.filter(slot=obj.original)
                .values_list("pk", flat=True)
                .first()
            )
        s = Content(obj, data=data, partial=bool(obj))
        s.is_valid(raise_exception=True)
        s.save()
        return s.data
    if section == "messages" and r.method == "DELETE":
        get_object_or_404(Message, pk=id).delete()
        return
    if section == "applications":
        review(
            get_object_or_404(Application.objects.select_for_update(), pk=id),
            d.get("status"),
        )
        return
    if section in ["members", "staff", "athletes"]:
        if section == "staff" and not id:
            email = d.get("email", "").lower()
            validate_email(email)
            if d.get("role") not in ["admin", "editor", "owner"]:
                raise ValidationError("Invalid role.")
            u = User(email=email, name=d.get("name", "")[:100], role=d["role"])
            u.set_password(password(d.get("password"), True))
            u.save(force_insert=True)
            return
        u = get_object_or_404(User.objects.select_for_update(), pk=id)
        if u == r.user or u.staff != (section == "staff"):
            raise PermissionDenied()
        if section == "staff" and d.get("role") in ["admin", "editor", "owner"]:
            u.role = d["role"]
        if "active" in d:
            u.active = d["active"] is True
        if "approved" in d:
            u.approved = d["approved"] is True and u.consent and (u.age or 0) >= 18
        u.revoke("active", "approved", "role")
        return
    raise PermissionDenied()
