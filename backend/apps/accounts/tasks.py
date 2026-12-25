import logging
import secrets
from datetime import timedelta

from celery import shared_task
from django.conf import settings
from django.contrib.sessions.models import Session
from django.core.mail import EmailMultiAlternatives
from django.utils.html import format_html
from django.utils.timezone import now

from .models import Challenge, User
from .security import digest


def send(address, subject, body):
    from apps.core.models import brand

    name = brand()["name"]
    msg = EmailMultiAlternatives(
        f"{name} · {subject}", name + "\n\n" + body, to=[address]
    )
    msg.attach_alternative(
        format_html(
            '<div style="background:white;color:#15181d;padding:24px"><strong>{}</strong><p>{}</p></div>',
            name,
            body,
        ),
        "text/html",
    )
    msg.send()


@shared_task(bind=True, max_retries=3, ignore_result=True)
def deliver(self, address="", subject="", body="", challenge=None):
    try:
        if challenge:
            c = Challenge.objects.filter(
                pk=challenge,
                verified=False,
                attempts__lt=5,
                created__gt=now() - timedelta(minutes=10),
            ).first()
            if not c:
                return
            address = c.email
            exists = User.objects.filter(email=address).exists()
            if c.purpose in ["signup", "email"] and exists:
                send(
                    address,
                    "Account notice",
                    "You already have an account. Sign in or request a password reset.",
                )
                return
            if c.purpose == "reset" and not exists:
                return
            code = f"{secrets.randbelow(1000000):06d}"
            if not Challenge.objects.filter(pk=c.pk, verified=False).update(
                digest=digest(str(c.pk) + code)
            ):
                return
            subject = "Verification code"
            body = f"Your {c.purpose} code is {code}. It expires 10 minutes after your request. Never share it."
        send(address, subject, body)
    except Exception:
        logging.error("Mail delivery failed")
        if getattr(settings, "INLINE_JOBS", False):
            return
        raise self.retry(
            exc=RuntimeError("Delivery failed"),
            countdown=20 * (self.request.retries + 1),
        ) from None


@shared_task
def cleanup():
    Challenge.objects.filter(created__lt=now() - timedelta(hours=24)).delete()
    Session.objects.filter(expire_date__lt=now()).delete()
