from datetime import date

from django.db import transaction
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework.decorators import api_view
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.accounts.security import limit

from .analytics import report
from .coach import answer, configured
from .journal import DAY, check, pack, save, today
from .models import Record


@extend_schema(request=dict, responses=dict)
@api_view(["GET", "POST", "DELETE"])
def hub(request, action):
    if not request.session.get("email_verified"):
        raise PermissionDenied("Sign out and verify your email again.")
    user = request.user
    rows = Record.objects.filter(owner=user)
    args = request.query_params
    if args.get("owner", str(user.pk)) != str(user.pk):
        raise PermissionDenied("Account changed. Reload before continuing.")
    if request.method in ("POST", "DELETE") and not isinstance(request.data, dict):
        raise ValidationError("Expected a JSON object.")
    if request.method == "POST" and action == "save":
        limit("journal" + str(user.pk), 90, 60)
        item = check(request.data)
        if item["kind"] == "chat":
            if (
                item["version"]
                or item.get("parent")
                or item.get("source")
                or item["day"] != today()
            ):
                raise ValidationError("Start a new message for today.")
            if previous := rows.filter(kind="chat", pk=item["id"]).first():
                return Response(pack(previous))
            item["data"]["answer"] = answer(user, item["data"]["question"])
        return Response(pack(save(user, item)))
    if request.method == "DELETE" and action in ["chat", "erase", "entry"]:
        with transaction.atomic():
            if action == "erase":
                limit("erase" + str(user.pk), 5, 900)
                pwd = request.data.get("password")
                if (
                    not isinstance(pwd, str)
                    or len(pwd) > 128
                    or not user.check_password(pwd)
                ):
                    raise ValidationError("Check your password.")
                rows.filter(kind="revision").delete()
                rows.filter(kind__in=["practice", "workout"]).delete()
                rows.delete()
            elif action == "chat":
                rows.filter(kind="chat").delete()
            else:
                target = get_object_or_404(rows, pk=args.get("id"))
                if target.kind not in ["body", "meal", "workout", "practice"]:
                    raise ValidationError("This entry cannot be deleted here.")
                rows.filter(kind="revision", parent=target).delete()
                target.delete()
        return Response({"ok": True})
    if request.method != "GET":
        raise ValidationError("Invalid operation.")
    if action == "summary":
        return Response(
            dict(
                today=today(),
                ai=configured(),
                records=[
                    pack(x)
                    for x in rows.filter(
                        kind__in=["profile", "plan", "skill"]
                    ).order_by("-created")
                ],
            )
        )
    if action == "export":
        limit("export" + str(user.pk), 6, 3600)
        return Response([pack(x) for x in rows.iterator()])
    if action == "chat":
        return Response(
            [pack(x) for x in rows.filter(kind="chat").order_by("-created")[:40]][::-1]
        )
    if action in ["history", "report"]:
        try:
            end = date.fromisoformat(args.get("end", str(today())))
            start = date.fromisoformat(args.get("start", str(end - 29 * DAY)))
            page = int(args.get("page", 0))
        except (ValueError, OverflowError):
            raise ValidationError("Invalid range.") from None
        if (
            start.year < 1900
            or end.year > 2200
            or start > end
            or (end - start).days > 366
            or not 0 <= page <= 100000
        ):
            raise ValidationError("Select up to a year.")
        if action == "report":
            return Response(report(user, start, end))
        results = rows.filter(
            day__range=(start, end),
            kind__in=["workout", "practice", "meal", "body", "revision"],
        )
        if args.get("kind"):
            results = results.filter(kind=args["kind"])
        if args.get("parent"):
            results = results.filter(parent_id=args["parent"])
        return Response(
            [
                pack(x)
                for x in results.order_by("-day", "-created")[
                    page * 40 : page * 40 + 40
                ]
            ]
        )
    raise ValidationError("Unknown section.")
