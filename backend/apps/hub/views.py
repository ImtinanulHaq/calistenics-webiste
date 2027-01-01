from datetime import date

from django.db import transaction
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework.decorators import api_view
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.accounts.models import User
from apps.accounts.security import limit

from .analytics import body_trends, overview, plan_progress, report, skill_progress
from .calendar import change_rest
from .coach import answer, configured
from .devices import active
from .journal import DAY, check, pack, save, today, training_zone
from .models import Record, ReminderDelivery, ReminderPreference
from .progression import progression
from .reminders import configure, describe


@extend_schema(request=dict, responses=dict)
@api_view(["GET", "POST", "DELETE"])
def hub(request, action):
    if (
        not request.hub_scope
        or request.user.role != "member"
        or not request.session.get("email_verified")
        or not active(request)
    ):
        raise PermissionDenied("Sign out and verify your email again.")
    user = request.user
    pref = ReminderPreference.objects.filter(owner=user).first() or ReminderPreference(
        owner=user
    )
    token = training_zone.set(pref.zone)
    try:
        return handle(request, action, user, pref)
    finally:
        training_zone.reset(token)


def handle(request, action, user, pref):
    rows = Record.objects.filter(owner=user)
    args = request.query_params
    chats = rows.filter(kind="chat")
    if thread := args.get("thread"):
        chats = (
            chats.filter(data__thread__isnull=True)
            | chats.filter(data__thread="default")
            if thread == "default"
            else chats.filter(data__thread=thread)
        )
    if args.get("owner", str(user.pk)) != str(user.pk):
        raise PermissionDenied("Account changed. Reload before continuing.")
    if request.method in ("POST", "DELETE") and not isinstance(request.data, dict):
        raise ValidationError("Expected a JSON object.")
    if action == "reminders":
        if request.method == "GET":
            return Response(describe(user, pref))
        if request.method == "POST":
            return Response(configure(user, request.data))
        raise ValidationError("Invalid operation.")
    if request.method == "POST" and action == "rest":
        limit("journal" + str(user.pk), 90, 60)
        return Response(change_rest(user, request.data, today()))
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
            item["data"]["answer"] = answer(
                user, item["data"]["question"], item["data"]["thread"]
            )
        return Response(pack(save(user, item)))
    if request.method == "DELETE" and action in ["chat", "erase", "entry"]:
        with transaction.atomic():
            User.objects.select_for_update().get(pk=user.pk)
            if action == "erase":
                limit("erase" + str(user.pk), 5, 900)
                pwd = request.data.get("password")
                if (
                    not isinstance(pwd, str)
                    or len(pwd) > 128
                    or not user.check_password(pwd)
                ):
                    raise ValidationError("Check your password.")
                rows.filter(kind__in=["revision", "split"]).delete()
                rows.filter(kind__in=["practice", "workout"]).delete()
                rows.delete()
                ReminderPreference.objects.filter(owner=user).delete()
                ReminderDelivery.objects.filter(owner=user).delete()
            elif action == "chat":
                chats.delete()
            else:
                target = get_object_or_404(rows, pk=args.get("id"))
                if target.kind not in ["body", "meal", "workout", "practice"]:
                    raise ValidationError("This entry cannot be deleted here.")
                rows.filter(kind="revision", parent=target).delete()
                target.delete()
        return Response({"ok": True})
    if request.method != "GET":
        raise ValidationError("Invalid operation.")
    if action == "plan-progress":
        return Response(plan_progress(rows, today()))
    if action == "plans":
        return Response(
            [pack(x) for x in rows.filter(kind="plan").order_by("-created")]
        )
    if action == "summary":
        current = today()
        records = []
        for row in rows.filter(kind__in=["profile", "plan", "skill"]).order_by(
            "-created"
        ):
            item = pack(row)
            if (
                args.get("compact") == "1"
                and row.kind == "plan"
                and row.data.get("end", "") < str(current)
            ):
                # Keep identity and labels for history. Full rows are required before editing.
                item["data"] = {
                    k: v for k, v in row.data.items() if k in ("name", "status", "end")
                }
            records.append(item)
        return Response(
            dict(today=current, zone=pref.zone, ai=configured(), records=records)
        )
    if action == "export":
        limit("export" + str(user.pk), 6, 3600)
        return Response([pack(x) for x in rows.iterator()])
    if action == "threads":
        titles = {}
        for data in (
            chats.order_by("-created").values_list("data", flat=True).iterator()
        ):
            titles.setdefault(data.get("thread", "default"), data["question"][:60])
        return Response(list(titles.items()))
    if action == "dashboard":
        end = today()
        return Response(report(user, end - 29 * DAY, end, dashboard=True))
    if action == "overview":
        return Response(overview(rows))
    if action == "chat":
        return Response([pack(x) for x in chats.order_by("-created")[:40]][::-1])
    if action in ["history", "report", "splits"]:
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
        if action == "splits":
            past = {}
            for r in rows.filter(kind="split", day__gt=start).order_by("day"):
                if str(r.parent_id) not in past:
                    past[str(r.parent_id)] = [
                        x for x in r.data["schedule"] if x["weekday"] == start.weekday()
                    ]
            return Response(past)
        if action == "report":
            if args.get("section") == "progression":
                return Response(progression(rows, args, start, end))
            if args.get("section") == "skills":
                return Response(skill_progress(rows, start, end))
            if args.get("section") == "body":
                return Response(body_trends(rows, start, end))
            return Response(report(user, start, end, section=args.get("section")))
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
