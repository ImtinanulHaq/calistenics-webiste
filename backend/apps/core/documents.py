import base64
import re
from io import BytesIO

from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.views.decorators.http import require_safe
from pypdf import PdfReader
from rest_framework.exceptions import ValidationError

from .models import ProgramPDF


def save_pdf(entry, encoded):
    if entry.kind != "programs" or not isinstance(encoded, str):
        raise ValidationError("Attach documents to programs only.")
    if not encoded:
        ProgramPDF.objects.filter(program=entry).delete()
        return
    try:
        raw = base64.b64decode(encoded, validate=True)
    except ValueError:
        raise ValidationError("Invalid PDF encoding.") from None
    end = re.search(rb"startxref\s+(\d{1,10})\s+%%EOF\s*$", raw)
    if (
        len(raw) > 5_000_000
        or not re.match(rb"%PDF-[12]\.\d", raw)
        or not end
        or int(end[1]) >= len(raw)
        or b"obj" not in raw
        or re.search(rb"/(JavaScript|JS|Launch|EmbeddedFile|Encrypt|OpenAction)\b", raw)
    ):
        raise ValidationError(
            "Use a valid, unencrypted PDF without scripts or embedded files, up to 5 MB."
        )
    try:
        reader = PdfReader(BytesIO(raw), strict=True)
        root = reader.root_object
        if (
            reader.is_encrypted
            or "/OpenAction" in root
            or "/AA" in root
            or reader.attachments
            or not 1 <= len(reader.pages) <= 500
        ):
            raise ValueError
    except Exception:
        raise ValidationError(
            "Choose a readable PDF with 1–500 pages and no attachments."
        ) from None
    ProgramPDF.objects.update_or_create(program=entry, defaults={"data": raw})


@require_safe
def download(request, slug):
    doc = get_object_or_404(
        ProgramPDF,
        program__slug=slug,
        program__kind="programs",
        program__published=True,
        program__deleted=False,
    )
    response = HttpResponse(bytes(doc.data), content_type="application/pdf")
    response["Content-Disposition"] = f'attachment; filename="{slug}.pdf"'
    response["X-Content-Type-Options"] = "nosniff"
    response["Content-Security-Policy"] = "sandbox; default-src 'none'"
    return response
