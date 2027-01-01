"""Synthetic local journal and browser checks, called by page_editor.py --hub only."""

import json
import os
import secrets
import subprocess
import time
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch
from zoneinfo import ZoneInfo

from apps.accounts.models import User
from apps.accounts.test_auth import code
from apps.core.models import Entry, Media
from apps.hub import reminders
from apps.hub.analytics import report
from apps.hub.coach import context, encode_context
from apps.hub.guidance import intent
from apps.hub.journal import DAY, today
from apps.hub.models import Record
from apps.hub.tasks import workout_reminders
from django.conf import settings
from django.core import mail
from django.db import connection
from django.test.utils import CaptureQueriesContext

questions = [
    "What did I train most frequently during the last 30 days?",
    "How has my Planche hold improved?",
    "What is my current training level?",
    "Which exercises do I perform most often?",
    "How consistent have I been over the last 90 days?",
    "What should I focus on in my next workout?",
    "How has my Front Lever progression changed?",
    "Am I following my current program consistently?",
    "What changes can you identify in my training compared with the previous month?",
    "Based on my recorded nutrition, what should I pay attention to?",
]


def populate(password):
    end = today()
    start = end - 729 * DAY
    people = []
    records = []
    for index, level in enumerate(
        ["Intermediate", "Advanced", "Beginner", "Incomplete"]
    ):
        user = User(
            email=f"athlete{index}@local.test",
            name="Synthetic " + level,
            age=23 + index,
        )
        user.set_password(password)
        user.save()
        people.append(user)
        if index == 3:
            continue
        history(records, user, index, level, start, end)
    Record.objects.bulk_create(records, batch_size=100)
    print(
        "Synthetic accounts",
        len(people),
        start,
        end,
        Counter(x.kind for x in records),
        flush=True,
    )
    return people


