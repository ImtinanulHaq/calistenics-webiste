import time
from datetime import timedelta
from uuid import uuid4

import pytest
import requests
from django.core.cache import cache
from django.utils.timezone import now
from rest_framework.test import APIClient

from apps.accounts.models import Challenge, User
from apps.accounts.test_auth import account, code

from .journal import DAY, today
from .models import Record

pytestmark = pytest.mark.django_db(transaction=True)
base = "/api/v1/hub/"
auth = base + "auth/"


@pytest.fixture
def client():
    cache.clear()
    u = account()
    c = APIClient()
    assert (
        c.post(
            auth + "login/", dict(email=u.email, password="test-only-long-passphrase")
        ).status_code
        == 200
    )
    assert c.get(base + "summary/").status_code == 403
    assert c.post(auth + "verify/", dict(code=code())).status_code == 200
    return c


def create(c, kind, data, status=200, **extra):
    item = dict(id=str(uuid4()), kind=kind, day=str(today()), version=0, data=data)
    item.update(extra)
    result = c.post(base + "save/", item, format="json")
    assert result.status_code == status, result.json()
    return result.json()


def test_sessions():
    cache.clear()
    u = account()
    creds = {"email": u.email, "password": "test-only-long-passphrase"}
    c = APIClient()
    assert c.post(auth + "login/", {**creds, "password": "wrong"}).status_code == 400
    assert c.post(auth + "login/", creds).json()["purpose"] == "hub"
    assert c.get(base + "summary/").status_code == 403
    assert c.post(auth + "resend/").status_code == 429
    cache.clear()
    assert c.post(auth + "resend/").status_code == 200
    token = code()
    assert c.post(auth + "verify/", {"code": token}).status_code == 200
    cookie = c.cookies["crew_hub"]
    assert cookie["httponly"] and cookie["max-age"] > 86400
    restart = APIClient()
    restart.cookies["crew_hub"] = cookie.value
    assert restart.get(base + "summary/").status_code == 200
    assert c.post(auth + "verify/", {"code": token}).status_code == 400
    other = APIClient()
    cache.clear()
    other.post(auth + "login/", creds)
    assert other.get(base + "summary/").status_code == 403
    assert other.post(auth + "verify/", {"code": code()}).status_code == 200
    c.post(auth + "logout/")
    assert restart.get(base + "summary/").status_code == 403
    assert other.get(base + "summary/").status_code == 200
    u.revoke()
    assert other.get(base + "summary/").status_code == 403
    for expired in [True, False]:
        cache.clear()
        c.post(auth + "login/", creds)
        token = code()
        if expired:
            Challenge.objects.update(created=now() - timedelta(minutes=11))
        else:
            for _ in range(5):
                assert c.post(auth + "verify/", {"code": "bad"}).status_code == 400
        assert c.post(auth + "verify/", {"code": token}).status_code == 400


def test_absolute(client):
    from django.contrib.sessions.backends.db import SessionStore

    session = SessionStore(client.cookies["crew_hub"].value)
    session["start"] = time.time() - 181 * 86400
    session.save()
    assert client.get(base + "summary/").status_code == 403


def test_plans(client):
    movement = dict(name="Dip", weekday=today().weekday())
    plan = create(
        client,
        "plan",
        dict(name="Push", schedule=[movement], status="Active", end=str(today())),
    )
    assert client.get(base + "report/").json()["counts"]["Due"] == 1
    movement.update(status="Replaced", sets=3, reps=5, kg=1)
    data = dict(name="Day", exercises=[movement])
    create(client, "workout", data, 400, parent=plan["id"])
    movement["actual"] = "Push-up"
    log = create(client, "workout", data, parent=plan["id"])
    assert create(client, "workout", data, id=log["id"], parent=plan["id"]) == log
    create(client, "workout", data, 409, parent=plan["id"])
    report = client.get(base + "report/").json()
    assert report["counts"]["Repetitions"] == 15
    assert report["counts"]["Plan completion %"] == 100
    assert report["series"]["Exercise · Push-up · kg"]["current"] == 1
    for status in ["Paused", "Active", "Completed", "Archived"]:
        plan["data"]["status"] = status
        plan = client.post(base + "save/", plan, format="json").json()
        assert plan["data"]["status"] == status
    for state in ["Partial", "Pending", "Skipped"]:
        create(
            client,
            "workout",
            dict(name="Extra", custom=True, exercises=[dict(name="Dip", status=state)]),
        )
    create(client, "workout", dict(name="Rest", rest=True, exercises=[]))
    assert client.get(base + "report/").json()["counts"]["Rest"] == 1
    assert client.get(base + "history/?kind=workout").json()
    assert client.get(base + "report/?start=bad").status_code == 400
    assert client.get(base + "report/?start=1900-01-01").status_code == 400


