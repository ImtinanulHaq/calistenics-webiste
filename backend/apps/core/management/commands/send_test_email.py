from django.core.mail import send_mail
from django.core.management.base import BaseCommand, CommandError
from django.core.validators import validate_email


class Command(BaseCommand):
    help = "Send one delivery test to your inbox."

    def add_arguments(self, parser):
        parser.add_argument("address", nargs="?")

    def handle(self, **options):
        address = options["address"] or input("Your test inbox: ").strip()
        try:
            validate_email(address)
            send_mail(
                "Delivery check",
                "Test message received. No action required.",
                None,
                [address],
            )
        except Exception:
            raise CommandError(
                "Delivery failed. Check the address, verified sender, API key, network and daily quota."
            ) from None
        self.stdout.write("Accepted for sending. Check the inbox and spam folder.")
