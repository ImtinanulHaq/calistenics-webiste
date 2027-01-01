import os

import requests
from django.conf import settings
from django.core.mail.backends.base import BaseEmailBackend
from django.utils.timezone import now


class RateLimited(RuntimeError):
    """Brevo explicitly refused delivery. No message was accepted."""


class Backend(BaseEmailBackend):
    def send_messages(self, email_messages):
        from apps.accounts.security import counter

        sent = 0
        for msg in email_messages:
            if len(msg.recipients()) != 1:
                raise ValueError("One recipient per notification required.")
            data = {
                "sender": {
                    "name": os.getenv("SENDER_NAME", "Faisalabad Calisthenics"),
                    "email": settings.DEFAULT_FROM_EMAIL,
                },
                "to": [{"email": msg.recipients()[0]}],
                "subject": msg.subject,
                "textContent": msg.body,
            }
            if getattr(msg, "alternatives", None):
                data["htmlContent"] = msg.alternatives[0].content
            for attempt in range(2):
                if (
                    counter("mail-" + now().date().isoformat(), 172800)
                    > settings.MAIL_LIMIT
                ):
                    raise RuntimeError("Daily mail budget exhausted.")
                try:
                    response = requests.post(
                        "https://api.brevo.com/v3/smtp/email",
                        headers={"api-key": settings.BREVO_KEY},
                        json=data,
                        timeout=(2, 4),
                        allow_redirects=False,
                    )
                except requests.ConnectTimeout:
                    if attempt:
                        raise
                    continue
                if response.status_code == 429:
                    raise RateLimited("Brevo rejected email (HTTP 429).")
                if response.status_code != 201:
                    raise RuntimeError(
                        f"Brevo rejected email (HTTP {response.status_code})."
                    )
                sent += 1
                break
        return sent
