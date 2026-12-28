from datetime import timedelta

import pytest
from django.core.cache import cache
from django.utils.timezone import now
from rest_framework.test import APIClient

from apps.accounts.models import Challenge
from apps.accounts.test_auth import account, code

from .devices import cookie
from .models import TrustedDevice
from .test_hub import auth, base

pytestmark = pytest.mark.django_db(transaction=True)


def test_remembered_devices():
    user = account()
    creds = dict(email=user.email, password="test-only-long-passphrase")
    a, b = APIClient(), APIClient()

    def login(c, trust=False):
        cache.clear()
        assert c.post(auth + "login/", creds).json()["next"] == (
            "account" if trust else "verify-otp"
        )
        if trust:
            assert not Challenge.objects.filter(purpose="hub").exists()

    def remember(c):
        login(c)
        assert (
            c.post(
                auth + "verify/", dict(code=code(), remember=True), format="json"
            ).status_code
            == 200
        )
        token = c.cookies[cookie(user)]
        assert (
            token["httponly"]
            and token["samesite"] == "Strict"
            and token["max-age"] > 86400
        )
        assert not TrustedDevice.objects.filter(digest=token.value).exists()
        assert c.post(auth + "logout/").status_code == 200
        assert c.get(base + "summary/").status_code == 403
        login(c, True)

    remember(a)
    restart = APIClient()
    restart.cookies[cookie(user)] = a.cookies[cookie(user)].value
    login(restart, True)
    remember(b)
    assert b.post(auth + "devices/", [], format="json").status_code == 400
    records = b.get(auth + "devices/").json()
    assert len(records) == 2
    other = next(d for d in records if not d["current"])
    assert b.post(auth + "devices/", {"id": other["id"]}).status_code == 200
    assert restart.get(base + "summary/").status_code == 403
    login(a)
    assert a.post(auth + "verify/", dict(code=code())).status_code == 200
    a.post(auth + "logout/")
    login(a)
    TrustedDevice.objects.update(expires=now() - timedelta(days=1))
    assert b.get(base + "summary/").status_code == 403
    login(b)
    remember(a)
    assert (
        a.post(
            auth + "password/",
            dict(password=creds["password"], new_password="new-long-test-passphrase"),
        ).status_code
        == 200
    )
    creds["password"] = "new-long-test-passphrase"
    a.post(auth + "logout/")
    login(a)


