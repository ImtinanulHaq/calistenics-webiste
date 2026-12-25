import re
from urllib.parse import urlsplit

import nh3
from rest_framework import serializers as s

from apps.reels.validation import shortcode

from .models import Application, Entry, Media, Message
from .routes import BUILT_IN, RESERVED


class Asset(s.ModelSerializer):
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
            "x",
            "y",
        ]
        read_only_fields = ["file", "small", "slot", "status"]


class Content(s.ModelSerializer):
    image_data = Asset(source="image", read_only=True)
    extra_data = Asset(source="extras", many=True, read_only=True)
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
            "image_data",
            "extra_data",
            "reel",
            "shortcode",
        ]
        read_only_fields = ["original", "shortcode"]

    def validate(self, data):
        def get(k):
            return data.get(k, getattr(self.instance, k, None))

        kind = get("kind")
        if self.instance and kind != self.instance.kind:
            raise s.ValidationError("Cannot change type.")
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
        if kind == "reels":
            data["link"] = ""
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
        if kind == "reels" and ("reel" in data or not self.instance):
            data["shortcode"] = shortcode(data.pop("reel", ""))
        if kind != "gallery":
            for a in [get("image"), *data.get("extras", [])]:
                if a and (a.status != "ready" or not a.file.name.endswith(".webp")):
                    raise s.ValidationError("Choose a processed image.")
        for k in ["title", "body", "steps", "details"]:
            if k in data:
                import html

                data[k] = html.unescape(nh3.clean(data[k], tags=set()))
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

            if not visible(out["image_data"]):
                out["image_data"] = None
            out["extra_data"] = list(filter(visible, out["extra_data"]))
        return out


class Join(s.ModelSerializer):
    age = s.IntegerField(min_value=13, max_value=120)
    phone = s.RegexField(r"^[+0-9 ()-]{7,24}$")

    class Meta:
        model = Application
        fields = [
            "id",
            "name",
            "age",
            "phone",
            "area",
            "level",
            "goals",
            "medical",
            "consent",
            "guardian",
            "status",
            "created",
        ]
        read_only_fields = ["status"]

    def validate(self, d):
        if (
            not d["medical"]
            or not d["consent"]
            or d["age"] != self.context["user"].age
            or (d["age"] < 18 and not d.get("guardian"))
        ):
            raise s.ValidationError("Check age and consent.")
        return d


class Contact(s.ModelSerializer):
    class Meta:
        model = Message
        fields = ["id", "name", "email", "body", "created"]
