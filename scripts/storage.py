"""Stream only application media between a private S3 bucket and age."""

import mimetypes
import re
import sys
import tarfile

import django
from django.core.files.storage import default_storage

django.setup()
bucket = default_storage.bucket


def validate(name):
    if not re.fullmatch(
        r"(?:(?:defaults/)?[a-zA-Z0-9_-]+|loops/[0-9a-f]{32})\.(webp|mp4)"
        r"|originals/[0-9a-f]{32}\.(?:jpe?g|png|webp)",
        name,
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
            mime = mimetypes.guess_type(member.name)[0] or "application/octet-stream"
            with archive.extractfile(member) as stream:
                bucket.put_object(Key=member.name, Body=stream.read(), ContentType=mime)
    sys.stdin.buffer.read()