def test_cohort(django_assert_max_num_queries):
    from uuid import uuid4

    from .analytics import report
    from .coach import context
    from .guidance import intent
    from .journal import DAY, check, save, today
    from .models import Record, User

    accounts = []
    end = today() - DAY * today().weekday() - DAY
    start = end - 13 * DAY
    for i in range(12):
        user = User.objects.create(
            email=f"synthetic{i}@example.invalid", name=f"Test {i}", age=17 + i
        )

        def record(kind, data, day=start, parent=None, user=user):
            return save(
                user,
                check(
                    dict(
                        kind=kind,
                        data=data,
                        day=str(day),
                        id=uuid4(),
                        version=0,
                        parent=parent,
                    )
                ),
            )

        level = ["Totally Beginner", "Beginner", "Intermediate", "Advanced"][i % 4]
        goal = [
            "Strength",
            "Skill",
            "Build muscle",
            "Weight loss",
            "Weight gain",
            "Fitness",
        ][i % 6]
        frequency = [1, 3, 5, 7][i % 4]
        profile = dict(level=level, goals=[])
        if i:
            profile.update(
                goals=[dict(name=goal, priority="High")],
                frequency=frequency,
                equipment=f"Rings {i}",
                protein=90,
                water=2000,
                diet="Vegetarian",
                ai=True,
            )
        record("profile", profile)
        schedule = [
            dict(name="Row", weekday=d, sets=3, reps=8, alternative="Band row")
            for d in range(frequency)
        ]
        plan = record(
            "plan",
            dict(name=f"Pull {i}", schedule=schedule, status="Active", end=str(end)),
        )
        record(
            "plan",
            dict(plan.data, name="Archive", status="Completed", end=str(start - DAY)),
            start - 28 * DAY,
        )
        hold = record(
            "skill",
            dict(name="Planche", stage="Lean", mode="Static", ladder="Lean\nTuck"),
        )
        dynamic = record("skill", dict(name="Muscle up", stage="Band", mode="Dynamic"))
        for offset, n in [(0, 6), (2, 8), (7, 10)]:
            day = start + DAY * offset
            record(
                "practice",
                dict(
                    stage="Lean",
                    seconds=n,
                    total=2 * n,
                    sets=2,
                    attempts=3,
                    quality="Controlled",
                ),
                day,
                hold.pk,
            )
            record(
                "practice",
                dict(stage="Band", reps=n, quality="Developing"),
                day,
                dynamic.pk,
            )
            record("body", dict(kg=60 + i + n / 2), day)
            record(
                "meal",
                dict(name=f"Meal {i}", protein=20 + i, water=500, time="13:30"),
                day,
            )
        for offset, state in [
            (0, "Completed"),
            (7, "Completed"),
            (1, "Partial"),
            (2, "Skipped"),
        ]:
            if offset % 7 < frequency:
                record(
                    "workout",
                    dict(
                        name="Row day",
                        minutes=30,
                        exercises=[
                            dict(
                                name="Row",
                                status=state,
                                sets=3,
                                reps=5 + offset,
                                category="Pull",
                            )
                        ],
                    ),
                    start + DAY * offset,
                    plan.pk,
                )
        record(
            "workout",
            dict(
                name="Custom",
                minutes=15,
                exercises=[
                    dict(name="Squat", actual="Lunge", status="Replaced", reps=10),
                    dict(name="Plank", status="Completed", seconds=25),
                ],
            ),
            end,
        )
        record("chat", dict(question=f"Test {i}"))
        with django_assert_max_num_queries(4):
            r = report(user, start, end)
        stats = r["programs"][0]
        assert (
            r["series"]["Progression · Planche · practice step on current ladder"][
                "current"
            ]
            == 1
        )
        assert stats["planned"] == frequency * 2
        assert stats["completed"] == 2 and stats["rate"] == round(100 / frequency, 1)
        assert stats["skipped"] == stats["partial"] == int(frequency > 1)
        assert stats["hours"] == (1.5 if frequency > 1 else 1)
        assert r["counts"]["Training hours"] == stats["hours"] + 0.25
        assert r["counts"]["Longest streak"] == (3 if frequency == 1 else 1)
        assert r["series"]["Exercise · Row · total reps"]["current"] == 36
        assert r["series"]["Exercise · Lunge · reps"]["best"] == 10
        assert r["series"]["Body · kg"]["current"] == 65 + i
        assert sum(
            n for _, n in r["series"]["Monthly · workout sessions"]["points"]
        ) == 3 + int(frequency > 1)
        assert r["weeklySkills"][str(hold.pk)][str(start)]["total seconds"] == 28
        assert r["weeklySkills"][str(hold.pk)][str(start)]["attempts"] == 6
        assert (
            r["series"]["Weekly skill · Muscle up · Band · best reps"]["current"] == 10
        )
        assert report(user, end, end)["counts"]["Sessions"] == 1
        assert len(report(user, start - 28 * DAY, end)["programs"]) == 2
        if i:
            assert (
                context(user, "Create a diet plan")["foodPreferences"]["diet"]
                == "Vegetarian"
            )
            assert (
                context(user, "Create a workout")["training"]["equipment"]
                == f"Rings {i}"
            )
        accounts.append((user, plan))
    user, plan = accounts[0]
    other, foreign = accounts[1]
    from .journal import pack

    client = APIClient()
    cache.clear()
    password = uuid4().hex
    user.set_password(password)
    user.save()
    assert (
        client.post(
            auth + "login/", dict(email=user.email, password=password)
        ).status_code
        == 200
    )
    assert client.post(auth + "verify/", dict(code=code())).status_code == 200
    assert client.get(base + "summary/").status_code == 200
    assert client.get(base + "summary/?owner=" + str(other.pk)).status_code == 403
    assert client.post(base + "save/", pack(foreign), format="json").status_code == 400
    assert client.get(base + "chat/").json()[0]["data"]["question"] == "Test 0"
    assert {
        x["data"]["name"] for x in client.get(base + "history/?kind=meal").json()
    } == {"Meal 0"}
    assert client.get("/api/v1/admin/overview/").status_code == 403
    data = pack(plan)
    data["data"] = dict(
        plan.data, end=str(today() + 14 * DAY), schedule=[dict(name="New", weekday=0)]
    )
    assert client.post(base + "save/", data, format="json").status_code == 200
    before = client.get(base + f"splits/?start={start}&end={start}").json()
    assert before[str(plan.pk)][0]["name"] == "Row"
    assert (
        Record.objects.filter(parent=plan, kind="workout")
        .first()
        .data["prescribed"][0]["reps"]
        == 8
    )
    assert intent("Write me a Python program") == "unrelated"
    assert intent("How do I balance university with calisthenics?") == "lifestyle"
    assert intent("Make it harder", "Pull workout") == "indirect"
    assert intent("What should I train today?") == "direct"
