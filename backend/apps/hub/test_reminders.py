"""Local mail outbox only. No SMTP, external services or permanent accounts."""

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import patch
from zoneinfo import ZoneInfo

import pytest
from django.core import mail
from rest_framework.test import APIClient

from apps.accounts.models import User

from . import reminders as job
from .journal import today
from .models import ReminderDelivery, ReminderPreference
from .tasks import workout_reminders
from .test_hub import base, create
from .test_hub import client as client

pytestmark = pytest.mark.django_db(transaction=True)
url = base + "reminders/"


@pytest.fixture
def setup(client, monkeypatch):
    mail.outbox.clear()  # Exclude the sign-in OTP from the reminder assertions.
    day = today()
    user = User.objects.get(role="member")
    plan = create(
        client,
        "plan",
        dict(
            name="Bar training",
            end=str(day + timedelta(days=35)),
            status="Active",
            schedule=[dict(weekday=day.weekday(), name="Pull-up")],
        ),
    )
    instant = datetime.combine(
        day, datetime.min.time(), tzinfo=ZoneInfo("Asia/Karachi")
    ).replace(hour=22)
    moment = SimpleNamespace(value=instant)
    monkeypatch.setattr(
        job, "clock", SimpleNamespace(now=lambda: moment.value.astimezone(timezone.utc))
    )
    return user, plan, moment


def enable(c, **extra):
    result = c.post(url, dict(enabled=True, revision=0, **extra), format="json")
    assert result.status_code == 200, result.json()
    assert result.json()["enabled"] is True


def test_settings_only_and_latest(client, setup):
    user, plan, m = setup
    assert client.get(url).json() == dict(
        enabled=False, revision=0, details=True, time="23:00", zone="Asia/Karachi"
    )
    assert not ReminderPreference.objects.exists()
    assert APIClient().post(url, {"enabled": True}).status_code == 403
    assert client.post(url + "?owner=other", {"enabled": True}).status_code == 403
    for bad in [{"enabled": "true"}, {"zone": "Anywhere/Invalid"}, {"time": "24:00"}]:
        assert (
            client.post(url, dict(revision=0, **bad), format="json").status_code == 400
        )
    assert (
        client.post(url, dict(revision=0, time="23:30"), format="json").json()[
            "enabled"
        ]
        is False
    )
    m.value += timedelta(minutes=95)
    with patch.object(job, "deliver") as process:
        job.run_due()
        process.assert_not_called()
    assert not mail.outbox


def test_one_message(client, setup):
    user, plan, m = setup
    enable(client)
    job.run_due()
    assert not mail.outbox
    m.value += timedelta(hours=1)
    workout_reminders.run()
    assert len(mail.outbox) == 1
    msg = mail.outbox[0]
    assert msg.subject == "Your workout is still waiting — The Cali Crew"
    assert msg.to == [user.email]
    for text in (
        user.name,
        "Bar training",
        "Pull-up",
        m.value.strftime("%d %B %Y"),
        "http://localhost:8080/performance-hub/",
    ):
        assert text in msg.body
    assert ReminderDelivery.objects.get().outcome == "sent"
    ReminderPreference.objects.update(next_check=m.value)
    job.run_due()
    assert len(mail.outbox) == 1


def test_latest_settings(client, setup):
    user, plan, m = setup
    enable(client)
    assert (
        client.post(
            url, dict(time="23:30", revision=1, details=False), format="json"
        ).status_code
        == 200
    )
    m.value += timedelta(hours=1)
    job.deliver(user.pk)
    assert not mail.outbox
    m.value += timedelta(minutes=30)
    job.run_due()
    assert len(mail.outbox) == 1 and "Bar training" not in mail.outbox[0].body


@pytest.mark.parametrize(
    "reason",
    [
        "disable",
        "deleted",
        "rescheduled",
        "rest",
        "paused",
        "invalid",
        "changed",
        "inactive",
        "Completed",
        "Partial",
        "Skipped",
        "Pending",
        "weekly",
        "week",
        "date",
    ],
)
def test_suppression(client, setup, reason):
    user, plan, m = setup
    enable(client)
    if reason == "disable":
        assert not client.post(url, {"enabled": False}, format="json").json()["enabled"]
        assert (
            client.post(
                url, {"revision": 1, "enabled": True}, format="json"
            ).status_code
            == 400
        )
    elif reason == "deleted":
        user.record_set.filter(kind="plan").delete()
    elif reason in ("rescheduled", "paused"):
        if reason == "paused":
            plan["data"]["status"] = "Paused"
        else:
            plan["data"]["schedule"][0]["weekday"] = (today().weekday() + 1) % 7
        assert client.post(base + "save/", plan, format="json").status_code == 200
    elif reason in ("date", "weekly", "week"):
        change = dict(
            id=plan["id"], version=1, day=plan["day"], rest=True, scope=reason
        )
        assert client.post(base + "rest/", change, format="json").status_code == 200
        assert client.get(base + "report/").json()["counts"]["Scheduled"] == 0
    elif reason == "rest":
        create(
            client,
            "workout",
            dict(name="Recovery", rest=True, exercises=[]),
            parent=plan["id"],
        )
    elif reason in ("invalid", "changed", "inactive"):
        user.active = reason != "inactive"
        user.email = "invalid" if reason == "invalid" else "changed@example.test"
        user.save()
    else:
        create(
            client,
            "workout",
            dict(name="Pull", exercises=[dict(name="Row", status=reason)]),
            parent=plan["id"],
        )
    m.value += timedelta(hours=1)
    job.run_due()
    job.deliver(user.pk)
    assert not mail.outbox and not ReminderDelivery.objects.exists()


