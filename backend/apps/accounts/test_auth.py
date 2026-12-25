import re
from datetime import timedelta

import pytest
from django.core import mail
from django.core.cache import cache
from django.utils.timezone import now
from rest_framework.test import APIClient

from .models import Challenge, User

pytestmark = pytest.mark.django_db(transaction=True)


@pytest.fixture
def call():
    cache.clear()
    client = APIClient()

    def post(action, **data):
        return client.post("/api/v1/auth/" + action + "/", data, format="json")

    return post


person = dict(name="Test", email="Test@example.org", age=21)


def code():
    return re.search(r"\b\d{6}\b", mail.outbox[-1].body)[0]


def test_signup(call):
    assert call("signup", **person, role="owner").status_code == 200
    assert not User.objects.exists()
    token = code()
    assert call("verify", code=token).status_code == 200
    assert call("verify", code=token).status_code == 400
    assert call("finish", new_password="tiny").status_code == 400
    assert call("finish", new_password="a long test phrase here").status_code == 200
    assert User.objects.get().role == "member"
    assert call("logout").status_code == 200
    assert (
        call(
            "login", email=person["email"], password="a long test phrase here"
        ).status_code
        == 200
    )
    assert call("revoke", password="a long test phrase here").status_code == 200


def test_expiry(call):
    call("signup", **person)
    assert call("resend").status_code == 429
    token = code()
    for _ in range(5):
        assert call("verify", code="invalid").status_code == 400
    assert call("verify", code=token).status_code == 400
    cache.clear()
    call("signup", **person)
    Challenge.objects.update(created=now() - timedelta(minutes=11))
    assert call("verify", code=code()).status_code == 400


def test_csrf():
    assert (
        APIClient(enforce_csrf_checks=True)
        .post("/api/v1/auth/signup/", person)
        .status_code
        == 403
    )


def account(role="member"):
    u = User(email=person["email"].lower(), name="Test", age=21, role=role)
    u.set_password("test-only-long-passphrase")
    u.save()
    return u


def test_staff(call):
    import pyotp

    u = account("admin")
    creds = {"email": u.email, "password": "test-only-long-passphrase"}
    assert call("login", **creds).json()["purpose"] == "staff"
    assert call("verify", code=code()).json()["next"] == "account"
    secret = call("enroll", **creds).json()["secret"]
    codes = call("enroll", **creds, code=pyotp.TOTP(secret).now()).json()["codes"]
    call("logout")
    assert call("login", **creds).json()["purpose"] == "totp"
    assert call("verify", code=codes[0]).status_code == 200
    call("logout")
    call("login", **creds)
    assert call("verify", code=codes[0]).status_code == 400
    u.refresh_from_db()
    assert secret not in u.factor and len(u.recovery) == 9


def test_reset_and_privacy(call):
    u = account()
    creds = {"email": u.email, "password": "test-only-long-passphrase"}
    other = APIClient()
    other.force_login(u)
    assert call("signup", **person).status_code == 200
    assert "already" in mail.outbox[-1].body
    cache.clear()
    assert call("reset", email=u.email).json() == {
        "next": "verify-otp",
        "purpose": "reset",
    }
    assert call("verify", code=code()).status_code == 200
    value = "updated-test-long-phrase"
    assert call("finish", new_password=value).status_code == 200
    assert other.get("/api/v1/me/").status_code == 403
    assert call("login", **creds).status_code == 400
    creds["password"] = value
    assert call("login", **creds).status_code == 200
    assert call("email", email="updated@example.org", password=value).status_code == 200
    assert call("verify", code=code()).status_code == 200
    assert call("password", password=value, new_password=value + "a").status_code == 200
    assert call("delete", password=value + "a").status_code == 200
    assert not User.objects.exists()


def test_limits(call, monkeypatch):
    from .security import digest

    for _ in range(5):
        cache.delete(digest("cooldown" + person["email"].lower()))
        assert call("reset", email=person["email"]).status_code == 200
    cache.delete(digest("cooldown" + person["email"].lower()))
    assert call("reset", email=person["email"]).status_code == 429
    assert not mail.outbox

    def down(*args):
        raise ConnectionError()

    monkeypatch.setattr(cache, "add", down)
    assert call("login", email=person["email"], password="random").status_code == 503


def test_lockout(call):
    for _ in range(4):
        assert call("login", email=person["email"], password="bad").status_code == 400
    res = call("login", email=person["email"], password="bad")
    assert res.status_code == 429 and "Retry-After" in res


def test_youth(call):
    assert call("signup", **(person | {"age": 12})).status_code == 400
    assert call("signup", **(person | {"age": 16})).status_code == 400
    assert (
        call(
            "signup", **(person | {"age": 16, "guardian": "Recorded consent"})
        ).status_code
        == 200
    )


def test_resend_and_cleanup(call):
    from .tasks import cleanup

    call("signup", **person)
    first = Challenge.objects.get()
    cache.clear()
    assert call("resend").status_code == 200
    assert not Challenge.objects.filter(pk=first.pk).exists()
    assert APIClient().post("/api/v1/auth/verify/", {"code": code()}).status_code == 400
    Challenge.objects.update(created=now() - timedelta(hours=25))
    cleanup()
    assert not Challenge.objects.exists()


def test_breach_guard(settings):
    import hashlib
    from unittest.mock import patch

    from rest_framework.exceptions import ValidationError

    from .security import Unavailable, password

    settings.BREACH_CHECK = True
    value = "a deliberately exposed test password"
    key = hashlib.sha1(value.encode(), usedforsecurity=False).hexdigest().upper()
    with patch("apps.accounts.security.requests.get") as get:
        get.return_value.text = key[5:] + ":1"
        with pytest.raises(ValidationError):
            password(value)
        assert get.call_args.args[0].endswith(key[:5])
        get.return_value.text = key[5:] + ":0"
        assert password(value) == value
        get.side_effect = TimeoutError
        with pytest.raises(Unavailable):
            password(value)
