from django.core.management.base import BaseCommand
from django.core.validators import validate_email

from apps.accounts.tasks import deliver


class Command(BaseCommand):
    def add_arguments(self, parser):
        parser.add_argument("address")

    def handle(self, address, **kwargs):
        validate_email(address)
        deliver.delay(address, "Delivery test", "Your mail configuration is working.")
