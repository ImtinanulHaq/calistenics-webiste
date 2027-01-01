"""Gunicorn hook for the single Render web instance without a Celery worker."""

import logging
from threading import Thread
from time import sleep, time


def post_worker_init(worker):
    from django.db import connections

    from apps.hub.reminders import run_due

    def tick():
        while worker.alive:
            try:
                run_due()
            except Exception as exc:
                logging.error("Reminder check unavailable (%s)", type(exc).__name__)
            finally:
                connections.close_all()
            sleep(60 - time() % 60)

    Thread(target=tick, name="workout-reminders", daemon=True).start()
