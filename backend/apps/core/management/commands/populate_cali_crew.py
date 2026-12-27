"""Populate the editorial catalogue without modifying accounts or media."""

import json
from collections import Counter, defaultdict
from pathlib import Path

from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.db import DatabaseError, connection, transaction
from django.utils import timezone

from apps.core.models import Entry

SOURCE = Path(__file__).resolve().parents[2] / "crew.json"
FIELDS = {
    "title",
    "body",
    "details",
    "category",
    "steps",
    "position",
    "guide",
    "link",
    "sample",
    "featured",
}
SECTIONS = {
    "pages",
    "homepage",
    "programs",
    "skills",
    "locations",
    "settings",
    "navigation",
    "community",
    "athletes",
    "faq",
}


class Command(BaseCommand):
    help = "Create missing Cali Crew content. Review --dry-run --update before replacing managed fields."

    def add_arguments(self, parser):
        parser.add_argument("--dry-run", action="store_true")
        parser.add_argument(
            "--update",
            action="store_true",
            help="Apply listed editorial fields to matching records.",
        )
        parser.add_argument(
            "--confirm-host", help="Exact database host for non-local writes."
        )

    def handle(self, **options):
        db = connection.settings_dict
        host = db["HOST"]
        self.stdout.write(
            f"Target {connection.vendor} {host or 'local'} / {db['NAME']}"
        )
        local = connection.vendor == "sqlite" or host in (
            "db",
            "localhost",
            "127.0.0.1",
        )
        if (
            not local
            and not options["dry_run"]
            and (not host or options["confirm_host"] != host)
        ):
            raise CommandError(
                "Review the dry run and pass --confirm-host with the reported host."
            )
        try:
            with transaction.atomic():
                if connection.vendor == "postgresql" and not local:
                    with connection.cursor() as cursor:
                        cursor.execute("SELECT current_schema()")
                        if cursor.fetchone()[0] != "fitness":
                            raise CommandError("Expected the private fitness schema.")
                counts = self.populate(options["dry_run"], options["update"])
        except (DatabaseError, ValidationError, ValueError, KeyError) as exc:
            raise CommandError(
                f"Failed to populate content ({type(exc).__name__}). No changes committed."
            ) from exc
        prefix = "Dry run" if options["dry_run"] else "Committed"
        self.stdout.write(
            f"{prefix} · created {counts['create']}, updated {counts['update']}, skipped {counts['skip']}, failed 0"
        )

    def populate(self, dry, update):
        data = json.loads(SOURCE.read_text(encoding="utf8"))
        if not data.keys() <= SECTIONS:
            raise CommandError("Unexpected catalogue section.")
        records = Entry.objects.filter(kind__in=data.keys())
        if not dry:
            records = records.select_for_update()
        current = {(entry.kind, entry.slug): entry for entry in records}
        creates, changes, counts = [], defaultdict(list), Counter()
        for kind, group in data.items():
            for slug, fields in group.items():
                key = (kind, slug)
                item = current.get(key)
                if not fields.keys() <= FIELDS:
                    raise CommandError(f"Invalid fields for {kind}/{slug}")
                if "guide" in fields:
                    fields["guide"] = "\n".join(fields["guide"])
                if kind == "locations" and slug == "training-spot":
                    fields["published"] = True
                if not item and "title" in fields:
                    action = "create"
                    item = Entry(kind=kind, slug=slug, published=True)
                    creates.append(item)
                elif item and not item.deleted and update:
                    fields = {k: v for k, v in fields.items() if getattr(item, k) != v}
                    action = "update" if fields else "skip"
                    if fields:
                        changes[tuple(fields)].append(item)
                else:
                    action = "skip"
                counts[action] += 1
                self.stdout.write(
                    f"{action} {kind}/{slug} "
                    + (", ".join(fields) if action == "update" else "")
                )
                if action == "skip":
                    continue
                for name, value in fields.items():
                    setattr(item, name, value)
                item.updated = timezone.now()
                item.clean_fields(
                    exclude=[
                        "image",
                        "location",
                        "video",
                        "starts",
                        "capacity",
                        "price",
                    ]
                )
        if not dry:
            Entry.objects.bulk_create(creates)
            for names, rows in changes.items():
                Entry.objects.bulk_update(rows, [*names, "updated"])
        return counts
