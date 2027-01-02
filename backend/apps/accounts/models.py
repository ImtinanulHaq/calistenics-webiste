import uuid

from django.contrib.auth.models import AbstractBaseUser, BaseUserManager
from django.db import models
from django.db.models.functions import Lower


class User(AbstractBaseUser):
    id = models.UUIDField(default=uuid.uuid4, primary_key=True)
    email = models.EmailField(unique=True)
    name = models.CharField(max_length=100)
    role = models.CharField(
        max_length=10,
        choices=[(v, v) for v in ("member", "editor", "admin", "owner")],
        default="member",
    )
    age = models.PositiveSmallIntegerField(null=True)
    guardian = models.CharField(max_length=255, blank=True)
    bio = models.TextField(blank=True)
    consent = models.BooleanField(default=False)
    approved = models.BooleanField(default=False)
    active = models.BooleanField(default=True)
    factor = models.TextField(blank=True)
    recovery = models.JSONField(default=list)
    last_step = models.BigIntegerField(default=0)
    version = models.UUIDField(default=uuid.uuid4)
    created = models.DateTimeField(auto_now_add=True)
    objects = BaseUserManager()
    USERNAME_FIELD = "email"

    @property
    def is_active(self):
        return self.active

    @property
    def staff(self):
        return self.role in {"editor", "admin", "owner"}

    def get_session_auth_hash(self):
        return self._get_session_auth_hash() + self.version.hex

    def revoke(self, *fields):
        self.version = uuid.uuid4()
        if self._state.adding:
            self.save(force_insert=True)
        else:
            self.save(update_fields=["version", *fields])

    class Meta:
        constraints = [models.UniqueConstraint(Lower("email"), name="unique_email")]


class Challenge(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4)
    email = models.EmailField(db_index=True)
    purpose = models.CharField(max_length=12)
    payload = models.JSONField(default=dict)
    digest = models.CharField(max_length=64, blank=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    created = models.DateTimeField(auto_now_add=True)
    verified = models.BooleanField(default=False)


class Audit(models.Model):
    actor = models.UUIDField(null=True)
    action = models.CharField(max_length=140)
    created = models.DateTimeField(auto_now_add=True)


class AdminDevice(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(User, on_delete=models.CASCADE)
    binding = models.CharField(max_length=64)
    digest = models.CharField(max_length=64, unique=True)
    label = models.CharField(max_length=60)
    last_used = models.DateTimeField(auto_now=True)
    expires = models.DateTimeField(db_index=True)
