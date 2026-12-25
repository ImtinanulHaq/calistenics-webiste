from django.core.management import call_command
from django.core.management.base import BaseCommand
from django.db import connection


class Command(BaseCommand):
    help = "Serialise Render deploys and keep tables outside the exposed public schema."

    def handle(self, **options):
        with connection.cursor() as cur:
            cur.execute("SELECT pg_advisory_lock(9832751)")
            try:
                cur.execute("CREATE SCHEMA IF NOT EXISTS fitness")
                cur.execute("REVOKE ALL ON SCHEMA fitness FROM PUBLIC")
                for role in ("anon", "authenticated"):
                    cur.execute("SELECT 1 FROM pg_roles WHERE rolname=%s", [role])
                    if cur.fetchone():
                        cur.execute(f"REVOKE ALL ON SCHEMA fitness FROM {role}")
                call_command("migrate", interactive=False)
                call_command("createcachetable", verbosity=0)
                cur.execute("""CREATE TABLE IF NOT EXISTS fitness.request_limits (
                    id text PRIMARY KEY, hits integer NOT NULL, expires timestamptz NOT NULL)""")
                from apps.core.models import Seed

                if not Seed.objects.filter(key="bootstrap/v1").exists():
                    call_command("seed")
                    Seed.objects.get_or_create(key="bootstrap/v1")
            finally:
                cur.execute("SELECT pg_advisory_unlock(9832751)")
