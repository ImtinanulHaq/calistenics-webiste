"""Small hand-calculated reference journals alongside the larger browser fixture."""

import pytest

from apps.accounts.models import User

from .analytics import overview, report
from .calendar import resting
from .coach import context
from .journal import DAY, today
from .models import Record
from .test_hub import base, create
from .test_hub import client as client

pytestmark = pytest.mark.django_db(transaction=True)
url = base + "report/"


def test_exercise_identity_substitution_and_boundaries(client):
    for age in (0, 29, 30):
        create(
            client,
            "workout",
            dict(
                name="Mixed",
                minutes=15,
                exercises=[
                    dict(name="Pull-ups", status="Completed", sets=2, reps=5, kg=3),
                    dict(name="PULL   UPS", status="Partial", sets=1, reps=2),
                    dict(
                        name="Dips",
                        status="Replaced",
                        actual="Wide pull-ups",
                        sets=2,
                        reps=4,
                    ),
                    dict(name="Squats", status="Skipped"),
                    dict(name="Push-ups", status="Pending"),
                ],
            ),
            day=str(today() - age * DAY),
        )
    create(client, "body", dict(kg=74), day=str(today() - 30 * DAY))
    create(client, "body", dict(kg=73))
    create(client, "meal", dict(name="Water", water=350, calories=0))
    data = client.get(url).json()
    assert data["frequency"] == [
        dict(key="pull ups", name="Pull-ups", sessions=2, sets=6, reps=24, volume=60),
        dict(key="wide pull ups", name="Wide pull-ups", sessions=2, sets=4, reps=16),
    ]
    assert data["comparison"]["Minutes"] == 30
    assert data["comparison"]["Peak · Exercise · Pull-ups · reps"] == 5
    assert data["comparison"]["Latest · Body · kg"] == 73
    previous = client.get(
        url, dict(section="compare", start=today() - 59 * DAY, end=today() - 30 * DAY)
    ).json()["comparison"]
    assert previous["Sessions · pull ups"] == 1
    assert previous["Latest · Body · kg"] == 74
    assert data["meals"][str(today())] == {"calories": 0, "water": 350}


def test_calendar_rests_and_streaks(client):
    member = User.objects.get(role="member")
    end = today()
    start = end - 7 * DAY
    plan = Record.objects.create(
        owner=member,
        kind="plan",
        day=start,
        data=dict(
            name="Pull",
            status="Active",
            end=str(end + 30 * DAY),
            schedule=[dict(weekday=i, name="Row") for i in range(7)],
            rests=[
                dict(start=str(start), weekday=start.weekday(), rest=True),
                dict(start=str(start + 2 * DAY), end=str(start + 2 * DAY), rest=True),
            ],
        ),
    )
    for offset in (1, 3, 4, 6):
        create(
            client,
            "workout",
            dict(name="Pull", exercises=[dict(name="Row", status="Completed")]),
            day=str(start + DAY * offset),
            parent=str(plan.pk),
        )
    data = report(member, start, end)
    assert data["counts"]["Scheduled"] == 5
    assert data["counts"]["Plan completion %"] == 80
    assert data["counts"]["Missed"] == 1
    assert data["counts"]["Longest streak"] == 3
    assert data["counts"]["Streak"] == overview(member.record_set.all())["streak"] == 1
    assert data["calendar"][str(end)] == ["Rest"]
    create(client, "profile", dict(level="Beginner", goals=[]))
    info = context(member, "What should I train in my next workout?")
    assert info["restToday"] == ["Pull"]
    assert str(end) not in info["schedule"]
    assert str(end + DAY) in info["schedule"]


def test_stage_history_rest_rules_and_isolation(client):
    day = today()
    tracks = [
        create(
            client,
            "skill",
            dict(
                name=name,
                mode="Static",
                ladder="Tuck\nAdvanced\nFull",
                stage="Advanced",
            ),
            day=str(day - 15 * DAY),
        )
        for name in ("Planche", "Lever")
    ]
    pk = tracks[0]["id"]
    for age, value in [(9, 10), (1, 12), (0, 14), (0, 16)]:
        create(
            client,
            "practice",
            dict(stage="Tuck", quality="Controlled", seconds=value, achieved=age == 1),
            day=str(day - age * DAY),
            parent=pk,
        )
    args = dict(section="progression", skill=pk)
    data = client.get(url, args).json()
    assert data["following"] == "Full"
    assert [s["achieved"] for s in data["stages"]] == [True, False, False]
    assert [s["selected"] for s in data["stages"]] == [False, True, False]
    series = data["series"]["Tuck · best hold (s)"]
    assert series["change"] == 60 and [x[1] for x in series["points"]] == [10, 12, 16]
    for unit in ["week", "month"]:
        graph = client.get(url, dict(args, bucket=unit)).json()
        assert graph["series"]["Tuck · best hold (s)"]["best"] == 16
    command = dict(id=pk, day=str(day), version=1, scope="weekly", rest=True)

    def save(**changes):
        return client.post(base + "rest/", {**command, **changes}, format="json")

    assert save(day=str(day - DAY)).status_code == 400
    assert save().status_code == 200
    assert save().status_code == 400
    assert (
        save(version=2, day=str(day + 7 * DAY), scope="date", rest=False).status_code
        == 200
    )
    updated = Record.objects.get(pk=pk)
    assert [resting(updated.data, day + i * DAY) for i in (0, 7, 14)] == [
        True,
        False,
        True,
    ]
    assert client.get(url, args).json()["calendar"][str(day)] == "Practiced on rest"
    assert client.get(url, dict(args, skill=tracks[1]["id"])).json()["calendar"] == {}
    other = User.objects.create(email="separate@local.test", name="Other")
    foreign = Record.objects.create(owner=other, kind="skill", day=day, data={})
    assert client.get(url, dict(args, skill=str(foreign.pk))).status_code == 404
    assert save(id=str(foreign.pk)).status_code == 404
    assert client.get(url, dict(args, bucket="bad")).status_code == 400


def test_practice_calendar_only_counts_planned_days(client):
    start = today() - 7 * DAY
    skill = create(
        client,
        "skill",
        dict(name="Muscle-up", mode="Dynamic", stage="Band"),
        day=str(start),
    )
    row = Record.objects.get(pk=skill["id"])
    row.data["rests"] = [
        dict(start=str(start), weekday=start.weekday(), rest=True),
        dict(start=str(start + DAY), end=str(start + DAY), rest=True),
    ]
    row.save()
    for offset in (0, 2, 3):
        create(
            client,
            "practice",
            dict(stage="Band", quality="Developing", reps=offset),
            day=str(start + offset * DAY),
            parent=skill["id"],
        )
    chart = client.get(url, dict(section="progression", skill=skill["id"])).json()
    assert chart["stages"] == []
    assert chart["scheduled"] == 5 and chart["fulfilled"] == 2
    assert list(chart["calendar"].values()).count("Missed") == 3
    assert chart["series"]["Band · best reps"]["change"] is None
