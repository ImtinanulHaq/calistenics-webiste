from django.db import DatabaseError, IntegrityError
from drf_spectacular.utils import extend_schema
from rest_framework.decorators import api_view
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from apps.accounts.security import limit

from ..models import ImportBatch, live
from ..services import allowed
from .engine import process, summary, undo
from .media import stage
from .schema import GROUPS, document, schema


@extend_schema(request=dict, responses=dict)
@api_view(["GET", "POST"])
def imports(request, action):
    allowed(request.user, "settings")
    if request.method == "GET":
        if action == "history":
            return Response(
                [
                    summary(b)
                    for b in ImportBatch.objects.defer("changes").order_by("-created")[
                        :100
                    ]
                ]
            )
        if action == "templates":
            return Response(
                {
                    k: (spec := schema(k))
                    | {"document": document(spec, k)}
                    | {
                        "slugs": list(
                            live().filter(kind=k).values_list("slug", flat=True)
                        )
                        if k in ("homepage", "settings", "pages")
                        else []
                    }
                    for k in GROUPS
                }
            )
        raise ValidationError("Choose templates or history.")
    # The request carries escaped JSON text plus per-record review decisions.
    length = request.META.get("CONTENT_LENGTH") or ""
    if not length.isdecimal() or len(length) > 8 or int(length) > 2_100_000:
        return Response({"error": "Choose a JSON file up to 1 MB."}, 413)
    if not isinstance(request.data, dict):
        raise ValidationError("Choose a JSON import file.")
    limit("content-import:" + str(request.user.pk), 200, 3600)
    try:
        if action == "rollback":
            return Response(undo(request))
        kind = request.data.get("section")
        if not isinstance(kind, str) or kind not in GROUPS:
            raise ValidationError("Choose an available import section.")
        allowed(request.user, kind)
        if action == "photo":
            if request.data.get("rights") is not True:
                raise ValidationError("Confirm the right to publish these images.")
            stage(request.user, request.data.get("url"))
            return Response({"ready": True})
        if action not in ("preview", "confirm"):
            raise ValidationError("Choose preview or confirm.")
        return Response(process(request, kind, action == "confirm"))
    except IntegrityError:
        return Response(
            {
                "error": "A record conflicts with another change. Nothing was imported. Review again."
            },
            409,
        )
    except DatabaseError:
        return Response(
            {
                "error": "Database unavailable. Check import history before trying again."
            },
            503,
        )