def test_journal(client):
    skill = create(client, "skill", dict(name="Lever", stage="Tuck", mode="Static"))
    data = dict(stage="Tuck", quality="Controlled", seconds=8, achieved=True)
    create(client, "practice", dict(data, total=3), 400, parent=skill["id"])
    create(
        client, "practice", dict(data, success=5, attempts=2), 400, parent=skill["id"]
    )
    create(client, "practice", data, parent=skill["id"], day=str(today() - DAY))
    p = create(client, "practice", data, parent=skill["id"])
    p["data"]["seconds"] = 12
    assert client.post(base + "save/", p, format="json").json()["version"] == 2
    assert client.post(base + "save/", p, format="json").status_code == 400
    create(client, "body", dict(kg=65, height=170))
    create(client, "meal", dict(name="Lunch", protein=20, calories=300))
    report = client.get(base + "report/").json()
    assert client.get(base + "report/?section=skills").json() == {
        k: report[k] for k in ("weeklySkills", "practices")
    }
    assert report["meals"][str(today())]["protein"] == 20
    assert report["series"]["Skill · Lever · Tuck · seconds"]["change"] == 50
    assert len(report["milestones"]) == 2
    assert len(client.get(base + "history/?kind=revision").json()) == 1
    user = User.objects.get()
    other = User.objects.create(name="Another", email="another@example.org")
    private = Record.objects.create(owner=other, kind="skill", day=today(), data={})
    create(client, "practice", data, 404, parent=str(private.id))
    assert client.delete(base + "entry/?id=" + str(private.id)).status_code == 404
    assert len(client.get(base + "export/").json()) == 6
    assert client.delete(base + "entry/?id=" + p["id"]).status_code == 200
    assert client.delete(base + "erase/", {}, format="json").status_code == 400
    assert (
        client.delete(
            base + "erase/", {"password": "test-only-long-passphrase"}, format="json"
        ).status_code
        == 200
    )
    assert not user.record_set.exists() and other.record_set.exists()


def test_chat(client, monkeypatch):
    message = dict(question="Review my training this week")
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    create(client, "chat", message, 503)
    monkeypatch.setenv("GROQ_API_KEY", uuid4().hex)
    create(client, "chat", message, 400)
    create(
        client,
        "profile",
        dict(level="Beginner", goals=[dict(name="Lever", priority="High")], ai=True),
    )

    class Mock:
        status_code = 200

        def raise_for_status(self):
            pass

        def json(self):
            return {"choices": [{"message": {"content": "**Example** reply"}}]}

    def respond(url, **kwargs):
        payload = str(kwargs["json"])
        assert "Lever" in payload and "example.org" not in payload
        return Mock()

    monkeypatch.setattr(requests, "post", respond)
    assert create(client, "chat", message)["data"]["answer"] == "**Example** reply"
    create(client, "chat", dict(question="Review my meals"))
    assert len(client.get(base + "chat/").json()) == 2
    Mock.status_code = 429
    create(client, "chat", message, 429)

    def timeout(*a, **kw):
        raise requests.Timeout()

    monkeypatch.setattr(requests, "post", timeout)
    create(client, "chat", message, 504)
    assert client.delete(base + "chat/").status_code == 200
    assert client.get(base + "chat/").json() == []