def history(records, user, index, level, start, end):
    origin = start if index < 2 else end - 89 * DAY
    days = [
        (end + DAY * i).weekday()
        for i in (
            [0, 2, 4, 5] if index == 0 else [0, 1, 3, 4, 6] if index == 1 else [0, 3]
        )
    ]

    def entry(kind, day, data, parent=None):
        row = Record(owner=user, kind=kind, day=day, data=data, parent=parent)
        records.append(row)
        return row

    entry(
        "profile",
        origin,
        {
            "level": level,
            "frequency": len(days),
            "goals": [{"name": level + " strength", "priority": "High"}],
            "ai": True,
            "sleep": 7 + index,
            "protein": 100 + index * 10,
        },
    )
    moves = [
        "Pull-ups",
        "Dips",
        "Squats",
        "Push-ups",
        "Pike push-ups",
        "Planche leans",
        "Tuck planche holds",
        "Front lever rows",
        "Hollow hold",
        "Handstand push-ups",
    ][: 5 if index == 2 else 10]
    schedule = [
        {"name": moves[(j * 2 + k) % len(moves)], "weekday": w, "sets": 3, "rest": 90}
        for j, w in enumerate(days)
        for k in (0, 1)
    ]

    def program(first, last, status):
        return entry(
            "plan",
            first,
            {
                "name": level + " " + status,
                "level": level,
                "status": status,
                "end": str(last),
                "schedule": schedule,
                "description": "Custom strength split. "
                + (
                    "Record clean reps and keep the same rest interval. " * 12
                    if index == 0
                    else ""
                ),
                "breaks": [[str(end - 10 * DAY)]] if status == "Paused" else [],
            },
        )

    prior = program(origin, end - 180 * DAY, "Completed") if index < 2 else None
    plan = program(
        max(origin, end - 179 * DAY),
        end + 60 * DAY,
        "Paused" if index == 2 else "Active",
    )
    skills = []
    for j, (name, mode, ladder) in enumerate(
        [
            ("Planche", "Static", ["Tuck", "Advanced tuck", "Straddle"]),
            ("Front Lever", "Static", ["Tuck", "Advanced tuck", "One leg"]),
            ("Handstand", "Balance", ["Wall", "Freestanding", "Press"]),
            ("Muscle-up", "Dynamic", ["Band", "Light band", "Strict"]),
        ]
    ):
        if index == 2 and j != 2:
            continue
        skills.append(
            entry(
                "skill",
                origin,
                {
                    "name": name,
                    "stage": ladder[int(index != 2)],
                    "mode": mode,
                    "ladder": "\n".join(ladder),
                    "changes": [[str(end - 310 * DAY), ladder[0], ladder[1]]]
                    if index != 2
                    else [],
                    "rests": [
                        {"start": str(origin), "weekday": (j + 1) % 7, "rest": True}
                    ],
                },
            )
        )
    for n in range((end - origin).days + 1):
        day = origin + n * DAY
        if n % 14 == 0:
            entry(
                "body",
                day,
                {
                    "kg": round(65 + index * 5 + n / 240, 1),
                    "height": 173 + index,
                    "waist": round(78 - n / 390, 1),
                    "chest": round(91 + n / 200, 1),
                },
            )
        if n % 9 and (index != 2 or n % 2):
            for j, name in enumerate(
                ["Breakfast", "Lunch", "Dinner", "Snack"][: 1 if n % 11 == 0 else 4]
            ):
                entry(
                    "meal",
                    day,
                    {
                        "name": name,
                        "foods": [
                            "Oats and milk",
                            "Chicken and rice",
                            "Lentils and bread",
                            "Yogurt",
                        ][j],
                        "protein": 18 + j * 3 + index,
                        "calories": 390 + n % 50 + j * 40,
                        "carbs": 55 + j * 2,
                        "fat": 11 + j,
                        "water": 350 + n % 250,
                    },
                )
        for j, skill in enumerate(skills):
            if (n + j) % 4 or day.weekday() == skill.data["rests"][0]["weekday"]:
                continue
            advanced = day >= end - 310 * DAY and index != 2
            stage = skill.data["ladder"].splitlines()[int(advanced)]
            value = 4 + index + n % 3 + (n - (419 if advanced else 0)) // 60
            data = {
                "stage": stage,
                "attempts": 5,
                "success": 2 + n % 3,
                "sets": 3,
                "quality": "Controlled" if n % 5 else "Developing",
                "achieved": n >= 300 and not advanced,
            }
            if skill.data["mode"] == "Dynamic":
                data["reps"] = value // 2
            else:
                data.update(seconds=value, total=value * 2)
            entry("practice", day, data, skill)
        if (
            day >= end
            or day.weekday() not in days
            or (index == 2 and day >= end - 10 * DAY)
            or n % (12 if index == 0 else 23) == 0
        ):
            continue
        exercises = []
        for j, move in enumerate(x for x in schedule if x["weekday"] == day.weekday()):
            status = (
                "Skipped"
                if n % 17 == 0
                else "Partial"
                if n % 11 == 0 and j
                else "Completed"
            )
            item = {"name": move["name"], "status": status}
            if status != "Skipped":
                item.update(sets=2 + n % 3, rest=90 + j * 15)
                if "hold" in item["name"]:
                    item["seconds"] = 10 + n % 15
                else:
                    item["reps"] = 4 + n % 6 + n // 160
                if item["name"] == "Pull-ups" and index == 1:
                    item["kg"] = 5
                elif j == 0 and n % 13 == 0:
                    item.update(actual="Inverted rows", status="Replaced")
            exercises.append(item)
        active = prior if day < end - 179 * DAY else plan
        entry(
            "workout",
            day,
            {
                "name": active.data["name"],
                "exercises": exercises,
                "custom": False,
                "rest": False,
                "minutes": 0 if n % 17 == 0 else 25 + n % 25,
                "notes": "Shorter rests today" if n % 3 else "Steady pace",
            },
            active,
        )


