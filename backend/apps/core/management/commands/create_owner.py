from getpass import getpass

from django.core.management.base import BaseCommand, CommandError
from django.core.validators import validate_email

from apps.accounts.models import User
from apps.accounts.security import password


class Command(BaseCommand):
    def handle(self, *args, **kwargs):
        address = input("Owner email: ").strip().lower()
        validate_email(address)
        value = password(getpass("Password: "), True)
        if value != getpass("Repeat: "):
            raise CommandError("Mismatch")
        user = User(email=address, name="Owner", role="owner")
        user.set_password(value)
        user.save(force_insert=True)