def test_independent_sessions():
    cache.clear()
    admin = account("owner")
    c = APIClient()
    site = "/api/v1/auth/"
    admin_creds = dict(email=admin.email, password="test-only-long-passphrase")
    assert c.post(auth + "login/", admin_creds).status_code == 400
    assert c.post(site + "login/", admin_creds).status_code == 200
    assert c.post(site + "verify/", dict(code=code())).status_code == 200
    dashboard = "/api/v1/admin/overview/"
    assert c.get(dashboard).status_code == 200
    assert c.get(base + "summary/").status_code == 403
    assert c.get(auth + "session/").json()["user"] is None
    c.cookies["crew_hub"] = c.cookies["sessionid"].value
    assert c.get(base + "export/").status_code == 403
    registration = dict(
        name="Trainee",
        email="hub@example.org",
        age=19,
        password="test-only-long-passphrase",
        confirmation="test-only-long-passphrase",
        role="owner",
        is_staff=True,
        profile=dict(level="Advanced", goals=[]),
        body=dict(kg=70),
    )
    assert (
        c.post(auth + "signup/", dict(registration, age=6), format="json").status_code
        == 400
    )
    assert (
        c.post(
            auth + "signup/", dict(registration, email=admin.email), format="json"
        ).status_code
        == 400
    )
    assert c.post(auth + "signup/", registration, format="json").status_code == 201
    member = User.objects.get(email=registration["email"])
    assert not member.staff and member.record_set.count() == 2
    assert c.get(base + "summary/").status_code == 403
    assert (
        c.post(
            auth + "login/", dict(email=member.email, password=registration["password"])
        ).status_code
        == 200
    )
    assert c.post(auth + "verify/", dict(code=code())).status_code == 200
    assert c.get(dashboard).status_code == 200
    assert c.get(auth + "session/").json()["user"]["email"] == member.email
    assert c.get(base + "summary/?owner=" + str(admin.pk)).status_code == 403
    only = APIClient()
    only.cookies["crew_hub"] = c.cookies["crew_hub"].value
    only.cookies["sessionid"] = c.cookies["crew_hub"].value
    assert only.get(dashboard).status_code == 403
    assert only.get(base + "summary/").status_code == 200
    assert c.post(auth + "logout/").status_code == 200
    assert c.get(dashboard).status_code == 200
    assert only.get(base + "summary/").status_code == 403
    assert (
        APIClient(enforce_csrf_checks=True)
        .post(auth + "signup/", registration, format="json")
        .status_code
        == 403
    )


def test_coach_threads_and_reporting(client, monkeypatch):
    from .coach import context

    u = User.objects.get()
    p = create(
        client,
        "profile",
        dict(level="Intermediate", goals=[], ai=True, city="private city", sleep=7),
    )
    create(client, "body", dict(kg=71, height=175))
    create(client, "body", dict(waist=83))
    earlier = today().replace(day=1) - DAY
    for day, reps in [(earlier, 3), (today(), 5)]:
        create(
            client,
            "workout",
            dict(
                name="Pull",
                minutes=30,
                exercises=[dict(name="Pull-up", status="Completed", sets=2, reps=reps)],
            ),
            day=str(day),
        )
    summary = client.get(base + "overview/").json()
    assert summary["streak"] == 2
    assert summary["hours"] == 1 and summary["completed"] == 2
    assert summary["body"]["kg"][0] == 71
    q = "Compare my pull-ups with the previous month"
    ctx = context(u, q)
    assert ctx["previousMonth"]["metrics"]["Exercise · Pull-up · reps"]["current"] == 3
    assert ctx["logged"]["Exercise · Pull-up · reps"]["current"] == 5
    assert "private city" not in str(ctx)
    stats = client.get(base + "report/?start=" + str(today())).json()
    assert stats["series"]["Daily · Repetitions"]["current"] == 10
    assert stats["series"]["Daily · Training hours"]["current"] == 0.5
    monkeypatch.setenv("GROQ_API_KEY", uuid4().hex)
    first, second = str(uuid4()), str(uuid4())
    other = User.objects.create(name="Other", email="two@example.org")
    Record.objects.create(
        kind="chat",
        owner=other,
        day=today(),
        data={"thread": first, "answer": "other account", "question": "never send"},
    )
    sent = []

    class Fake:
        status_code = 200

        def raise_for_status(self):
            pass

        def json(self):
            return {"choices": [{"message": {"content": "Thread reply"}}]}

    def respond(url, **kwargs):
        sent.append(str(kwargs["json"]))
        return Fake()

    monkeypatch.setattr(requests, "post", respond)
    for key in [first, second, first]:
        create(client, "chat", dict(thread=key, question=q))
    assert "Thread reply" not in sent[1] and "Thread reply" in sent[2]
    assert "other account" not in str(sent)
    assert len(client.get(base + "threads/").json()) == 2
    assert client.delete(base + "chat/?thread=" + first).status_code == 200
    assert len(client.get(base + "chat/").json()) == 1 and other.record_set.count() == 1
    assert client.get(base + "history/?parent=" + str(other.pk)).json() == []
    assert client.get(base + "summary/").json()["records"][0]["id"] == p["id"]


