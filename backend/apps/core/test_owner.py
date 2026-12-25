from io import StringIO
from unittest.mock import patch

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError

from apps.accounts.models import User
from apps.accounts.security import Unavailable

pytestmark = pytest.mark.django_db
command = "apps.core.management.commands.create_owner"


def test_retry_without_traceback():
    out, err = StringIO(), StringIO()
    value = "long test phrase with spaces"
    with (
        patch("builtins.input", side_effect=["invalid", "Owner@example.org"]),
        patch(
            command + ".getpass",
            side_effect=["short", "x" * 129, value, "mismatch", value, value],
        ),
    ):
        call_command("create_owner", stdout=out, stderr=err)
    owner = User.objects.get()
    assert owner.role == "owner" and owner.email == "owner@example.org"
    assert owner.check_password(value)
    assert err.getvalue().count("15 to 128") == 2
    assert "did not match" in err.getvalue()
    assert "Owner created" in out.getvalue()
    assert value not in out.getvalue() + err.getvalue()


def test_no_promotion():
    user = User.objects.create(email="existing@example.org", name="Member")
    with (
        patch("builtins.input", return_value=user.email.upper()),
        pytest.raises(CommandError, match="already registered"),
    ):
        call_command("create_owner")
    user.refresh_from_db()
    assert user.role == "member"


def test_unavailable():
    with (
        patch("builtins.input", return_value="owner@example.org"),
        patch(command + ".getpass", return_value="long test phrase"),
        patch(command + ".password", side_effect=Unavailable()),
        pytest.raises(CommandError, match="check unavailable"),
    ):
        call_command("create_owner")
    assert not User.objects.exists()
