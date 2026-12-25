from getpass import getpass

from django.core.exceptions import ValidationError as InvalidEmail
from django.core.management.base import BaseCommand, CommandError
from django.core.validators import validate_email
from django.db import DatabaseError, IntegrityError, transaction
from rest_framework.exceptions import ValidationError

from apps.accounts.models import User
from apps.accounts.security import Unavailable, password


class Command(BaseCommand):
    help = "Create a new owner with a unique email and a 15–128 character passphrase."

    def handle(self, *args, **kwargs):
        try:
            self.create()
        except DatabaseError:
            raise CommandError(
                "Database unavailable. Check the db service and migrations before retrying."
            ) from None

    def create(self):
        try:
            address = self.read_address()
            value = self.read_password()
        except (KeyboardInterrupt, EOFError):
            raise CommandError("Cancelled. No account was created.") from None

        user = User(email=address, name="Owner", role="owner")
        user.set_password(value)
        try:
            with transaction.atomic():
                user.save(force_insert=True)
        except IntegrityError:
            raise CommandError(
                "This email is already registered. No changes made."
            ) from None
        self.stdout.write(
            self.style.SUCCESS("Owner created. Sign in at /login, then open /admin.")
        )

    def read_address(self):
        while True:
            address = input("Owner email: ").strip().lower()
            try:
                validate_email(address)
            except InvalidEmail:
                self.stderr.write("Enter a valid email address.")
                continue
            if User.objects.filter(email__iexact=address).exists():
                raise CommandError(
                    "This email is already registered. Sign in or reset your password. "
                    "No account or role was changed."
                )
            return address

    def read_password(self):
        self.stdout.write(
            "Use 15 to 128 characters. Spaces are allowed. Typing stays hidden."
        )
        while True:
            try:
                value = password(getpass("Password: "), staff=True)
            except ValidationError as exc:
                self.stderr.write(f"{exc.detail[0]} Try again.")
                continue
            except Unavailable:
                raise CommandError(
                    "Password breach check unavailable. Check the backend's internet connection "
                    "and retry. No account was created."
                ) from None
            if value == getpass("Repeat password: "):
                return value
            self.stderr.write("Passwords did not match. Enter both again.")
