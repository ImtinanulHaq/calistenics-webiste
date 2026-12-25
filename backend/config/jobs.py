"""Finish email after Gunicorn sends the response, in the same worker."""

import logging
from contextvars import ContextVar

from django.conf import settings

pending = ContextVar("pending", default=None)


def dispatch(task, *args, **kwargs):
    if not getattr(settings, "INLINE_JOBS", False):
        return task.delay(*args, **kwargs)
    if task.name == "apps.accounts.tasks.deliver" and pending.get() is not None:
        pending.get().append((task, args, kwargs))
        return None
    return task.run(*args, **kwargs)


class FinishMail:
    def __init__(self, get_response):
        self.next = get_response

    def __call__(self, request):
        jobs = []
        token = pending.set(jobs)
        try:
            response = self.next(request)
        finally:
            pending.reset(token)
        original = response.close

        def finish():
            try:
                for task, args, kwargs in jobs:
                    try:
                        task.run(*args, **kwargs)
                    except Exception:
                        logging.error(
                            "Email delivery failed. Check Brevo activity and quota."
                        )
            finally:
                original()

        response.close = finish
        return response
