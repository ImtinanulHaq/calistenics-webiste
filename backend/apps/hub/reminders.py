"""Only explicit, verified Hub settings can opt a member into scheduled email."""

import logging
import re
from datetime import datetime, time, timedelta, timezone
from smtplib import SMTPResponseException
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.mail import send_mail
from django.core.validators import validate_email
from django.db import transaction
from django.utils import timezone as clock
from rest_framework import serializers as s

from apps.accounts.models import User
from config.brevo import RateLimited

from .calendar import resting
from .journal import between
from .models import ReminderDelivery, ReminderPreference

DAY = timedelta(days=1)
UTC = timezone.utc


def due(day, at, zone):
    # First occurrence of a repeated minute. During a spring gap use the
    # first representable local minute after the gap.
    wall = datetime.combine(day, at)
    while wall.date() == day:
        instant = wall.replace(tzinfo=zone, fold=0).astimezone(UTC)
        if instant.astimezone(zone).replace(tzinfo=None) == wall:
            return instant
        wall += timedelta(minutes=1)
    return wall.replace(tzinfo=zone).astimezone(UTC)


def describe(user, p):
    return dict(
        enabled=bool(p.enabled and p.opted_in and p.recipient == user.email),
        time=p.send_at.strftime("%H:%M"),
        zone=p.zone,
        details=p.details,
        revision=p.revision,
    )


@transaction.atomic
def configure(user, body):
    user = User.objects.select_for_update().get(pk=user.pk, role="member", active=True)
    p, _ = ReminderPreference.objects.select_for_update().get_or_create(owner=user)
    if body.get("enabled") is False:
        p.enabled = False
        p.opted_in = p.next_check = None
        p.recipient = ""
    else:
        if type(body.get("revision")) is not int or body["revision"] != p.revision:
            raise s.ValidationError("Settings changed. Refresh before saving.")
        if set(body) - {"revision", "zone", "time", "details", "enabled"} or (
            "enabled" in body and body["enabled"] is not True
        ):
            raise s.ValidationError("Choose an explicit email preference.")
        zone = body.get("zone", p.zone)
        at = body.get("time", p.send_at.strftime("%H:%M"))
        details = body.get("details", p.details)
        if (
            not isinstance(zone, str)
            or len(zone) > 64
            or not isinstance(details, bool)
            or not isinstance(at, str)
            or not re.fullmatch(r"(?:[01][0-9]|2[0-3]):[0-5][0-9]", at)
        ):
            raise s.ValidationError(
                "Check the reminder time, time zone and email preference."
            )
        try:
            tz = ZoneInfo(zone)
        except (ValueError, ZoneInfoNotFoundError):
            raise s.ValidationError("Select a valid time zone.") from None
        now = clock.now()
        p.send_at = time.fromisoformat(at)
        p.zone = zone
        p.details = details
        if body.get("enabled") is True:
            s.EmailField().run_validation(user.email)
            p.enabled = True
            p.opted_in = now
            p.recipient = user.email
        if p.enabled and p.recipient != user.email:
            p.enabled = False
            p.opted_in = p.next_check = None
            p.recipient = ""
        if p.enabled:
            day = now.astimezone(tz).date()
            scheduled = due(day, p.send_at, tz)
            p.next_check = (
                scheduled
                if scheduled + timedelta(minutes=1) > now
                else due(day + DAY, p.send_at, tz)
            )
    p.revision += 1
    p.save()
    return describe(user, p)


def eligible(user, p, now, *, claimed=False):
    if (
        not p.enabled
        or not p.opted_in
        or p.recipient != user.email
        or not user.active
        or user.role != "member"
    ):
        return None
    try:
        validate_email(user.email)
    except ValidationError:
        return None
    tz = ZoneInfo(p.zone)
    day = now.astimezone(tz).date()
    if (not claimed and (not p.next_check or p.next_check > now)) or now < due(
        day, p.send_at, tz
    ):
        return None
    # Conservative account-wide policy. Even partial, pending or skipped logs
    # count as recorded. Never nudge someone who already logged a session.
    rows = user.record_set
    if rows.filter(kind="workout", day=day).exists():
        return None
    for plan in rows.filter(
        kind="plan", day__lte=day, data__end__gte=str(day), data__status="Active"
    ).order_by("created", "pk"):
        if not between(day, plan) or resting(plan.data, day):
            continue
        moves = [
            x["name"] for x in plan.data["schedule"] if x["weekday"] == day.weekday()
        ]
        if moves:
            return day, plan.data["name"], moves
    return None