def test_retired_model_and_context(client, monkeypatch):
    import json

    from .coach import budget, encode_context, model

    monkeypatch.setenv("GROQ_MODEL", " llama-3.1-8b-instant ")
    monkeypatch.setenv("GROQ_CONTEXT_CHARS", "")
    assert model() == "openai/gpt-oss-20b" and budget() == 6000
    payload = json.loads(
        encode_context({"large": "a" * 1800, "age": 19}, [["q", "a"]], 1500)
    )
    assert payload == {"records": {"age": 19}, "previous_unverified": [["q", "a"]]}
    create(
        client,
        "profile",
        dict(
            level="Intermediate",
            goals=[],
            ai=True,
            assessment={"Pull-ups": 6},
            equipment="Bar",
            sleep=7,
        ),
    )
    create(client, "body", dict(kg=72, height=170), day=str(today() - 45 * DAY))
    create(client, "meal", dict(name="Lunch", protein=24))
    monkeypatch.setenv("GROQ_API_KEY", uuid4().hex)

    def respond(url, **kwargs):
        data = kwargs["json"]
        assert data["model"] == "openai/gpt-oss-20b"
        assert data["include_reasoning"] is False
        records = json.loads(data["messages"][-1]["content"].split("\nQuestion: ")[0])[
            "records"
        ]
        assert records["latestBody_kg_cm_percent"]["kg"][0] == 72
        assert records["training"]["assessment"]["Pull-ups"] == 6
        assert records["estimatedMeals"][0][1]["protein"] == 24
        response = requests.Response()
        response.status_code = 404
        return response

    monkeypatch.setattr(requests, "post", respond)
    result = create(client, "chat", dict(question="Meri profile ka summary?"), 503)
    assert "GROQ_MODEL" in result["error"]
    assert not Record.objects.filter(kind="chat").exists()
    monkeypatch.setenv("GROQ_MODEL", "custom-model")
    assert model() == "custom-model"


def test_dashboard_projection(client, django_assert_num_queries):
    from .analytics import report

    data = dict(
        name="Session", exercises=[dict(name="Row", sets=3, reps=8, status="Completed")]
    )
    create(client, "workout", data)
    user = User.objects.get(role="member")
    end = today()
    with django_assert_num_queries(4):
        expected = report(user, end - 29 * DAY, end, dashboard=True)
    result = client.get(base + "dashboard/")
    assert result["Cache-Control"] == "private, no-store"
    assert result.json() == expected
    week = report(user, end - end.weekday() * DAY, end)
    assert expected["calendar"] == week["calendar"]
    assert expected["counts"]["Completed"] == week["counts"]["Completed"] == 1
    assert expected["highlights"]
    assert "series" not in expected
    assert APIClient().get(base + "dashboard/").status_code == 403


