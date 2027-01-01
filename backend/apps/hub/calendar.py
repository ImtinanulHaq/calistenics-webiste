"""Date-effective exceptions to the source schedule. Rules never rewrite a log."""

from datetime import timedelta

from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import serializers as s

from apps.accounts.models import User

from .models import Record


def resting(data, day):
    stamp = str(day)
    for rule in reversed(data.get("rests", [])):
        if rule["start"] <= stamp and (
            stamp <= rule["end"] if "end" in rule else day.weekday() == rule["weekday"]
        ):
            return rule["rest"]
    return False


class Change(s.Serializer):
    id = s.UUIDField()
    version = s.IntegerField(min_value=1)
    day = s.DateField()
    scope = s.ChoiceField(choices=["date", "week", "weekly"])
    rest = s.BooleanField()


@transaction.atomic
def change_rest(user, payload, current):
    form = Change(data=payload)
    form.is_valid(raise_exception=True)
    d = form.validated_data
    User.objects.select_for_update().get(pk=user.pk)
    row = get_object_or_404(
        Record.objects.select_for_update(),
        owner=user,
        pk=d["id"],
        kind__in=["plan", "skill"],
    )
    if row.version != d["version"]:
        raise s.ValidationError("Schedule changed. Refresh before editing.")
    day = d["day"]
    if (
        day < max(current, row.day)
        or day.year > 2200
        or (row.kind == "plan" and str(day) > row.data["end"])
    ):
        raise s.ValidationError("Choose today or a future date within the schedule.")
    rule = dict(start=str(day), rest=d["rest"])
    if d["scope"] == "weekly":
        rule["weekday"] = day.weekday()
    else:
        rule["end"] = str(
            day + timedelta(days=6 - day.weekday() if d["scope"] == "week" else 0)
        )
    rules = row.data.setdefault("rests", [])
    if not rules or rules[-1] != rule:
        rules.append(rule)
    row.version += 1
    row.save(update_fields=["data", "version"])
    return {"version": row.version}
