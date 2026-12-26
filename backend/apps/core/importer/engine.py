import hashlib
import json
from collections import Counter
from uuid import UUID

from django.core import signing
from django.core.exceptions import ValidationError as DjangoError
from django.db import transaction
from django.utils.text import slugify
from django.utils.timezone import now
from rest_framework import serializers as s

from apps.accounts.security import audit

from ..models import Entry, ImportBatch, Media, live
from ..serializers import Content
from .media import Library, Reference
from .schema import clean, parse, schema


class ImportContent(Content):
    image = Reference(queryset=Media.objects.all(), required=False)
    extras = Reference(queryset=Media.objects.all(), many=True, required=False)
    video = Reference(queryset=Media.objects.all(), required=False, allow_null=True)


def describe(errors):
    if isinstance(errors, dict):
        return " ".join(
            (
                ""
                if k == "non_field_errors"
                else str(k).replace("_", " ").capitalize() + " — "
            )
            + describe(v)
            for k, v in errors.items()
        )
    if isinstance(errors, list):
        return " ".join(map(describe, errors))
    return str(errors)


def snapshot(obj):
    if not obj:
        return None
    data = Content(obj, context={"admin": True}).data
    data["extras"] = sorted(data["extras"], key=str)
    return json.loads(
        json.dumps(
            {
                k: v
                for k, v in data.items()
                if k
                not in (
                    "id",
                    "image_data",
                    "extra_data",
                    "video_data",
                    "original",
                    "shortcode",
                    "has_pdf",
                )
            },
            default=str,
        )
    )


def digest(obj):
    return hashlib.sha256(
        json.dumps(obj, sort_keys=True, default=str).encode()
    ).hexdigest()


def revision(obj):
    return digest([obj.updated, snapshot(obj)]) if obj else ""


def prepare(kind, record, mode, fields, obj, library):
    update = mode == "update"
    data = clean(kind, fields, record, update)
    if obj and obj.deleted:
        raise s.ValidationError(
            "This slug is in Trash. Restore it first or choose another slug."
        )
    if update and not obj:
        raise s.ValidationError(
            "No existing record matches this slug. Check the slug or choose Create."
        )
    if not update and obj:
        raise s.ValidationError(
            "Slug already exists. Choose Skip, Update or enter a different slug."
        )
    if kind == "settings":
        logo = data["slug"] in ("logo", "avatar", "favicon", "share")
        if not logo and not data.get("body", getattr(obj, "body", "")):
            raise s.ValidationError("Provide the setting value in body.")
    if kind == "homepage" and not obj:
        raise s.ValidationError("Use an existing homepage section slug.")
    if kind == "reels" and data.get("video") and not data.get("link"):
        data["link"] = ""
    if kind == "reels" and data.get("link") and not data.get("video"):
        data["video"] = None
    if "location" in data:
        places = live().filter(kind="locations", slug=data["location"])
        loc = (places.select_for_update() if library.lock else places).first()
        if not loc:
            raise s.ValidationError(
                "Use an existing published location slug or omit location."
            )
        data["location"] = str(loc.pk)
    if (
        kind == "shop"
        and data.get("show_price", getattr(obj, "show_price", False))
        and data.get("price", getattr(obj, "price", None)) is None
    ):
        raise s.ValidationError("Add a price before enabling Show price.")
    if "extras" in data and len(set(data["extras"])) != len(data["extras"]):
        raise s.ValidationError("Remove repeated photos.")
    serializer = ImportContent(
        obj,
        data=dict(data, kind=kind),
        partial=update,
        context={"library": library, "partial_profile": True},
    )
    serializer.is_valid(raise_exception=True)
    for field in ("body", "title", "details", "steps"):
        if field in data and data[field] != serializer.validated_data[field]:
            raise s.ValidationError(
                "Use plain text without markup or HTML entities in " + field + "."
            )
    return serializer


