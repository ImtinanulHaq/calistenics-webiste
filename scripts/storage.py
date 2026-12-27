"""Stream only application media between a private S3 bucket and age."""

import re
import sys
import tarfile

import django
from django.core.files.storage import default_storage

django.setup()
bucket = default_storage.bucket


def validate(name):
    if not re.fullmatch(
        r"(?:(?:defaults/)?[a-zA-Z0-9_-]+|loops/[0-9a-f]{32})\.(webp|mp4)", name
    ):
        raise ValueError("Unexpected object key. Use a dedicated app bucket.")


if sys.argv[1] == "backup":
    with tarfile.open(fileobj=sys.stdout.buffer, mode="w|") as archive:
        for obj in bucket.objects.all():
            validate(obj.key)
            member = tarfile.TarInfo(obj.key)
            member.size = obj.size
            with obj.get()["Body"] as stream:
                archive.addfile(member, stream)
else:
    if list(bucket.objects.limit(1)):
        raise SystemExit("Restore requires a new empty bucket.")
    with tarfile.open(fileobj=sys.stdin.buffer, mode="r|") as archive:
        for member in archive:
            validate(member.name)
            if not member.isfile() or member.size > 50_000_000:
                raise ValueError("Invalid archive entry.")
            mime = "image/webp" if member.name.endswith(".webp") else "video/mp4"
            with archive.extractfile(member) as stream:
                bucket.put_object(Key=member.name, Body=stream.read(), ContentType=mime)
    sys.stdin.buffer.read()
