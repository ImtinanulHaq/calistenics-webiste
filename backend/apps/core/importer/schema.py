"""Allowlist of editorial fields. The same specs drive templates, forms and validation."""

import json
import re

from django.core.validators import URLValidator
from django.utils.dateparse import parse_datetime
from rest_framework.exceptions import ValidationError

from ..models import Entry

LIMIT = 1_000_000
COUNT = 100
SETTINGS = "name location tagline contact copyright whatsapp instagram facebook logo favicon share avatar".split()
LEVELS = ["Beginner", "Intermediate", "Advanced"]
GROUPS = {
    "programs": "body category steps details link image extras",
    "skills": "body category steps details link image extras",
    "movements": "body category steps details link image extras",
    "events": "body starts capacity location category steps details link image extras",
    "community": "category body image",
    "athletes": "category body details steps image instagram facebook whatsapp",
    "shop": "body category price show_price available details steps link image extras",
    "reels": "body link video image",
    "locations": "body category steps details link image extras",
    "faq": "body category details steps link image extras",
    "settings": "body image",
    "social": "body category steps details link image",
    "navigation": "body category steps details link image",
    "homepage": "body link category steps details image extras",
    "pages": "body details image extras",
    "seo": "body category steps details link image",
    "activities": "body category steps details link image extras",
    "achievements": "body category steps details link image extras",
}
NEEDED = {
    "events": "starts capacity",
    "faq": "body",
    "locations": "body",
    "navigation": "link",
    "social": "link",
}
TITLES = {
    "faq": "How can I practise balance?",
    "athletes": "Sana Ali",
    "community": "Ayan Khan",
    "shop": "Wooden bars",
    "programs": "Core foundations",
    "skills": "Crow stand",
    "events": "Saturday practice",
    "locations": "Training park",
    "settings": "Contact",
    "reels": "Balance tutorial",
    "homepage": "Train together",
}
# A description doubles as the instruction shown to an administrator.
FIELDS = {
    "slug": (
        "text",
        "Stable lowercase identifier. Reuse the exact slug for updates.",
        "balance",
    ),
    "title": ("text", "Name, heading or FAQ question.", "Balance workshop"),
    "body": (
        "text",
        "Main description or introduction.",
        "Practise balance with a training partner.",
    ),
    "category": ("text", "Category or difficulty.", "Beginner"),
    "details": ("text", "Additional information.", "A short practice session."),
    "steps": (
        "list",
        "Ordered lines, one string per step.",
        ["Warm up", "Practise with support"],
    ),
    "image": (
        "image",
        "Cover, portrait or thumbnail. Use a library ID or public HTTPS photo URL.",
        "https://example.com/portrait.jpg",
    ),
    "extras": ("images", "Up to ten additional photo IDs or HTTPS URLs.", []),
    "position": ("integer", "Display order, starting at zero.", 0),
    "sample": ("boolean", "Mark as illustrative sample content.", False),
    "featured": ("boolean", "Feature this entry where supported.", False),
    "published": ("boolean", "True to publish. New entries default to draft.", False),
    "starts": (
        "datetime",
        "ISO date and time with timezone, e.g. +05:00 for Pakistan.",
        "2030-03-02T09:00:00+05:00",
    ),
    "capacity": ("integer", "Number of places, at least one.", 20),
    "location": (
        "location",
        "Slug of an existing published location.",
        "training-park",
    ),
    "price": ("number", "Price in PKR, up to 8 whole digits and 2 decimals.", 2500),
    "available": ("boolean", "Accept orders for this product.", False),
    "show_price": ("boolean", "Display the price publicly.", True),
    "link": ("link", "HTTPS URL or local site path.", "/skills"),
    "video": (
        "video",
        "ID of an uploaded, ready MP4 in Media library. Omit link when using video.",
        "",
    ),
    "instagram": (
        "link",
        "Instagram profile URL.",
        "https://www.instagram.com/example/",
    ),
    "facebook": ("link", "Facebook profile URL.", "https://www.facebook.com/example/"),
    "whatsapp": ("text", "Phone with international prefix.", "+923000000000"),
}
SPECIAL = {
    "settings": {
        "body": (
            "Setting value. Use an email for contact, international number for whatsapp and HTTPS profile links for social accounts.",
            "team@example.com",
        )
    },
    "faq": {"body": ("Answer to the question.", "Start with short supported holds.")},
    "athletes": {
        "steps": ("Unlocked skills as a list.", ["Handstand", "Muscle-up"]),
        "details": ("About the athlete.", "I practise street workout."),
    },
    "skills": {
        "body": ("Prerequisites.", "Comfortable squat"),
        "details": ("Common mistakes.", "Looking down"),
    },
    "locations": {
        "body": ("Street address.", "Faisalabad, Pakistan"),
        "category": ("Place query or coordinates.", "Faisalabad"),
        "link": (
            "Google Maps link.",
            "https://www.google.com/maps/search/?api=1&query=Faisalabad",
        ),
    },
    "reels": {
        "link": (
            "Public YouTube or Instagram Reel URL. Choose exactly one link or video.",
            "https://www.youtube.com/watch?v=M7lc1UVf-VE",
        )
    },
    "social": {"link": ("HTTPS profile URL.", "https://www.instagram.com/example/")},
    "homepage": {
        "category": ("Secondary button destination.", "/skills"),
        "details": ("Primary button label.", "Explore"),
        "steps": ("Secondary button label.", ["Skills"]),
    },
}


