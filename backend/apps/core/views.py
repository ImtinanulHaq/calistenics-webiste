import os

from django.conf import settings
from django.core.cache import cache
from django.core.files.storage import default_storage
from django.core.validators import validate_email
from django.db import transaction
from django.db.models import Count, Exists, OuterRef, Prefetch, Q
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
from apps.media_library.ready import staged
from apps.media_library.service import image_limits, upload, validate_usage

from .documents import save_pdf
from .models import (
    KINDS,
    Entry,
    Media,
    Message,
    ProgramPDF,
    Registration,
    brand,
    live,
)
from .routes import ERROR_PAGES, PRIVATE
from .serializers import Asset, Contact, Content
from .services import account, allowed, profile, reserve
from .snapshot import public_data, revision


def health(request):
    Entry.objects.exists()
    cache.set("health", True, 15)
    return JsonResponse({"healthy": True})


def content():
    return (
        live()
        .select_related("image", "video")
        .annotate(has_pdf=Exists(ProgramPDF.objects.filter(program=OuterRef("pk"))))
        .prefetch_related("extras")
    )


@extend_schema(request=dict, responses=dict)
@api_view(["GET"])
@permission_classes([AllowAny])
def config(r):
    return Response(public_settings(revision()))


@public_data
def public_settings(_version):
    return {
        **brand(),
        "imageLimits": image_limits(),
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


@public_data
def public_bundle(_version):
    return {
        "items": list(
            Content(
                content()
                .exclude(kind="settings")
                .defer("guide")
                .annotate(has_guide=~Q(guide__isnull=True) & ~Q(guide="")),
                many=True,
                context={"summary": True},
            ).data
        ),
    }


@extend_schema(request=dict, responses=dict)
@api_view(["GET"])
@permission_classes([AllowAny])
def public(r, kind=None, slug=None):
    if not kind:
        return Response(public_bundle(revision()))
    items = content().exclude(kind="settings")
    items = items.filter(kind=kind)
    if slug:
        return Response(Content(get_object_or_404(items, slug=slug)).data)
    if q := r.GET.get("q"):
        items = items.filter(title__icontains=q[:100])
    if r.GET.get("order") in ["title", "-starts", "starts"]:
        items = items.order_by(r.GET["order"])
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
    if action not in (None, "export", "events") or (
        action == "export" and r.method != "GET"
    ):
        raise ValidationError("Unknown account operation.")
    if action == "events" and id and r.method in ["POST", "DELETE"]:
        if r.method == "POST" and r.data.get("medical") is not True:
            raise ValidationError("Acknowledge the health notice.")
        return Response(reserve(u, id, r.method == "DELETE"))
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
        counts = live().aggregate(
            Members=Count("pk", filter=Q(kind="community")),
            Published=Count("pk"),
            Samples=Count("pk", filter=Q(sample=True)),
        )
        return {
            "counts": {
                **counts,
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
    if section in ["members", "staff"]:
        users = (
            User.objects.filter(role="member")
            if section != "staff"
            else User.objects.exclude(role="member")
        )
        return [profile(u) | {"active": u.active} for u in users]
    if section == "registrations":
        return list(
            Registration.objects.values("id", "user__name", "event__title", "created")
        )
    if section == "messages":
        return Contact(Message.objects.all(), many=True).data
    if section == "audit":
        return list(
            Audit.objects.order_by("-created").values(
                "id", "actor", "action", "created"
            )[:500]
        )
    if section == "media":
        serializer = Asset(context={"admin": True})
        media = Media.objects.prefetch_related(
            Prefetch(
                "entries",
                queryset=Entry.objects.only("title", "kind", "slug", "image_id"),
            ),
            Prefetch(
                "additional", queryset=Entry.objects.only("title", "kind", "slug")
            ),
            Prefetch("videos", queryset=Entry.objects.only("title", "video_id")),
        )
        return [
            serializer.to_representation(m)
            | {
                "placements": [
                    f"{e.kind}/{e.slug}"
                    for e in [*m.entries.all(), *m.additional.all()]
                ],
                "usage": [
                    e.title
                    for e in [*m.entries.all(), *m.additional.all(), *m.videos.all()]
                ],
            }
            for m in media
        ]
    return Content(
        Entry.objects.filter(kind=section)
        .annotate(has_pdf=Exists(ProgramPDF.objects.filter(program=OuterRef("pk"))))
        .select_related("image", "video")
        .prefetch_related("extras"),
        many=True,
        context={"admin": True},
    ).data


def check_media_permissions(r, m):
    if m and (
        m.entries.filter(kind__in=["settings", "community", "athletes"]).exists()
        or m.additional.filter(kind__in=["settings", "community", "athletes"]).exists()
    ):
        allowed(r.user, "settings")
    if m and m.status == "processing" and "upload" in r.FILES:
        raise ValidationError("Wait for processing.")


def publish_upload(r, id):
    # Prepare with no open write transaction. Recheck permissions, related
    # entries and replacement version under the row lock just before commit.
    existing = get_object_or_404(Media, pk=id) if id else None
    check_media_permissions(r, existing)
    if r.data.get("permission") != "yes":
        raise ValidationError("Confirm publication rights and guardian consent.")
    serializer = Asset(existing, data=r.data, partial=bool(existing))
    serializer.is_valid(raise_exception=True)
    candidate = existing or Media()
    for field, value in serializer.validated_data.items():
        setattr(candidate, field, value)
    file = r.FILES["upload"]
    homepage = r.data.get("homepage_loop") == "yes" or bool(
        candidate.file and candidate.file.name.endswith(".mp4") and candidate.small
    )
    with staged(candidate, file, homepage):
        with transaction.atomic():
            if existing:
                current = get_object_or_404(Media.objects.select_for_update(), pk=id)
                if (
                    current.updated != candidate.updated
                    or current.status == "processing"
                ):
                    raise ValidationError("Media changed. Refresh before replacing it.")
                check_media_permissions(r, current)
                current.description = candidate.description
                validate_usage(current, candidate.file.name.endswith(".mp4"), homepage)
                for name in (current.file.name, current.small.name):
                    if name:
                        transaction.on_commit(
                            lambda key=name: default_storage.delete(key), robust=True
                        )
            candidate.status = "ready"
            candidate.save()
            audit(r, f"{r.method} media {id or ''}")
            result = Asset(candidate, context={"admin": True}).data
    return Response(result)


@extend_schema(request=dict, responses=dict)
@api_view(["GET", "POST", "PATCH", "DELETE"])
def manage(r, section, id=None):
    allowed(r.user, section)
    if section not in [
        *KINDS,
        "overview",
        "members",
        "staff",
        "athletes",
        "registrations",
        "media",
        "messages",
        "audit",
    ]:
        raise ValidationError("Unknown section.")
    if r.method == "GET":
        return Response(listing(section))
    if (
        section == "media"
        and r.method in ("POST", "PATCH")
        and getattr(settings, "RENDER_PUBLIC", False)
        and "upload" in r.FILES
    ):
        return publish_upload(r, id)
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
        check_media_permissions(r, m)
        if r.method == "DELETE" and m:
            if (
                m.entries.exists()
                or m.videos.exists()
                or m.additional.exists()
                or m.status == "processing"
            ):
                raise ValidationError("Remove references or wait for processing.")
            for key in [m.file.name, m.small.name, *m.originals]:
                if key:
                    transaction.on_commit(
                        lambda path=key: default_storage.delete(path), robust=True
                    )
            m.delete()
            return
        s = Asset(m, data=d, partial=bool(m))
        s.is_valid(raise_exception=True)
        m = s.save()
        if "upload" in r.FILES:
            if d.get("permission") != "yes":
                raise ValidationError(
                    "Confirm publication rights and guardian consent."
                )
            upload(m, r.FILES["upload"], homepage=d.get("homepage_loop") == "yes")
        elif not id:
            raise ValidationError("Choose a file.")
        return Asset(m, context={"admin": True}).data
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
        pdf = data.pop("pdf", None)
        s = Content(obj, data=data, partial=bool(obj))
        s.is_valid(raise_exception=True)
        entry = s.save()
        if pdf is not None:
            save_pdf(entry, pdf)
        return s.data
    if section == "messages" and r.method == "DELETE":
        get_object_or_404(Message, pk=id).delete()
        return
    if section in ["members", "staff"]:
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
