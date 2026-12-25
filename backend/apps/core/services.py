from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils.timezone import now
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.accounts.tasks import deliver
from config.jobs import dispatch

from .models import Application, Entry, Registration, live
from .serializers import Join


@transaction.atomic
def reserve(u, id, cancel):
    event = get_object_or_404(
        live().select_for_update(), kind="events", pk=id, sample=False, starts__gt=now()
    )
    seats = Registration.objects.filter(event=event)
    if cancel:
        seats.filter(user=u).delete()
    elif seats.count() >= event.capacity:
        raise ValidationError("This event is full.")
    else:
        Registration.objects.get_or_create(user=u, event=event)
    return {"ok": True}


def profile(user):
    return {
        k: getattr(user, k)
        for k in ["id", "name", "bio", "consent", "approved", "age", "email", "role"]
    } | {"totp": bool(user.factor)}


def account(u):
    return profile(u) | {
        "application": Join(Application.objects.filter(user=u).first()).data
        if hasattr(u, "application")
        else None,
        "events": list(
            Entry.objects.filter(registration__user=u).values(
                "id", "title", "slug", "starts"
            )
        ),
    }


@transaction.atomic
def review(obj, status):
    if status not in ["Approved", "Rejected", "Pending"]:
        raise ValidationError("Check status.")
    obj.status = status
    obj.save()
    transaction.on_commit(
        lambda: dispatch(
            deliver,
            obj.user.email,
            "Membership update",
            "Application status is " + status + ".",
        )
    )


def allowed(u, section):
    if not u.staff:
        raise PermissionDenied()
    if section == "staff" and u.role != "owner":
        raise PermissionDenied()
    if section in [
        "members",
        "applications",
        "messages",
        "settings",
        "navigation",
        "social",
        "seo",
        "audit",
        "registrations",
        "athletes",
    ] and u.role not in ["owner", "admin"]:
        raise PermissionDenied()