def test_recurring_and_timezone(client, setup):
    user, plan, m = setup
    enable(client, zone="America/New_York")
    local = m.value.replace(tzinfo=ZoneInfo("America/New_York"), hour=23)
    m.value += timedelta(hours=1)
    job.run_due()
    assert not mail.outbox
    m.value = local
    job.run_due()
    assert len(mail.outbox) == 1
    m.value += timedelta(days=1)
    job.run_due()
    assert len(mail.outbox) == 1
    m.value += timedelta(days=6)
    job.run_due()
    assert len(mail.outbox) == 2


def test_dst_and_midnight(client, setup):
    user, plan, m = setup
    enable(client)
    m.value += timedelta(hours=2)
    job.run_due()
    assert not mail.outbox
    zone = ZoneInfo("America/New_York")
    for stamp, expected in [
        ("2026-03-08T02:30", "2026-03-08T07:00"),
        ("2026-11-01T01:30", "2026-11-01T05:30"),
    ]:
        dt = datetime.fromisoformat(stamp)
        assert job.due(dt.date(), dt.time(), zone) == datetime.fromisoformat(
            expected
        ).replace(tzinfo=timezone.utc)


def test_provider_errors_and_recheck(client, setup):
    user, plan, m = setup
    enable(client)
    m.value += timedelta(hours=1)
    with patch.object(job, "send_mail", side_effect=ConnectionRefusedError):
        job.run_due()
    assert ReminderDelivery.objects.get().outcome == "retry"
    m.value += timedelta(minutes=5)
    with patch.object(job, "send_mail", side_effect=TimeoutError):
        job.run_due()
    log = ReminderDelivery.objects.get()
    assert log.outcome == "unknown" and len(log.attempts) == 2
    job.run_due()
    assert not mail.outbox


def test_withdraw_between_claim_and_dispatch(client, setup):
    user, plan, m = setup
    enable(client)
    m.value += timedelta(hours=1)
    count = 0
    original = job.locked

    def locked(owner):
        nonlocal count
        count += 1
        if count == 2:
            job.configure(user, {"enabled": False})
        return original(owner)

    with patch.object(job, "locked", locked):
        job.run_due()
    assert not mail.outbox and ReminderDelivery.objects.get().outcome == "cancelled"


def test_delivery_follows_new_day_and_zone(client, setup):
    user, plan, m = setup
    enable(client)
    plan["data"]["schedule"][0]["weekday"] = (today().weekday() + 1) % 7
    assert client.post(base + "save/", plan, format="json").status_code == 200
    m.value += timedelta(hours=1)
    job.run_due()
    assert not mail.outbox
    assert (
        client.post(url, dict(zone="UTC", revision=1), format="json").status_code == 200
    )
    m.value += timedelta(days=1)
    job.run_due()
    assert not mail.outbox
    m.value += timedelta(hours=5)
    job.run_due()
    assert len(
        mail.outbox
    ) == 1 and ReminderDelivery.objects.get().day == today() + timedelta(days=1)


def test_render_transport_rate_limit(client, setup, settings):
    from unittest.mock import Mock

    user, _, m = setup
    settings.EMAIL_BACKEND = "config.brevo.Backend"
    settings.MAIL_LIMIT = 3
    settings.BREVO_KEY = "mock"
    settings.CSRF_TRUSTED_ORIGINS = ["https://site.invalid"]
    enable(client)
    m.value += timedelta(hours=1)
    with (
        patch("apps.accounts.security.counter", side_effect=[1, 2]),
        patch(
            "config.brevo.requests.post",
            side_effect=[Mock(status_code=429), Mock(status_code=201)],
        ) as post,
    ):
        job.run_due()
        assert ReminderDelivery.objects.get().outcome == "retry"
        m.value += timedelta(minutes=5)
        job.run_due()
        job.run_due()
        assert post.call_count == 2
        assert ReminderDelivery.objects.get().outcome == "sent"
        body = post.call_args.kwargs["json"]
        assert body["to"] == [{"email": user.email}]
        assert "https://site.invalid/performance-hub/" in body["textContent"]


def test_new_signup_no_implicit_opt_in():
    from secrets import token_urlsafe

    from django.core.cache import cache

    from apps.accounts.test_auth import code

    cache.clear()
    email = "new@local.test"
    password = token_urlsafe(20)
    c = APIClient()
    result = c.post(
        base + "auth/signup/",
        dict(
            email=email,
            password=password,
            confirmation=password,
            name="New",
            age=20,
            enabled=True,
            profile=dict(level="Beginner", goals=[], enabled=True),
        ),
        format="json",
    )
    assert result.status_code == 201
    assert (
        c.post(base + "auth/login/", dict(email=email, password=password)).status_code
        == 200
    )
    assert c.post(base + "auth/verify/", dict(code=code())).status_code == 200
    assert c.get(url).json()["enabled"] is False
    assert not ReminderPreference.objects.exists()
