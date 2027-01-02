import re
from urllib.parse import urlsplit

import nh3
from django.conf import settings
from rest_framework import serializers as s

from apps.media_library.delivery import delivery_url

from .models import Entry, Media, Message
from .routes import BUILT_IN, RESERVED


class Asset(s.ModelSerializer):
    def to_representation(self, instance):
        if (
            getattr(settings, "RENDER_PUBLIC", False) and not self.context.get("admin")
        ) or (instance.file and instance.file.name.startswith("loops/")):
            for field in ("file", "small"):
                self.fields[field].use_url = False
            data = super().to_representation(instance)
            for field in ("file", "small"):
                data[field] = delivery_url(instance, field)
            return data
        return super().to_representation(instance)

    zoom = s.FloatField(min_value=1, max_value=4, required=False)

    def validate(self, attrs):
        zoom = attrs.get("zoom", getattr(self.instance, "zoom", 1))
        fit = attrs.get("fit", getattr(self.instance, "fit", "auto"))
        if not 1 <= zoom <= 4 or (fit != "cover" and zoom != 1):
            raise s.ValidationError(
                {"zoom": "Choose Fill frame to zoom from 1× to 4×."}
            )
        return attrs

    x = s.IntegerField(min_value=0, max_value=100, required=False)
    y = s.IntegerField(min_value=0, max_value=100, required=False)

    class Meta:
        model = Media
        fields = [
            "id",
            "file",
            "small",
            "alt",
            "description",
            "category",
            "slot",
            "hidden",
            "status",
            "fit",
            "zoom",
            "x",
            "y",
        ]
        read_only_fields = ["file", "small", "slot", "status"]


class Content(s.ModelSerializer):
    def get_fields(self):
        fields = super().get_fields()
        if self.context.get("summary"):
            fields.pop("guide")
        return fields

    has_guide = s.BooleanField(read_only=True)

    slide_order = s.ListField(child=s.UUIDField(), required=False, max_length=100)
    image_data = Asset(source="image", read_only=True)
    extra_data = Asset(source="extras", many=True, read_only=True)
    video_data = Asset(source="video", read_only=True)
    has_pdf = s.BooleanField(read_only=True)
    reel = s.CharField(write_only=True, required=False, allow_blank=True)

    class Meta:
        model = Entry
        fields = [
            "id",
            "kind",
            "slug",
            "title",
            "body",
            "category",
            "details",
            "steps",
            "link",
            "image",
            "extras",
            "original",
            "position",
            "sample",
            "featured",
            "published",
            "deleted",
            "starts",
            "capacity",
            "location",
            "price",
            "show_price",
            "slide_order",
            "image_data",
            "extra_data",
            "reel",
            "shortcode",
            "instagram",
            "facebook",
            "whatsapp",
            "available",
            "video",
            "video_data",
            "has_pdf",
            "has_guide",
            "guide",
        ]
        read_only_fields = ["original", "shortcode"]

    def validate(self, data):
        def get(k):
            return data.get(k, getattr(self.instance, k, None))

        kind = get("kind")
        if self.instance and kind != self.instance.kind:
            raise s.ValidationError("Cannot change type.")
        if "slide_order" in data:
            ids = [str(value) for value in data["slide_order"]]
            if ids and (
                kind != "homepage" or get("slug") != "hero" or len(ids) != len(set(ids))
            ):
                raise s.ValidationError("Use unique slide IDs for the homepage hero.")
            if ids:
                photos = data.get("extras")
                if photos is None:
                    photos = self.instance.extras.all() if self.instance else []
                valid = {str(a.pk) for a in [get("image"), get("video"), *photos] if a}
                if not set(ids) <= valid:
                    raise s.ValidationError("Order only selected slides.")
            data["slide_order"] = ids
        if kind == "pages":
            slug = get("slug")
            if not slug or slug in RESERVED or slug != slug.lower():
                raise s.ValidationError(
                    "Use a lowercase page slug outside reserved system paths."
                )
            if (
                self.instance
                and self.instance.slug in BUILT_IN
                and slug != self.instance.slug
            ):
                raise s.ValidationError(
                    "Built-in page paths are fixed. Edit the title instead."
                )
        if get("link"):
            url = get("link")
            try:
                parsed = urlsplit(url)
            except ValueError as exc:
                raise s.ValidationError("Invalid address.") from exc
            if not (
                re.fullmatch(r"/(?!/)[\w/-]*", url)
                or (
                    parsed.scheme == "https"
                    and url.startswith("https://")
                    and parsed.hostname
                    and not re.search(r"[\s\\]", url)
                )
            ):
                raise s.ValidationError("Use a local path or HTTPS address.")
        if kind in ["navigation", "social"] and not get("link"):
            raise s.ValidationError("Add a destination.")
        from .validation import validate_entry

        if get("price") is not None and get("price") < 0:
            raise s.ValidationError("Price cannot be negative.")
        if kind == "events" and (not get("starts") or not get("capacity")):
            raise s.ValidationError("Set the start time and capacity.")
        if get("location") and get("location").kind != "locations":
            raise s.ValidationError("Choose a training location.")
        if (
            kind == "events"
            and self.instance
            and get("capacity") < self.instance.registration_set.count()
        ):
            raise s.ValidationError("Capacity below registrations.")
        if kind:
            for a in [get("image"), *data.get("extras", [])]:
                if a and (a.status != "ready" or not a.file.name.endswith(".webp")):
                    raise s.ValidationError("Choose a processed image.")
        for k in ["title", "body", "steps", "details"]:
            if k in data:
                import html

                data[k] = html.unescape(nh3.clean(data[k], tags=set()))
        validate_entry(
            kind,
            data,
            get,
            self.instance,
            partial_profile=self.context.get("partial_profile", False),
        )
        if not get("title"):
            raise s.ValidationError("Title required.")
        return data

    def to_representation(self, instance):
        out = super().to_representation(instance)
        if not self.context.get("admin"):
            if not instance.show_price:
                out["price"] = None
            for k in ["image", "extras", "original"]:
                out.pop(k)

            def visible(asset):
                return asset and not asset["hidden"] and asset["status"] == "ready"

            out.pop("video", None)
            if not visible(out["video_data"]):
                out["video_data"] = None
            if not visible(out["image_data"]):
                out["image_data"] = None
            out["extra_data"] = list(filter(visible, out["extra_data"]))
        if (
            instance.kind == "homepage"
            and instance.slug == "hero"
            and out["slide_order"]
        ):
            visible_ids = {
                str(a["id"])
                for a in [out["image_data"], out["video_data"], *out["extra_data"]]
                if a
            }
            out["slide_order"] = [
                key for key in out["slide_order"] if key in visible_ids
            ]
        else:
            out.pop("slide_order", None)
        return out


class Contact(s.ModelSerializer):
    class Meta:
        model = Message
        fields = ["id", "name", "email", "body", "created"]
