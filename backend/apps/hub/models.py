import uuid

from django.db import models

from apps.accounts.models import User
from apps.core.models import Entry


class Record(models.Model):
    """Private journal with typed payloads validated by schema.py."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    owner = models.ForeignKey(User, on_delete=models.CASCADE)
    kind = models.CharField(max_length=16)
    day = models.DateField()
    source = models.ForeignKey(Entry, null=True, on_delete=models.SET_NULL)
    parent = models.ForeignKey("self", null=True, on_delete=models.RESTRICT)
    data = models.JSONField()
    version = models.PositiveIntegerField(default=1)
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(fields=["owner", "kind", "day"]),
            models.Index(fields=["owner", "day"]),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["owner"],
                condition=models.Q(kind="profile"),
                name="one_hub_profile",
            ),
            models.UniqueConstraint(
                fields=["owner", "day", "parent"],
                condition=models.Q(kind="workout", parent__isnull=False),
                name="one_plan_day",
            ),
        ]


class TrustedDevice(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(User, on_delete=models.CASCADE)
    version = models.UUIDField()
    digest = models.CharField(max_length=64, unique=True)
    label = models.CharField(max_length=60)
    created = models.DateTimeField(auto_now_add=True)
    last_used = models.DateTimeField(auto_now=True)
    expires = models.DateTimeField(db_index=True)
