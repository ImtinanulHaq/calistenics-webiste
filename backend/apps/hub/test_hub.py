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
auth = "/api/v1/auth/"


@pytest.fixture
def client():
    cache.clear()
    u = account()
    c = APIClient()
    c.force_login(u)
    assert c.get(base + "summary/").status_code == 403
    session = c.session
    session.update(dict(email_verified=True, start=time.time()))
    session.save()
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
    assert c.post(auth + "login/", creds).json()["purpose"] == "member"
    assert c.get(base + "summary/").status_code == 403
    assert c.post(auth + "resend/").status_code == 429
    cache.clear()
    assert c.post(auth + "resend/").status_code == 200
    token = code()
    assert c.post(auth + "verify/", {"code": token}).status_code == 200
    cookie = c.cookies["sessionid"]
    assert cookie["httponly"] and cookie["max-age"] > 86400
    restart = APIClient()
    restart.cookies["sessionid"] = cookie.value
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
    session = client.session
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
    create(client, "chat", message, 400)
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
            return {"choices": [{"message": {"content": "Example reply"}}]}

    def respond(url, **kwargs):
        payload = str(kwargs["json"])
        assert "Lever" in payload and "example.org" not in payload
        return Mock()

    monkeypatch.setattr(requests, "post", respond)
    assert create(client, "chat", message)["data"]["answer"] == "Example reply"
    create(client, "chat", dict(question="Review my meals"))
    assert len(client.get(base + "chat/").json()) == 2
    Mock.status_code = 429
    create(client, "chat", message, 400)

    def timeout(*a, **kw):
        raise requests.Timeout()

    monkeypatch.setattr(requests, "post", timeout)
    create(client, "chat", message, 400)
    assert client.delete(base + "chat/").status_code == 200
    assert client.get(base + "chat/").json() == []
