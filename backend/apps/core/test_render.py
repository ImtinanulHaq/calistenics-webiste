from unittest.mock import Mock, patch

import pytest
from django.core.mail import EmailMessage
from django.http import HttpResponse
from django.test import RequestFactory

from apps.accounts.security import ip
from apps.accounts.tasks import deliver
from config.brevo import Backend
from config.edge import Headers
from config.jobs import FinishMail, dispatch


def test_ingress(settings):
    settings.RENDER_PUBLIC = True
    request = RequestFactory().get(
        "/", HTTP_X_REAL_IP="192.0.2.1", HTTP_X_FORWARDED_FOR="192.0.2.2"
    )
    assert ip(request) == "127.0.0.1"
    request.META["HTTP_CF_CONNECTING_IP"] = "203.0.113.1"
    assert ip(request) == "203.0.113.1"
    request.META["HTTP_CF_CONNECTING_IP"] = "203.0.113.1, 192.0.2.1"
    assert ip(request) == "127.0.0.1"


def test_health_no_database():
    response = Headers(None)(RequestFactory().get("/healthz"))
    assert response.status_code == 200


@pytest.mark.django_db
def test_notification_after_response(settings):
    settings.INLINE_JOBS = True

    def view(request):
        dispatch(deliver, challenge="test")
        return HttpResponse("accepted")

    with patch.object(deliver, "run") as send:
        result = FinishMail(view)(None)
        send.assert_not_called()
        result.close()
        send.assert_called_once_with(challenge="test")


def test_provider_quota_and_failure(settings):
    settings.MAIL_LIMIT = 2
    settings.BREVO_KEY = "mock"
    msg = EmailMessage("Title", "Body", to=["test@example.test"])
    with (
        patch("apps.accounts.security.counter", side_effect=[1, 2, 3]),
        patch(
            "config.brevo.requests.post",
            side_effect=[Mock(status_code=201), Mock(status_code=429)],
        ) as post,
    ):
        assert Backend().send_messages([msg]) == 1
        with pytest.raises(RuntimeError, match="429"):
            Backend().send_messages([msg])
        with pytest.raises(RuntimeError, match="budget"):
            Backend().send_messages([msg])
        assert post.call_count == 2