def schema(kind):
    fields = {}
    example = {}
    keys = ["slug", "title", *GROUPS[kind].split(), "position", "published"]
    if "extras" not in keys:
        keys.append("extras")
    if kind != "pages":
        keys.extend(["featured", "sample"])
    for key in keys:
        typ, help_text, sample = FIELDS[key]
        help_text, sample = SPECIAL.get(kind, {}).get(key, (help_text, sample))
        choices = []
        if key == "category" and kind in ("community", "athletes"):
            choices = LEVELS
        if key == "slug":
            sample = {"settings": "contact", "homepage": "hero", "seo": "home"}.get(
                kind, "balance-" + kind
            )
            if kind == "settings":
                choices = SETTINGS
        if key == "title":
            sample = TITLES.get(kind, sample)
        required = key in ["slug", "title", *NEEDED.get(kind, "").split()]
        fields[key] = dict(
            type=typ,
            required=required,
            help=help_text,
            choices=choices,
            max=Entry._meta.get_field(key).max_length,
            example=sample,
        )
        if (
            required
            or (key == "link" and kind in ("reels", "locations", "homepage"))
            or key
            in (
                "body",
                "published",
                "price",
                "starts",
                "capacity",
                "details",
                "available",
                "steps",
            )
        ):
            example[key] = sample
    if kind in ("homepage", "settings"):
        example.pop("published", None)
    return {
        "fields": fields,
        "example": {
            "schema_version": "1.0",
            "section": kind,
            "operation": "update" if kind in ("settings", "homepage") else "create",
            "records": [example],
        },
        "instructions": "Return only a JSON object matching this schema as shown in examples, replacing records with 1 to 100 entries. Use only supplied facts. Never invent a name, description, skill, link or image. Omit missing optional fields. When a photo is unavailable omit image entirely. Do not copy sample data or return these instructions. Use create, skip (existing slugs) or update (existing slugs only). Required fields apply to creation. Updates need slug and changed fields only. Photos must be authorized. For videos use exactly one link or video ID. Publish only if requested.",
    }


def unique(pairs):
    if len(dict(pairs)) != len(pairs):
        raise ValidationError("Repeated field name. Keep only one value per field.")
    return dict(pairs)


def parse(text, kind):
    try:
        if not isinstance(text, str) or len(text.encode()) > LIMIT:
            raise ValidationError("Paste JSON or choose a UTF-8 file up to 1 MB.")
        data = json.loads(
            text.lstrip("\ufeff"),
            object_pairs_hook=unique,
            parse_constant=lambda _: bad_number(),
        )
        json.dumps(data, allow_nan=False, ensure_ascii=False).encode()
    except json.JSONDecodeError as e:
        raise ValidationError(
            f"Invalid JSON at line {e.lineno}, column {e.colno}. Check quotes, brackets and commas."
        ) from None
    except (ValueError, RecursionError):
        raise ValidationError(
            "Use plain UTF-8 JSON with valid numbers and simple records."
        ) from None
    if (
        not isinstance(data, dict)
        or set(data) != {"schema_version", "section", "operation", "records"}
        or data["schema_version"] != "1.0"
        or data["section"] != kind
        or data["operation"] not in ["create", "skip", "update"]
    ):
        raise ValidationError(
            "Choose the matching section and use its version 1.0 template, including operation and records."
        )
    if type(data["records"]) is not list or not 1 <= len(data["records"]) <= COUNT:
        raise ValidationError("Include between 1 and 100 records per file.")
    return data


def bad_number():
    raise ValueError


def url(value):
    if (
        not isinstance(value, str)
        or not value.startswith("https://")
        or re.search(r"[\\\s@]", value)
    ):
        raise ValidationError("Use a complete HTTPS URL without login details.")
    URLValidator(schemes=["https"])(value)


