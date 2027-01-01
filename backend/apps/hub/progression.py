"""Member-scoped skill history. A stage selection is not proof of achievement."""

from collections import defaultdict

from django.shortcuts import get_object_or_404
from rest_framework import serializers as s

from .analytics import trend
from .calendar import resting
from .journal import DAY, today


def progression(rows, args, start, end):
    pk = s.UUIDField().run_validation(args.get("skill"))
    unit = s.ChoiceField(choices=["day", "week", "month"]).run_validation(
        args.get("bucket", "day")
    )
    skill = get_object_or_404(rows, kind="skill", pk=pk)
    data = skill.data
    stages = {
        x.strip().casefold(): x.strip()
        for x in data.get("ladder", "").splitlines()
        if x.strip()
    }
    current = data["stage"]
    selected = {current.casefold()}
    for _, old, new in data.get("changes", []):
        selected.update((old.casefold(), new.casefold()))
    active = current.casefold()
    keys = list(stages)
    index = keys.index(active) if active in stages else -1
    series = defaultdict(dict)
    practiced, achieved, dates = set(), set(), set()
    for day, log in (
        rows.filter(kind="practice", parent=skill, day__lte=end)
        .order_by("day", "created")
        .values_list("day", "data")
        .iterator()
    ):
        stage = log["stage"].strip().casefold()
        practiced.add(stage)
        if log.get("achieved"):
            achieved.add(stage)
        if day < start:
            continue
        dates.add(day)
        first = (
            day.replace(day=1)
            if unit == "month"
            else day - DAY * day.weekday()
            if unit == "week"
            else day
        )
        stamp = str(max(first, start))
        for field, label in (
            ("seconds", "hold (s)"),
            ("reps", "reps"),
            ("success", "successful attempts"),
            ("sets", "sets"),
            ("total", "total hold (s)"),
            ("attempts", "attempts"),
        ):
            if field in log:
                values = series[f"{stages.get(stage, log['stage'])} · best {label}"]
                values[stamp] = max(values.get(stamp, 0), log[field])
    begins = min(
        (x["start"] for x in data.get("rests", []) if "weekday" in x), default=None
    )
    calendar = {}
    scheduled = fulfilled = 0
    current_day = today()
    day = start
    while day <= end:
        rest = resting(data, day)
        if begins and str(day) >= begins and day < current_day and not rest:
            scheduled += 1
            fulfilled += int(day in dates)
        if day in dates:
            calendar[str(day)] = "Practiced on rest" if rest else "Practiced"
        elif rest:
            calendar[str(day)] = "Rest"
        elif begins and str(day) >= begins:
            calendar[str(day)] = "Missed" if day < current_day else "Due"
        day += DAY
    return dict(
        current=current,
        following=stages[keys[index + 1]] if 0 <= index < len(keys) - 1 else None,
        stages=[
            dict(
                name=name,
                selected=k in selected,
                practiced=k in practiced,
                achieved=k in achieved,
            )
            for k, name in stages.items()
        ],
        series={
            name: trend([[day, value] for day, value in points.items()])
            for name, points in series.items()
        },
        calendar=calendar,
        scheduled=scheduled,
        fulfilled=fulfilled,
    )