def test_compact_archive_keeps_full_plans_private(client):
    member = User.objects.get(role="member")
    past = today() - DAY
    plan = Record.objects.create(
        owner=member,
        kind="plan",
        day=past,
        data={
            "name": "Previous",
            "status": "Completed",
            "end": str(past),
            "schedule": [{"weekday": past.weekday()}],
        },
    )
    other = User.objects.create(email="other@example.test", name="Other", age=22)
    Record.objects.create(owner=other, kind="plan", day=past, data=plan.data)
    compact = client.get(base + "summary/?compact=1").json()["records"]
    assert len(compact) == 1 and "schedule" not in compact[0]["data"]
    full = client.get(base + "plans/").json()
    assert full == client.get(base + "summary/").json()["records"]
    assert len(full) == 1 and full[0]["data"] == plan.data
    assert client.get(base + f"plans/?owner={other.pk}").status_code == 403
    assert client.get(base + "report/?section=skills").json() == {
        "weeklySkills": {},
        "practices": {},
    }


def test_progress_scope_and_recovery(client, django_assert_num_queries):
    from .analytics import plan_progress

    d = today()
    schedule = [dict(weekday=d.weekday(), name="Row")]
    plan = create(
        client,
        "plan",
        dict(name="Test", end=str(d + DAY * 8), schedule=schedule, status="Active"),
    )
    user = User.objects.get(role="member")
    other = User.objects.create(email="unrelated@example.test", name="Other", age=25)
    Record.objects.create(owner=other, kind="plan", day=d, data=plan["data"])
    path = base + "plan-progress/"
    assert client.get(path).json() == {plan["id"]: dict(done=0, due=1, next=str(d))}
    create(
        client, "workout", dict(name="Rest", rest=True, exercises=[]), parent=plan["id"]
    )
    with django_assert_num_queries(2):
        stats = plan_progress(user.record_set.all(), d)
    assert stats[plan["id"]] == dict(done=0, due=1, next=str(d + 7 * DAY))
    assert client.get(base + "report/").json()["counts"].get("Missed", 0) == 0
    assert client.get(path + "?owner=" + str(other.pk)).status_code == 403
    assert APIClient().get(path).status_code == 403


def test_repeated_skill(client):
    create(client, "skill", dict(name="Lever", stage="Tuck", mode="Static"))
    create(client, "skill", dict(name="lever", stage="Advanced", mode="Static"), 400)
    assert Record.objects.filter(kind="skill").count() == 1


def test_report_sections(client, django_assert_num_queries):
    from .analytics import body_trends

    create(client, "body", dict(kg=70, height=172, waist=76))
    create(client, "meal", dict(name="Breakfast", protein=20, water=250))
    create(
        client,
        "workout",
        dict(name="Push", exercises=[dict(name="Dip", reps=6, status="Completed")]),
    )
    url = base + "report/"
    full = client.get(url)
    data = full.json()
    member = User.objects.get(role="member")
    with django_assert_num_queries(1):
        body_trends(Record.objects.filter(owner=member), today(), today())
    for section, prefix in [
        ("body", ("Body · ",)),
        ("records", ("Exercise · ", "Skill · ")),
        ("nutrition", ("Intake · ", "Weekly intake · ")),
        ("recommendations", ()),
        ("recovery", ()),
    ]:
        result = client.get(url + "?section=" + section)
        assert result["Cache-Control"] == "private, no-store"
        assert len(result.content) < len(full.content)
        compact = result.json()
        if prefix:
            assert compact["series"] and compact["series"] == {
                k: v for k, v in data["series"].items() if k.startswith(prefix)
            }
        if section == "nutrition":
            assert compact["meals"] == data["meals"]
            assert compact["targets"] == data["targets"]
        if section == "recommendations":
            assert compact == {"advice": data["advice"]}
        if section == "recovery":
            assert compact["counts"]["Sessions"] == 1 and compact["advice"].get(
                "Recovery"
            ) == data["advice"].get("Recovery")