def verify(user):
    end = today()
    for n in (30, 90, 180, 365):
        start = end - (n - 1) * DAY
        for a, b in [(start, end), (start - n * DAY, start - DAY)]:
            began = time.monotonic()
            with CaptureQueriesContext(connection) as sql:
                result = report(user, a, b)
            ms = round((time.monotonic() - began) * 1000)
            expected = Counter()
            for row in user.record_set.filter(kind="workout", day__range=(a, b)):
                expected.update(
                    {
                        x.get("actual", x["name"])
                        for x in row.data["exercises"]
                        if x["status"] not in ("Pending", "Skipped")
                    }
                )
            assert expected == {x["name"]: x["sessions"] for x in result["frequency"]}
            assert (
                result["comparison"]
                == report(user, a, b, section="compare")["comparison"]
            )
            assert len(sql) == 4
            print(
                a,
                b,
                ms,
                "ms",
                len(sql),
                "queries",
                result["counts"]["Sessions"],
                "sessions",
                expected.most_common(1),
                flush=True,
            )
    level = user.record_set.get(kind="profile").data["level"]
    for question, key in zip(
        questions,
        [
            "exerciseFrequencyByLoggedSessions",
            "logged",
            "level",
            "exerciseFrequencyByLoggedSessions",
            "workouts",
            "schedule",
            "logged",
            "programConsistency",
            "previousMonth",
            "estimatedMeals",
        ],
        strict=True,
    ):
        assert intent(question) != "review"
        data = json.loads(encode_context(context(user, question), [], 6000))["records"]
        assert data["level"] == level and data[key], (question, key)
        assert all(x["name"] == level + " strength" for x in data["goals"])
        if key == "workouts":
            assert data["period"][0] == str(end - 89 * DAY)
        if key == "logged":
            assert any(
                ("Planche" if "Planche" in question else "Front Lever") in k
                for k in data[key]
            )
    print("Verified coach inputs", level, len(questions), flush=True)


def check_delivery(user):
    pref = user.reminderpreference
    assert pref.enabled and pref.send_at.strftime("%H:%M") == "23:30"
    before = len(mail.outbox)
    instant = datetime.combine(
        today() + 7 * DAY, pref.send_at, tzinfo=ZoneInfo(pref.zone)
    ).astimezone(UTC)
    with patch.object(reminders, "clock", SimpleNamespace(now=lambda: instant)):
        workout_reminders.run()
        workout_reminders.run()
    assert len(mail.outbox) == before + 1
    assert mail.outbox[-1].to == [user.email]
    assert user.name in mail.outbox[-1].body
    assert "Scheduled workout:" in mail.outbox[-1].body


def run(server, tmp):
    if (
        connection.vendor != "sqlite"
        or Path(connection.settings_dict["NAME"]) != Path(tmp) / "test.sqlite3"
        or settings.EMAIL_BACKEND != "django.core.mail.backends.locmem.EmailBackend"
        or User.objects.exists()
    ):
        raise RuntimeError("Requires a new isolated test environment")
    password = secrets.token_urlsafe(22)
    users = populate(password)
    for user in users[:2]:
        verify(user)
    for i in range(3):
        Entry.objects.create(
            kind="programs",
            slug=f"fixture-{i}",
            title="Synthetic guide "
            + str(i)
            + (
                " for strength and conditioning with detailed progressions and additional practice sessions"
                if i
                else ""
            ),
            category="Intermediate",
            body="Practice the basics. " * (45 if i else 1),
            steps="Monday · Pull-ups",
            guide="## Controlled repetitions\nFinish each movement with control.",
            published=True,
            position=i,
            image=Media.objects.first() if i else None,
        )

    def provider(url, **kw):
        assert url.startswith("https://api.groq.com/")
        data = json.loads(
            kw["json"]["messages"][-1]["content"].split("\nQuestion: ")[0]
        )["records"]
        response = Mock(status_code=200)
        response.json.return_value = {
            "choices": [{"message": {"content": f"Recorded level is {data['level']}."}}]
        }
        return response

    with (
        patch.dict(os.environ, GROQ_API_KEY=secrets.token_urlsafe()),
        patch("apps.hub.coach.requests.post", side_effect=provider),
        subprocess.Popen(
            ["node", str(Path(__file__).with_name("hub.mjs"))],
            text=True,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
        ) as proc,
    ):
        print(
            json.dumps({"port": server.server_port, "password": password}),
            file=proc.stdin,
            flush=True,
        )
        for line in proc.stdout:
            if line.strip() == "otp":
                print(code(), file=proc.stdin, flush=True)
            elif line.startswith("remind "):
                try:
                    check_delivery(users[int(line.split()[1])])
                except Exception:
                    proc.kill()
                    raise
                print("sent", file=proc.stdin, flush=True)
            else:
                print(line, end="", flush=True)
        if proc.wait():
            raise RuntimeError("Browser checks failed")
