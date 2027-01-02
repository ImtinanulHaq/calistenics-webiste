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


def test_registration_disabled(call):
    assert call("signup", **person, role="owner").status_code == 403
    assert not Challenge.objects.exists() and not User.objects.exists()


def test_expiry(call):
    account()
    call("reset", **person)
    assert call("resend").status_code == 429
    token = code()
    for _ in range(5):
        assert call("verify", code="invalid").status_code == 400
    assert call("verify", code=token).status_code == 400
    cache.clear()
    call("reset", **person)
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
    cache.clear()
    assert call("login", **creds).json()["purpose"] == "totp"
    assert call("verify", code=codes[0]).json()["purpose"] == "staff"
    assert call("verify", code=code()).json()["next"] == "account"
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
    assert call("verify", code=code()).json()["next"] == "account"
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


def test_old_signup_cannot_finish(call):
    assert call("finish", new_password="cannot sign up with this").status_code == 400


def test_resend_and_cleanup(call):
    from .tasks import cleanup

    account()
    call("reset", **person)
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


def device_post(client, action, **data):
    return client.post(f"/api/v1/auth/{action}/", data, format="json")


def device_login(client, user, remember=False):
    cache.clear()
    return device_post(
        client,
        "login",
        email=user.email,
        password="test-only-long-passphrase",
        remember=remember,
    )


def enroll_device(client, user):
    assert device_login(client, user, True).data["purpose"] == "staff"
    return device_post(client, "verify", code=code())


def test_device_opt_in_and_rotation(settings):
    from .devices import cookie
    from .models import AdminDevice

    user = account("owner")
    client = APIClient()
    name = cookie(user)
    assert device_login(client, user).data["purpose"] == "staff"
    device_post(client, "verify", code=code(), remember=True)
    assert name not in client.cookies and not AdminDevice.objects.exists()
    device_post(client, "logout")
    assert device_login(client, user, True).data["purpose"] == "staff"
    assert device_post(client, "verify", code="bad").status_code == 400
    assert not AdminDevice.objects.exists()
    settings.SESSION_COOKIE_SECURE = True
    result = device_post(client, "verify", code=code())
    trusted = result.cookies[name]
    assert trusted["httponly"] and trusted["secure"] and trusted["samesite"] == "Strict"
    assert (
        trusted["path"] == "/api/v1/auth/" and 0 < int(trusted["max-age"]) <= 30 * 86400
    )
    expiry = AdminDevice.objects.get().expires
    assert trusted.value != AdminDevice.objects.get().digest
    assert device_post(client, "devices").data["devices"][0]["current"]
    device_post(client, "logout")
    assert device_post(client, "devices").status_code == 403
    count = len(mail.outbox)
    assert device_login(client, user).data["next"] == "account"
    assert client.cookies[name].value != trusted.value and len(mail.outbox) == count
    assert AdminDevice.objects.get().expires == expiry
    client.cookies.pop("sessionid")
    assert device_login(client, user).data["next"] == "account"
    replay = APIClient()
    replay.cookies[name] = trusted.value
    assert device_login(replay, user).data["purpose"] == "staff"
    assert device_login(APIClient(), user).data["purpose"] == "staff"


@pytest.mark.parametrize("event", ["expiry", "password", "suspend", "role", "version"])
def test_device_invalidation(event):
    from .models import AdminDevice

    user = account("admin")
    client = APIClient()
    enroll_device(client, user)
    if event == "expiry":
        AdminDevice.objects.update(expires=now() - timedelta(seconds=1))
    elif event == "password":
        user.set_password("test-only-long-passphrase")
        user.save()
    elif event == "suspend":
        user.active = False
        user.save()
    elif event == "role":
        user.role = "member"
        user.save()
    else:
        user.revoke()
    assert device_post(client, "devices").status_code == 403
    result = device_login(client, user)
    if event == "suspend":
        assert result.status_code == 400
    else:
        assert result.data["purpose"] == ("member" if event == "role" else "staff")


def test_device_revocation():
    user = account("editor")
    first, second = APIClient(), APIClient()
    enroll_device(first, user)
    enroll_device(second, user)
    rows = device_post(first, "devices").json()["devices"]
    assert len(rows) == 2 and all("digest" not in row for row in rows)
    other = next(row for row in rows if not row["current"])
    assert device_post(first, "forget", id=other["id"]).status_code == 200
    assert device_post(second, "devices").status_code == 403
    enroll_device(second, user)
    assert device_post(first, "forget-all").data["next"] == "login"
    for client in first, second:
        assert device_post(client, "devices").status_code == 403
        assert device_login(client, user).data["purpose"] == "staff"


def test_member_no_admin_trust():
    from .models import AdminDevice

    user = account()
    client = APIClient()
    assert device_login(client, user, True).data["purpose"] == "member"
    device_post(client, "verify", code=code())
    assert not AdminDevice.objects.exists()
    assert client.get("/api/v1/admin/media/").status_code == 403
    for action in ("devices", "forget", "forget-all"):
        assert device_post(client, action).status_code == 403


def test_admin_trust_separate_accounts_and_hub():
    from .devices import cookie
    from .models import AdminDevice

    client = APIClient()
    user = account("admin")
    other = User(email="second@example.test", name="Second", role="admin")
    other.set_password("test-only-long-passphrase")
    other.save()
    enroll_device(client, user)
    token = client.cookies[cookie(user)].value
    device = AdminDevice.objects.get()
    device_post(client, "logout")
    client.cookies[cookie(other)] = token
    assert device_login(client, other).data["purpose"] == "staff"
    device_post(client, "verify", code=code())
    assert device_post(client, "devices").data["devices"] == []
    device_post(client, "forget", id=str(device.pk))
    assert AdminDevice.objects.filter(pk=device.pk).exists()
    assert (
        client.post(
            "/api/v1/hub/auth/login/",
            {"email": user.email, "password": "test-only-long-passphrase"},
            format="json",
        ).status_code
        == 400
    )
    assert (
        device_post(client, "login", email=user.email, password="wrong").status_code
        == 400
    )