def preview(user, kind, request, library):
    doc = parse(request.get("text"), kind)
    records = doc["records"]
    skip = request.get("skip", [])
    if type(skip) is not list or any(
        type(i) is not int or not 0 <= i < len(records) for i in skip
    ):
        raise s.ValidationError("Check the skipped record numbers.")
    modes = request.get("modes", {})
    if not isinstance(modes, dict) or any(
        k not in {str(i) for i in range(len(records))}
        or v not in ["create", "skip", "update"]
        for k, v in modes.items()
    ):
        raise s.ValidationError("Choose Create, Skip or Update per record.")
    skip = set(skip)
    fields = schema(kind)["fields"]
    rows = []
    work = []
    seen = set()
    names = set()
    existing = set(
        Entry.objects.filter(kind=kind, deleted=False).values_list("title", flat=True)
    )
    names.update(slugify(t, allow_unicode=True) for t in existing)
    slugs = [
        r.get("slug", "").strip()
        for r in records
        if isinstance(r, dict)
        and isinstance(r.get("slug"), str)
        and len(r.get("slug")) <= 100
        and "\x00" not in r.get("slug", "")
    ]
    qs = (
        Entry.objects.filter(kind=kind, slug__in=slugs)
        .prefetch_related("extras", "image", "video")
        .order_by("pk")
    )
    if library.lock:
        qs = qs.select_for_update()
    found = {obj.slug: obj for obj in qs}
    for i, record in enumerate(records):
        row = {"index": i, "action": "skip"}
        rows.append(row)
        if i in skip:
            continue
        try:
            slug = record.get("slug") if isinstance(record, dict) else None
            if not isinstance(slug, str) or slug != slug.strip() or not slug:
                raise s.ValidationError(
                    "Add a stable slug, for example balance-practice."
                )
            obj = found.get(slug)
            mode = modes.get(str(i), doc["operation"])
            if mode == "skip" and (obj or slug in seen):
                row["warning"] = (
                    "Existing or repeated slug. This record will be skipped."
                )
                continue
            if slug in seen:
                raise s.ValidationError(
                    "Repeated slug in this file. Change it or skip one record."
                )
            seen.add(slug)
            if "title" in record and not isinstance(record["title"], str):
                raise s.ValidationError("Use plain text for the title or name.")
            ser = prepare(kind, record, mode, fields, obj, library)
            before = snapshot(obj)
            proposal = {} if obj else {"published": False}
            for k, v in ser.validated_data.items():
                if k in ("kind", "shortcode"):
                    continue
                if k in ("image", "video", "extras"):
                    v = record.get(k)
                    if isinstance(v, str):
                        v = v.strip()
                elif k == "location":
                    v = str(v.pk)
                elif k == "starts":
                    v = v.isoformat()
                elif k == "price":
                    v = str(v)
                proposal[k] = v
            if obj and obj.image and "image" not in proposal:
                library.thumbs[str(obj.image_id)] = (
                    obj.image.small.url
                    if obj.image.small
                    else obj.image.file.url
                    if obj.image.file
                    else ""
                )
            title = proposal.get("title", obj.title if obj else "")
            normal = slugify(title, allow_unicode=True)
            if normal in names and (not obj or title != obj.title):
                row["warning"] = (
                    "Similar title already exists. Check the slug before creating another record."
                )
            names.add(normal)
            row.update(
                action="update" if obj else "create",
                before=before,
                after=proposal,
                version=digest([obj.updated, before]) if obj else "",
            )
            work.append((ser, before))
        except (s.ValidationError, DjangoError, ValueError, OverflowError) as exc:
            row.update(
                action="failed",
                error=describe(
                    exc.detail
                    if isinstance(exc, s.ValidationError)
                    else exc.messages
                    if isinstance(exc, DjangoError)
                    else "Check the field formats and lengths."
                ),
            )
    proof = digest([user.pk, doc, rows, library.versions])
    return rows, work, proof


def summary(batch):
    return dict(
        id=str(batch.pk),
        section=batch.section,
        date=batch.created,
        rolled_back=batch.reversed_at,
        **batch.report,
    )


def process(r, kind, confirm):
    library = Library(r.user, confirm)
    if not confirm:
        rows, work, proof = preview(r.user, kind, r.data, library)
        ready = not any(x["action"] == "failed" for x in rows)
        return {
            "rows": rows,
            "photos": library.thumbs,
            "ticket": signing.dumps(proof, salt="content-import") if ready else "",
        }
    try:
        expected = signing.loads(
            str(r.data.get("ticket", "")), salt="content-import", max_age=900
        )
    except signing.BadSignature:
        raise s.ValidationError("Preview expired. Validate the file again.") from None
    try:
        with transaction.atomic():
            rows, work, proof = preview(r.user, kind, r.data, library)
            counts = Counter(row["action"] for row in rows)
            if expected != proof or counts["failed"]:
                raise s.ValidationError(
                    "Data or files changed since review. Validate again before confirming."
                )
            changes = []
            for ser, before in work:
                library.persist(
                    ser.validated_data,
                    ser.validated_data.get("title") or ser.instance.title,
                )
                obj = ser.save()
                changes.append(
                    {"id": str(obj.pk), "version": revision(obj), "before": before}
                )
            report = dict(
                total=len(rows),
                created_count=counts["create"],
                updated_count=counts["update"],
                skipped=counts["skip"],
                failed=0,
            )
            batch = ImportBatch.objects.create(
                actor=r.user, section=kind, report=report, changes=changes
            )
            audit(r, f"Imported {kind} {batch.pk}")
            return summary(batch)
    except Exception:
        library.cleanup()
        raise


@transaction.atomic
def undo(r):
    try:
        pk = UUID(str(r.data.get("id")))
    except ValueError:
        raise s.ValidationError("Choose a batch from history.") from None
    batch = ImportBatch.objects.select_for_update().filter(pk=pk).first()
    if not batch or batch.reversed_at or not batch.changes:
        raise s.ValidationError("No reversible changes in this batch.")
    for item in batch.changes:
        obj = (
            Entry.objects.select_for_update()
            .filter(pk=item["id"], kind=batch.section)
            .first()
        )
        if (
            not obj
            or revision(obj) != item["version"]
            or obj.registration_set.exists()
            or obj.entry_set.exists()
        ):
            raise s.ValidationError(
                "Rollback blocked. A record changed or has linked events or bookings."
            )
        if item["before"] is None:
            obj.deleted = True
            obj.published = False
            obj.save()
        else:
            restore = Content(
                obj,
                data=item["before"],
                partial=True,
                context={"partial_profile": True},
            )
            restore.is_valid(raise_exception=True)
            restore.save()
    batch.reversed_at = now()
    batch.save()
    audit(r, f"Reversed {batch.section} {batch.pk}")
    return summary(batch)
