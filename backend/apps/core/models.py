import os
import uuid

from django.db import models

from apps.accounts.models import User


class Record(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    created = models.DateTimeField(auto_now_add=True)
    updated = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class Media(Record):
    file = models.FileField(blank=True)
    small = models.FileField(blank=True)
    # Private archive, oldest first. Never serialize raw uploads or their keys.
    originals = models.JSONField(default=list, editable=False)
    fit = models.CharField(
        max_length=7,
        choices=[
            ("auto", "Layout default"),
            ("contain", "Full image"),
            ("cover", "Fill frame"),
        ],
        default="auto",
    )
    zoom = models.FloatField(default=1)
    alt = models.CharField(max_length=200)
    description = models.CharField(max_length=600, blank=True)
    category = models.CharField(max_length=60, blank=True)
    slot = models.CharField(max_length=64, unique=True, null=True)
    hidden = models.BooleanField(default=False)
    status = models.CharField(max_length=20, default="processing")
    x = models.PositiveSmallIntegerField(default=50)
    y = models.PositiveSmallIntegerField(default=50)


KINDS = [
    "homepage",
    "pages",
    "skills",
    "movements",
    "programs",
    "events",
    "community",
    "athletes",
    "reels",
    "shop",
    "locations",
    "faq",
    "social",
    "navigation",
    "settings",
    "seo",
    "activities",
    "achievements",
]


class Entry(Record):
    kind = models.CharField(max_length=20, choices=[(k, k) for k in KINDS])
    slug = models.SlugField(max_length=100)
    title = models.CharField(max_length=150)
    body = models.TextField(blank=True, max_length=6000)
    guide = models.TextField(max_length=64000, null=True, blank=True)
    category = models.CharField(max_length=100, blank=True)
    details = models.TextField(blank=True, max_length=4000)
    steps = models.TextField(blank=True, max_length=4000)
    link = models.CharField(max_length=500, blank=True)
    shortcode = models.CharField(max_length=60, blank=True)
    image = models.ForeignKey(
        Media, on_delete=models.PROTECT, null=True, related_name="entries"
    )
    extras = models.ManyToManyField(Media, blank=True, related_name="additional")
    original = models.CharField(max_length=64, blank=True)
    position = models.PositiveIntegerField(default=0)
    sample = models.BooleanField(default=False)
    featured = models.BooleanField(default=False)
    published = models.BooleanField(default=False)
    deleted = models.BooleanField(default=False)
    starts = models.DateTimeField(null=True)
    capacity = models.PositiveIntegerField(null=True)
    location = models.ForeignKey("self", null=True, on_delete=models.PROTECT)
    price = models.DecimalField(max_digits=10, decimal_places=2, null=True)
    instagram = models.URLField(blank=True, max_length=500)
    facebook = models.URLField(blank=True, max_length=500)
    whatsapp = models.CharField(blank=True, max_length=20)
    available = models.BooleanField(default=False)
    video = models.ForeignKey(
        Media, on_delete=models.PROTECT, null=True, blank=True, related_name="videos"
    )
    show_price = models.BooleanField(default=False)
    slide_order = models.JSONField(default=list, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["kind", "slug"], name="unique_route")
        ]
        indexes = [models.Index(fields=["kind", "published", "deleted"])]
        ordering = ["position", "title"]


class ProgramPDF(models.Model):
    program = models.OneToOneField(Entry, on_delete=models.CASCADE, primary_key=True)
    data = models.BinaryField()


class Application(Record):
    user = models.OneToOneField(User, on_delete=models.CASCADE)
    name = models.CharField(max_length=100)
    age = models.PositiveSmallIntegerField()
    phone = models.CharField(max_length=24)
    area = models.CharField(max_length=100)
    level = models.CharField(
        max_length=24,
        choices=[(v, v) for v in ["Beginner", "Intermediate", "Advanced"]],
    )
    goals = models.CharField(max_length=1200)
    medical = models.BooleanField()
    consent = models.BooleanField()
    guardian = models.CharField(max_length=255, blank=True)
    status = models.CharField(max_length=12, default="Pending")


class Registration(Record):
    user = models.ForeignKey(User, on_delete=models.CASCADE)
    event = models.ForeignKey(Entry, on_delete=models.PROTECT)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["user", "event"], name="one_seat")
        ]


class Message(Record):
    user = models.ForeignKey(User, null=True, on_delete=models.CASCADE)
    name = models.CharField(max_length=100)
    email = models.EmailField()
    body = models.CharField(max_length=2000)


class Seed(models.Model):
    key = models.CharField(max_length=150, primary_key=True)


def live():
    return Entry.objects.filter(deleted=False, published=True, kind__in=KINDS)


def brand():
    values = dict(live().filter(kind="settings").values_list("slug", "body"))
    return {
        k: values.get(k) or os.getenv("BRAND_" + k.upper(), "")
        for k in [
            "name",
            "location",
            "tagline",
            "contact",
            "copyright",
            "whatsapp",
            "instagram",
            "facebook",
        ]
    }


class ImportBatch(Record):
    actor = models.ForeignKey(User, on_delete=models.SET_NULL, null=True)
    section = models.CharField(max_length=20)
    report = models.JSONField()
    changes = models.JSONField(default=list)
    reversed_at = models.DateTimeField(null=True)