def message(user, details, session):
    day, program, moves = session
    origin = settings.CSRF_TRUSTED_ORIGINS[0].rstrip("/")
    lines = [
        f"Hello {user.name},",
        "",
        "We noticed that you haven't recorded today's scheduled workout yet.",
        "",
        f"Date: {day:%A, %d %B %Y}",
    ]
    if details:
        lines.extend(["Scheduled workout: " + ", ".join(moves), "Program: " + program])
    lines.extend(
        [
            "",
            "If you completed your training but haven't logged it yet, you can update your workout in the Performance Hub.",
            "",
            "Stay consistent. Every session contributes to your progress.",
            "",
            f"Open Performance Hub: {origin}/performance-hub/",
            "",
            "You can turn these emails off in Performance Hub → Settings.",
            "",
            "The Cali Crew Team",
        ]
    )
    return "\n".join(lines)


def locked(owner):
    user = (
        User.objects.select_for_update()
        .filter(pk=owner, role="member", active=True)
        .first()
    )
    pref = (
        ReminderPreference.objects.select_for_update()
        .filter(owner_id=owner, enabled=True, opted_in__isnull=False)
        .first()
        if user
        else None
    )
    return user, pref


def advance(pref, now):
    tz = ZoneInfo(pref.zone)
    local = now.astimezone(tz).date()
    slot = due(local, pref.send_at, tz)
    pref.next_check = slot if now < slot else due(local + DAY, pref.send_at, tz)
    pref.save(update_fields=["next_check"])


def deliver(owner):
    # Commit a unique claim before provider I/O. If a process dies in flight,
    # leave the claim unresolved rather than risking a second delivery.
    with transaction.atomic():
        user, p = locked(owner)
        now = clock.now()
        if not p or not p.next_check or p.next_check > now:
            return
        session = eligible(user, p, now)
        if not session:
            advance(p, now)
            return
        delivery, created = ReminderDelivery.objects.get_or_create(
            owner=user, day=session[0], defaults={"outcome": "claimed"}
        )
        if not created and delivery.outcome not in ("retry", "cancelled"):
            advance(p, now)
            return
        # Move the queue cursor in the same commit as the claim.
        advance(p, now)
        delivery.outcome = "claimed"
        delivery.attempts.append({"at": now.isoformat(), "status": "claimed"})
        delivery.save()
        revision = p.revision
    with transaction.atomic():
        user, p = locked(owner)
        log = (
            ReminderDelivery.objects.select_for_update().filter(pk=delivery.pk).first()
        )
        if not log or log.outcome != "claimed":
            return
        now = clock.now()
        current = (
            eligible(user, p, now, claimed=True)
            if p and p.revision == revision
            else None
        )
        outcome = "cancelled"
        if current and current[0] == log.day:
            try:
                count = send_mail(
                    "Your workout is still waiting — The Cali Crew",
                    message(user, p.details, current),
                    settings.DEFAULT_FROM_EMAIL,
                    [user.email],
                )
                outcome = "sent" if count == 1 else "failed"
            except (ConnectionRefusedError, SMTPResponseException, RateLimited) as exc:
                temporary = (
                    isinstance(exc, (ConnectionRefusedError, RateLimited))
                    or 400 <= exc.smtp_code < 500
                )
                outcome = "retry" if temporary and len(log.attempts) < 3 else "failed"
            except Exception:
                # A timeout after acceptance cannot safely be retried.
                outcome = "unknown"
        log.outcome = outcome
        log.attempts[-1]["status"] = outcome
        log.save()
        if p and p.revision == revision:
            if (
                outcome == "retry"
                and (now + timedelta(minutes=5)).astimezone(ZoneInfo(p.zone)).date()
                == log.day
            ):
                p.next_check = now + timedelta(minutes=5)
                p.save(update_fields=["next_check"])
            else:
                advance(p, now)
        return outcome


def run_due():
    candidates = (
        ReminderPreference.objects.filter(
            enabled=True,
            opted_in__isnull=False,
            next_check__lte=clock.now(),
            owner__active=True,
            owner__role="member",
        )
        .order_by("next_check")
        .values_list("owner_id", flat=True)[:100]
    )
    for owner in list(candidates):
        try:
            deliver(owner)
        except Exception as exc:
            logging.error("Workout reminder processing failed (%s)", type(exc).__name__)