def clean(kind, fields, row, update):
    if type(row) is not dict:
        raise ValidationError("Each record must be a JSON object.")
    unknown = set(row) - fields.keys()
    if unknown:
        raise ValidationError(
            "Remove unsupported field " + sorted(unknown)[0][:60] + "."
        )
    result = {}
    for key, spec in fields.items():
        required = key == "slug" or (spec["required"] and not update)
        if key not in row:
            if required:
                raise ValidationError(f"Add {key}. " + spec["help"])
            continue
        v = row[key]
        t = spec["type"]
        # AI exports often express absence with null or whitespace. Preserve
        # existing values on update and let Django apply defaults on create.
        if not spec["required"] and (
            v is None or (isinstance(v, str) and not v.strip())
        ):
            continue
        if t == "boolean":
            ok = type(v) is bool
        elif t in ("integer", "number"):
            ok = (
                type(v) is int or (t == "number" and type(v) is float)
            ) and 0 <= v <= 2147483647
        elif t in ("list", "images"):
            ok = (
                isinstance(v, list)
                and len(v) <= (10 if t == "images" else 100)
                and all(isinstance(i, str) and i.strip() and "\n" not in i for i in v)
            )
            if ok and t == "list":
                v = "\n".join(v)
        else:
            ok = isinstance(v, str)
            if ok:
                v = v.strip()
        if (
            not ok
            or (spec["required"] and not v)
            or (spec["choices"] and v not in spec["choices"])
        ):
            raise ValidationError(
                f"Check {key} ({t}). " + spec["help"] + " " + ", ".join(spec["choices"])
            )
        if isinstance(v, str) and (
            re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f]|<[/!a-zA-Z]", v)
            or (spec["max"] and len(v) > spec["max"])
        ):
            raise ValidationError(
                f"Check {key}. Use plain text within the template length limit."
            )
        if key == "slug" and not re.fullmatch("[a-z0-9]+(?:[-_][a-z0-9]+)*", v):
            raise ValidationError(
                "Use lowercase letters, numbers and hyphens for slug."
            )
        if t == "datetime":
            try:
                d = parse_datetime(v)
            except (ValueError, OverflowError):
                d = None
            if not d or not d.tzinfo:
                raise ValidationError(spec["help"])
        if (t == "link" or (kind == "homepage" and key == "category")) and v:
            if not (
                key in ["link", "category"]
                and kind not in ["locations", "social", "reels"]
                and re.fullmatch(r"/(?!/)[\w/-]*", v)
            ):
                url(v)
        result[key] = v
    if update and len(result) < 2:
        raise ValidationError(
            "Include at least one field to change alongside the slug."
        )
    return result


def document(spec, kind):
    """Portable JSON Schema for AI prompts and external editors."""
    props = {}
    for name, field in spec["fields"].items():
        t = field["type"]
        shape = {"description": field["help"], "examples": [field["example"]]}
        if t in ("list", "images"):
            shape.update(
                type="array",
                items={"type": "string", "minLength": 1},
                maxItems=10 if t == "images" else 100,
            )
        elif t in ("number", "integer"):
            shape.update(
                type=t,
                minimum=1 if name == "capacity" else 0,
                maximum=99999999.99 if t == "number" else 2147483647,
            )
        elif t == "boolean":
            shape["type"] = t
        else:
            shape["type"] = "string"
            if field["max"]:
                shape["maxLength"] = field["max"]
            if field["required"]:
                shape["minLength"] = 1
        if name == "price":
            shape["multipleOf"] = 0.01
        if name == "slug":
            shape["pattern"] = "^[a-z0-9]+(?:[-_][a-z0-9]+)*$"
        if t == "datetime":
            shape["format"] = "date-time"
        if field["choices"]:
            shape["enum"] = field["choices"]
        props[name] = shape
    row = {
        "type": "object",
        "additionalProperties": False,
        "properties": props,
        "required": ["slug"],
    }
    if kind == "settings":
        row["if"] = {
            "properties": {"slug": {"enum": ["logo", "share", "avatar", "favicon"]}}
        }
        row["else"] = {"required": ["body"]}
    return {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "title": kind + " import",
        "description": spec["instructions"],
        "type": "object",
        "additionalProperties": False,
        "required": ["schema_version", "operation", "section", "records"],
        "properties": {
            "schema_version": {"const": "1.0"},
            "section": {"const": kind},
            "operation": {"enum": ["create", "skip", "update"]},
            "records": {
                "type": "array",
                "minItems": 1,
                "maxItems": COUNT,
                "items": row,
            },
        },
        "if": {"properties": {"operation": {"enum": ["create", "skip"]}}},
        "then": {
            "properties": {
                "records": {
                    "items": {
                        "required": [
                            name for name, f in spec["fields"].items() if f["required"]
                        ]
                    }
                }
            }
        },
        "examples": [spec["example"]],
        "else": {"properties": {"records": {"items": {"minProperties": 2}}}},
    }
