import calendar
import json
from contextvars import ContextVar
from datetime import date, timedelta

from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework.exceptions import ValidationError

from apps.accounts.models import User
from apps.core.models import live

from .calendar import resting
from .models import Record
from .schema import Envelope, schemas

DAY = timedelta(days=1)
training_zone = ContextVar("training_zone", default="Asia/Karachi")


def today():
    from zoneinfo import ZoneInfo

    from django.utils.timezone import now

    return now().astimezone(ZoneInfo(training_zone.get())).date()


def end_date(start, months):
    month = start.month - 1 + months
    year = start.year + month // 12
    m = month % 12 + 1
    last = calendar.monthrange(year, m)[1]
    return date(year, m, min(start.day, last)) - (
        DAY if start.day <= last else timedelta()
    )


def between(day, plan):
    return plan.day <= day <= date.fromisoformat(plan.data["end"]) and not any(
        str(day) >= p[0] and (len(p) == 1 or str(day) < p[1])
        for p in plan.data.get("breaks", [])
    )


def pack(row):
    return dict(
        id=row.pk,
        kind=row.kind,
        day=row.day,
        source=row.source_id,
        parent=row.parent_id,
        data=row.data,
        version=row.version,
        created=row.created,
    )


def parse(cls, data):
    form = cls(data=data)
    form.is_valid(raise_exception=True)
    return form.validated_data


def check(raw):
    item = parse(Envelope, raw)
    data = parse(schemas[item["kind"]], item["data"])
    for key in ("end", "deadline"):
        if key in data:
            data[key] = str(data[key])
    for goal in data.get("goals", []):
        if "deadline" in goal:
            goal["deadline"] = str(goal["deadline"])
    try:
        json.dumps(data, allow_nan=False)
    except ValueError:
        raise ValidationError("Enter finite numbers.") from None
    item["data"] = data
    return item


@transaction.atomic
def save(user, item):
    if item["kind"] in ("plan", "workout", "skill"):
        User.objects.select_for_update().get(pk=user.pk)
    rows = Record.objects.filter(owner=user)
    row = rows.select_for_update().filter(pk=item["id"]).first()
    k = item["kind"]
    day = item["day"]
    d = item["data"]
    if row and not item["version"]:
        if row.kind != k:
            raise ValidationError("Use a new record ID.")
        return row
    if (row and (row.version != item["version"] or row.kind != k)) or (
        not row and item["version"]
    ):
        raise ValidationError("This entry has changed. Reload before editing.")
    if k != "plan" and day > today():
        raise ValidationError("Use today or an earlier date.")
    if day.year < 1900 or day.year > 2200:
        raise ValidationError("Check the date.")
    parent = item.get("parent")
    source = item.get("source")
    if row and (parent != row.parent_id or source != row.source_id):
        raise ValidationError("Cannot relink an existing record.")
    if source and not row:
        get_object_or_404(
            live(),
            pk=source,
            kind={"plan": "programs", "skill": "skills"}.get(k, "invalid"),
        )
    if parent or k == "practice":
        linked = get_object_or_404(
            rows,
            pk=parent,
            kind={"workout": "plan", "practice": "skill"}.get(k, "invalid"),
        )
        if k == "workout" and not linked.day <= day <= date.fromisoformat(
            linked.data["end"]
        ):
            raise ValidationError("Outside the program dates.")
    if k == "workout" and row and day != row.day:
        raise ValidationError("Workout dates cannot be moved.")
    if k == "workout" and not parent and not d["rest"]:
        d["custom"] = True
    if row and k in ("skill", "plan") and "rests" in row.data:
        d["rests"] = row.data["rests"]
    if k == "skill":
        if not row or row.data["name"].casefold() != d["name"].casefold():
            duplicate = Q(data__name__iexact=d["name"])
            if source and not row:
                duplicate |= Q(source_id=source)
            if rows.filter(duplicate, kind="skill").exclude(pk=item["id"]).exists():
                raise ValidationError(
                    "You already track this skill. Open it to log practice."
                )
        changes = row.data.get("changes", []) if row else []
        if row and d["stage"] != row.data["stage"]:
            changes.append([str(today()), row.data["stage"], d["stage"]])
        d["changes"] = changes
    if k == "workout" and parent:
        if row:
            if "prescribed" in row.data:
                d["prescribed"] = row.data["prescribed"]
        else:
            old = (
                rows.filter(kind="split", parent=linked, day__gt=day)
                .order_by("day")
                .first()
            )
            d["prescribed"] = (
                [
                    x
                    for x in (old or linked).data["schedule"]
                    if x["weekday"] == day.weekday()
                ]
                if between(day, linked) and not resting(linked.data, day)
                else []
            )
    if k == "plan":
        if (
            d["end"] < str(day)
            or date.fromisoformat(d["end"]).year > 2200
            or (date.fromisoformat(d["end"]) - day).days > 3652
        ):
            raise ValidationError("Check your end date.")
        pauses = []
        if row:
            if day != row.day or d["end"] < row.data["end"]:
                raise ValidationError("Only extensions are supported.")
            pauses = row.data.get("breaks", [])
            if day < today() and row.data["schedule"] != d["schedule"]:
                rows.get_or_create(
                    kind="split",
                    parent=row,
                    day=today(),
                    defaults={
                        "owner": user,
                        "data": {"schedule": row.data["schedule"]},
                    },
                )

            # Freeze elapsed training days when a member edits their weekly split.
            past = row.data.get("past_days", {})
            weekdays = {x["weekday"] for x in row.data["schedule"]}
            cursor = day
            stop = min(today(), date.fromisoformat(row.data["end"]) + DAY)
            while cursor < stop:
                past.setdefault(str(cursor), cursor.weekday() in weekdays)
                cursor += DAY
            d["past_days"] = past
            if row.data["status"] == "Active" and d["status"] != "Active":
                # Closing a plan after logging today must keep the session in its denominator.
                logged_today = rows.filter(
                    kind="workout", parent=row, day=today()
                ).exists()
                pauses.append([str(today() + DAY if logged_today else today())])
            elif d["status"] == "Active" and pauses and len(pauses[-1]) == 1:
                if pauses[-1][0] >= str(today()):
                    pauses.pop()
                else:
                    pauses[-1].append(str(today()))
        elif d["status"] != "Active":
            pauses = [[str(today())]]
        d["breaks"] = pauses
    if row:
        if k == "chat":
            raise ValidationError("Start a new message.")
        if k == "practice":
            Record.objects.create(
                owner=user,
                kind="revision",
                parent=row,
                day=row.day,
                data=row.data,
                version=row.version,
            )
        row.version += 1
    else:
        row = Record(
            owner=user, kind=k, id=item["id"], parent_id=parent, source_id=source
        )
    row.data = d
    row.day = day
    row.save(force_insert=not item["version"])
    return row
