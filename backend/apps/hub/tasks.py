from celery import shared_task

from .reminders import run_due


@shared_task
def workout_reminders():
    run_due()
