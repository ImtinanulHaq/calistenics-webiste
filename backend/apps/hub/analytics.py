from collections import Counter, defaultdict
from datetime import date

from .breakdown import Breakdown
from .calendar import resting
from .journal import DAY, between, today
from .models import Record


def status(d):
    if d["rest"]:
        return "Rest"
    states = {e["status"] for e in d["exercises"]}
    if states <= {"Completed", "Replaced"}:
        return "Completed"
    if states == {"Skipped"}:
        return "Skipped"
    if "Pending" in states and states <= {"Pending", "Skipped"}:
        return "Pending"
    return "Partial"


def trend(points):
    first = points[0][1]
    last = points[-1][1]
    return dict(
        first=first,
        current=last,
        best=max(p[1] for p in points),
        change=round((last - first) * 100 / first, 1) if first else None,
        points=points,
    )


def scheduled_sessions(plans, start, end, rest_days=None):
    scheduled = set()
    for p in plans:
        weekdays = {x["weekday"] for x in p.data["schedule"]}
        past = p.data.get("past_days", {})
        day = max(start, p.day)
        last = min(end, date.fromisoformat(p.data["end"]))
        while day <= last:
            due = past.get(str(day), day.weekday() in weekdays)
            if between(day, p):
                if due and not resting(p.data, day):
                    scheduled.add((p.pk, day))
                elif rest_days is not None:
                    rest_days.add(day)
            day += DAY
    return scheduled


def skill_progress(rows, start, end):
    """Reuse the report reducer without loading meals, plans or workouts."""
    detail = Breakdown([], set(), start)
    for row in (
        rows.filter(kind="practice", day__range=(start, end))
        .only("data", "day", "parent")
        .order_by("day", "created")
        .iterator()
    ):
        # Monthly chart names are unused in this projection.
        detail.practice(row, str(row.parent_id))
    return dict(weeklySkills=detail.skills, practices=detail.practices)


BODY_KEYS = ("kg", "height", "fat", "waist", "chest")


def body_trends(rows, start, end):
    series = defaultdict(list)
    for day, data in (
        rows.filter(kind="body", day__range=(start, end))
        .order_by("day", "created")
        .values_list("day", "data")
        .iterator()
    ):
        for key in BODY_KEYS:
            if data.get(key) is not None:
                series["Body · " + key].append([str(day), data[key]])
    return {"series": {name: trend(points) for name, points in series.items()}}


def report(user, start, end, *, dashboard=False, section=None):
    rows = Record.objects.filter(owner=user)
    plans = list(rows.filter(kind="plan", day__lte=end, data__end__gte=str(start)))
    skills = dict(rows.filter(kind="skill").values_list("pk", "data"))
    events = defaultdict(list)
    counts = Counter()
    daily = defaultdict(Counter)
    weeks = Counter()
    months = defaultdict(set)
    timed = 0
    series = defaultdict(list)
    meals = defaultdict(Counter)
    achievements = []
    recent = {}
    skips = Counter()
    days = set()
    frequency = {}
    rest_days = set()
    scheduled = scheduled_sessions(plans, start, end, rest_days)
    for rest_day in rest_days - {d for _, d in scheduled}:
        events[str(rest_day)].append("Rest")
    detail = Breakdown(plans, scheduled, start)
    for _, due_day in scheduled:
        daily[str(due_day)]["Scheduled"] += 1
    counts["Scheduled"] = len(scheduled)
    for r in (
        rows.filter(
            kind__in=["workout", "practice", "body", "meal"], day__range=(start, end)
        )
        .only("kind", "day", "data", "parent")
        .order_by("day", "created")
        .iterator()
    ):
        d = r.data
        day = str(r.day)

        def point(name, val, day=day):
            if val is not None:
                series[name].append([day, val])

        if r.kind == "meal":
            for key in ["calories", "water", "carbs", "fat", "protein"]:
                if key in d:
                    meals[day][key] += d[key]
        if r.kind == "body":
            for key in BODY_KEYS:
                point("Body · " + key, d.get(key))
        if r.kind == "practice":
            skill = skills[r.parent_id]
            ladder = [
                x.strip().casefold()
                for x in skill.get("ladder", "").splitlines()
                if x.strip()
            ]
            if d["stage"].casefold() in ladder:
                point(
                    "Progression · "
                    + skill["name"]
                    + " · practice step on current ladder",
                    ladder.index(d["stage"].casefold()) + 1,
                )
            detail.practice(r, skill["name"])
            events[day].append("Skill · " + skill["name"])
            counts["Practices"] += 1
            daily[day]["Skill practices"] += 1
            counts["Successful attempts"] += d.get("success", 0)
            counts["Attempts"] += d.get("attempts", 0)
            counts["Misses"] += d.get("falls", 0)
            if "total" in d:
                counts["Hold seconds"] += d["total"]
            recent.setdefault(skill["name"], []).append((day, d))
            for key in ["seconds", "total", "reps", "success", "kg", "attempts"]:
                point(
                    "Skill · " + skill["name"] + " · " + d["stage"] + " · " + key,
                    d.get(key),
                )
            if d.get("achieved"):
                achievements.append([day, skill["name"], d["stage"]])
        if r.kind != "workout":
            continue
        state = status(d)
        detail.workout(r, state, (r.parent_id, r.day) in scheduled)
        events[day].append(("Custom · " if d["custom"] else "") + state)
        counts[state] += 1
        daily[day][state] += 1
        if (r.parent_id, r.day) in scheduled:
            scheduled.remove((r.parent_id, r.day))
            if state == "Completed":
                counts["Plan completions"] += 1
                daily[day]["Plan completions"] += 1
        if state in ("Completed", "Partial"):
            counts["Sessions"] += 1
            weeks[str(r.day - DAY * r.day.weekday())] += 1
            months[day[:7] + "-01"].add(day)
            if "minutes" in d:
                counts["Minutes"] += d["minutes"]
                timed += 1
                point("Workout · duration (min)", d["minutes"])
                daily[day]["Training hours"] += round(d["minutes"] / 60, 3)
        if state == "Completed":
            days.add(r.day)
        if state == "Rest":
            counts["Recovery days"] += 1
        seen = set()
        for e in d["exercises"]:
            if e["status"] == "Skipped":
                skips[e["name"]] += 1
            if e["status"] in ("Skipped", "Pending"):
                continue
            name = e.get("actual") if e["status"] == "Replaced" else e["name"]
            if e["status"] != "Partial":
                counts["Exercises"] += 1
            counts["Sets"] += e.get("sets", 0)
            reps = e.get("reps", 0) * e.get("sets", 1)
            counts["Repetitions"] += reps
            if not dashboard and section in (None, "compare"):
                identity = " ".join(name.casefold().replace("-", " ").split())
                stat = frequency.setdefault(
                    identity, {"name": name, "key": identity, "sessions": 0}
                )
                if identity not in seen:
                    seen.add(identity)
                    stat["sessions"] += 1
                if "sets" in e:
                    stat["sets"] = stat.get("sets", 0) + e["sets"]
                if "reps" in e:
                    stat["reps"] = stat.get("reps", 0) + reps
                    if "kg" in e:
                        stat["volume"] = round(
                            stat.get("volume", 0) + reps * e["kg"], 2
                        )
            if "reps" in e:
                daily[day]["Repetitions"] += reps
                if "kg" in e:
                    daily[day]["Added kg × reps"] += round(reps * e["kg"], 2)
            counts["Added kg × reps"] += round(reps * e.get("kg", 0), 2)
            metrics = {
                key: e[key] for key in ("reps", "kg", "seconds", "sets") if key in e
            }
            if "reps" in e and "sets" in e:
                metrics["total reps"] = reps
                if "kg" in e:
                    metrics["added kg × reps"] = round(reps * e["kg"], 2)
            for key, value in metrics.items():
                point("Exercise · " + name + " · " + key, value)
                if r.parent_id:
                    detail.metrics[r.parent_id][name + " · " + key].append(value)
    for _, day in scheduled:
        label = "Missed" if day < today() else "Due"
        events[str(day)].append(label)
        counts[label] += 1
    streak = 0
    day = end
    while day >= start:
        labels = [x for x in events.get(str(day), []) if not x.startswith("Skill · ")]
        if day in days:
            streak += 1
        elif "Missed" in labels or any(
            x.endswith(("Skipped", "Partial"))
            or (day < today() and x.endswith("Pending"))
            for x in labels
        ):
            break
        day -= DAY
    counts["Streak"] = streak
    run = 0
    counts["Longest streak"] = 0
    for label, values in sorted(events.items()):
        if date.fromisoformat(label) in days:
            run += 1
            counts["Longest streak"] = max(run, counts["Longest streak"])
        elif any(
            v.endswith(("Skipped", "Partial", "Missed"))
            or (label < str(today()) and v.endswith("Pending"))
            for v in values
            if not v.startswith("Skill · ")
        ):
            run = 0
    if counts["Scheduled"]:
        counts["Plan completion %"] = round(
            100 * counts["Plan completions"] / counts["Scheduled"]
        )
    if counts["Sessions"]:
        if timed:
            counts["Training hours"] = round(counts["Minutes"] / 60, 2)
            counts["Mean minutes"] = round(counts["Minutes"] / timed, 1)
        counts["Sessions per week"] = round(
            counts["Sessions"] * 7 / max(7, (end - start).days + 1), 1
        )

    counts["Training days"] = len(days)
    counts["Nutrition days"] = len(meals)
    for day, metrics in sorted(daily.items()):
        if metrics["Scheduled"]:
            metrics["Plan completion %"] = round(
                100 * metrics["Plan completions"] / metrics["Scheduled"]
            )
        for key, value in metrics.items():
            series["Daily · " + key].append([day, value])
    for month, dates in months.items():
        series["Monthly · training days"].append([max(str(start), month), len(dates)])
    breakdown = detail.finish(daily, meals, skills, series)
    trends = {k: trend(v) for k, v in series.items()}
    ranked = sorted(frequency.values(), key=lambda x: (-x["sessions"], x["key"]))
    comparison = {
        key: counts[key]
        for key in (
            "Sessions",
            "Sessions per week",
            "Minutes",
            "Training days",
            "Practices",
            "Scheduled",
            "Plan completions",
        )
        if key in counts
        or (
            counts["Scheduled"]
            and key in ("Sessions", "Sessions per week", "Plan completions")
        )
    }
    for item in ranked:
        comparison["Sessions · " + item["key"]] = item["sessions"]
    for name, t in (
        trends.items() if not dashboard and section in (None, "compare") else ()
    ):
        if name.startswith(("Exercise · ", "Skill · ")):
            comparison["Peak · " + name] = t["best"]
        elif name.startswith("Body · "):
            comparison["Latest · " + name] = t["current"]
    if section == "compare":
        return dict(comparison=comparison)
    if section == "records":
        return dict(
            series={
                k: v
                for k, v in trends.items()
                if k.startswith(("Exercise · ", "Skill · "))
            }
        )
    p = rows.filter(kind="profile").values_list("data", flat=True).first() or {}
    advice = guidance(
        user, start, end, p, counts, recent, skips, meals, trends, breakdown["programs"]
    )

    if end == today():
        advice = advice.copy()
        for skill in skills.values():
            if resting(skill, end):
                advice["Skill · " + skill["name"]] = (
                    "Scheduled rest today. Resume practice on your next training day."
                )
        if "Rest" in events.get(str(end), []) and not daily.get(str(end), {}).get(
            "Scheduled"
        ):
            advice["Training"] = (
                "Today is a rest day. Review your next session when recovered."
            )
    if dashboard:
        # The 30-day pass already has all week-to-date events and counts.
        monday = str(end - DAY * end.weekday())
        week = Counter()
        for day, values in daily.items():
            if day >= monday:
                for key in ("Scheduled", "Completed", "Plan completions"):
                    week[key] += values[key]
        records = [
            dict(
                name=name,
                best=t["best"],
                date=next(d for d, v in t["points"] if v == t["best"]),
            )
            for name, t in trends.items()
            if name.startswith(("Exercise", "Skill"))
        ]
        return dict(
            counts=week,
            calendar={d: labels for d, labels in events.items() if d >= monday},
            highlights=sorted(records, key=lambda r: r["date"], reverse=True)[:4],
            advice={
                key: advice[key] for key in ("Training", "Recovery") if key in advice
            },
        )

    targets = {key: p[key] for key in detail.units if p.get(key)}
    if section == "nutrition":
        return dict(
            series={
                k: v
                for k, v in trends.items()
                if k.startswith(("Intake · ", "Weekly intake · "))
            },
            targets=targets,
            meals=meals,
            advice={k: v for k, v in advice.items() if k == "Nutrition"},
        )
    if section == "recommendations":
        return dict(advice=advice)
    if section == "recovery":
        return dict(
            counts={k: counts[k] for k in ("Recovery days", "Sessions")},
            advice={k: v for k, v in advice.items() if k == "Recovery"},
        )
    insights = []
    if weeks:
        peak, n = weeks.most_common(1)[0]
        insights.append(
            f"Your busiest week started {peak} with {n} sessions. Boundary weeks may be partial."
        )
        if len(weeks) > 1:
            prev, last = list(weeks.values())[-2:]
            insights.append(
                f"Your last two active weeks had {prev} and {last} sessions."
            )
    for label, t in trends.items():
        if (
            label.startswith(("Exercise · ", "Skill · ", "Body · "))
            and len(t["points"]) > 1
            and not label.endswith(("sets", "total reps", "kg × reps"))
        ):
            direction = (
                "rose"
                if t["current"] > t["first"]
                else "fell"
                if t["current"] < t["first"]
                else "held steady"
            )
            insights.append(f"{label} {direction} ({t['first']} → {t['current']}).")
    if p.get("target_weight") and (weight := trends.get("Body · kg")):
        insights.append(
            f"Your last logged weight is {abs(weight['current'] - p['target_weight']):.1f} kg from your profile goal."
        )
    return dict(
        **breakdown,
        frequency=ranked,
        comparison=comparison,
        targets=targets,
        insights=insights,
        goals=p.get("goals", []),
        counts=counts,
        calendar=events,
        series=trends,
        meals=meals,
        milestones=achievements,
        advice=advice,
    )


def guidance(user, start, end, p, c, recent, skips, meals, trends, programs):
    # Keep private suggestions process-local. Changes to the inputs invalidate them.
    from django.core.cache.backends.locmem import LocMemCache

    from apps.accounts.security import digest

    cache = LocMemCache(
        "hub-guidance", {"TIMEOUT": 300, "OPTIONS": {"MAX_ENTRIES": 128}}
    )
    signature = digest(
        str(
            (
                user.pk,
                user.age,
                start,
                end,
                {k: v for k, v in p.items() if k != "avatar"},
                c,
                recent,
                skips,
                meals,
                trends,
                programs,
            )
        )
    )
    return cache.get_or_set(
        signature,
        lambda: recommend(p, c, recent, skips, meals, user.age, trends, programs),
    )


def recommend(p, c, recent, skips, meals, age, trends, programs):
    notes = {}
    if c["Missed"] or skips:
        example = skips.most_common(1)[0][0] if skips else "your next session"
        notes["Training"] = (
            f"{c['Missed']} missed sessions and {sum(skips.values())} skipped exercises. Review {example}. Recovery or a busy week may explain the gap. Consider rest or a shorter option at your next session and compare how manageable it feels."
        )
    elif c["Sessions"]:
        notes["Training"] = (
            f"{c['Sessions']} sessions logged at {p.get('level', 'your current level')}. For a reliable comparison, repeat a comfortable target on two separate days with the same rest. Check form before increasing difficulty."
        )
    else:
        notes["Training"] = (
            "No sessions logged in this period. Choose a manageable program and record the first session to establish a baseline."
        )
    if p.get("limitations") or any(
        log[-1][1]["quality"] == "Pain or discomfort" for log in recent.values()
    ):
        notes["Recovery"] = (
            "You recorded limitations or discomfort. Stop painful movements and get qualified guidance before resuming them."
        )
    elif p.get("sleep", 8) < 7:
        notes["Recovery"] = (
            f"You reported {p['sleep']} hours of sleep. Keep the next session light and compare performance after better rest."
        )

    for name, log in sorted(recent.items(), key=lambda x: x[1][-1][0], reverse=True)[
        :2
    ]:
        stage = log[-1][1]["stage"]
        measure = "seconds" if "seconds" in log[-1][1] else "reps"
        values = [d.get(measure) for _, d in log if d["stage"] == stage]
        values = [x for x in values if x is not None]
        controlled = (
            len(
                {
                    day
                    for day, d in log[-3:]
                    if d["stage"] == stage and d["quality"] == "Controlled"
                }
            )
            >= 2
        )
        notes["Skill · " + name] = f"{len(log)} practices. " + (
            f"Check the prerequisites for the next step after {stage}. Try a supported attempt only if recovered and meeting the ladder targets."
            if controlled
            and not p.get("limitations")
            and log[-1][1]["quality"] == "Controlled"
            else f"Stay with {stage} or regress. Aim for two separate pain-free sessions with stable form before testing a harder variation."
        )
        if len(values) > 1:
            unit = "seconds" if "seconds" in log[-1][1] else "reps"
            notes["Skill · " + name] += (
                f" Your {stage} changed from {values[0]} to {values[-1]} {unit}."
            )
    if p.get("goals"):
        goal = next((g for g in p["goals"] if g["priority"] == "High"), p["goals"][0])
        notes["Focus"] = (
            f"Your goal is {goal['name']}. Check one comparable set or hold each week against {goal.get('target') or 'your first logged attempt'}. Keep the variation and rest interval fixed."
        )
    notes["Nutrition"] = f"{len(meals)} days with estimated intake. " + (
        "Discuss nutrition goals with a guardian and qualified professional."
        if not age or age < 18
        else "Compare meals across a full week. Include protein such as lentils, eggs or yogurt with meals, drink water regularly and pair carbohydrate with protein after training."
    )
    for name, t in trends.items():
        if (
            name.startswith("Exercise · ")
            and name.endswith((" · reps", " · seconds"))
            and len({x[0] for x in t["points"]}) >= 2
        ):
            notes["Technique"] = (
                f"{name} went from {t['first']} to {t['current']}. Different rest intervals can mask changes. Repeat the variation at the same rest for two sessions and compare clean efforts."
            )
            break
    for plan in programs:
        if plan["partial"] or plan["skipped"]:
            notes["Schedule"] = (
                f"{plan['name']} has {plan['partial']} partial and {plan['skipped']} skipped sessions. A time mismatch can break a routine. Review one day this week for a shorter option or rest. Compare next week's completion."
            )
            break
    if p.get("target_weight") and (weight := trends.get("Body · kg")):
        notes["Body goal"] = (
            f"Your latest weight in this range is {weight['current']} kg against a {p['target_weight']} kg goal. Single readings vary. Compare weekly measurements under similar conditions before interpreting the trend."
        )
    if age and age >= 18:
        checks = []
        for key, unit in (
            ("protein", "g"),
            ("water", "ml"),
            ("calories", "kcal"),
            ("carbs", "g"),
            ("fat", "g"),
        ):
            values = [m[key] for m in meals.values() if key in m]
            if values and p.get(key):
                checks.append(
                    f"{key} averaged {sum(values) / len(values):.1f} {unit} on {len(values)} logged days against your {p[key]} {unit} goal"
                )
        context = []
        if "Body · kg" in trends:
            context.append(str(trends["Body · kg"]["current"]) + " kg")
        for key in ["activity", "diet", "budget"]:
            if p.get(key):
                context.append(p[key][:70])
        if p.get("frequency"):
            context.append(str(p["frequency"]) + " training days/week")
        if p.get("goals"):
            context.append(p["goals"][0]["name"])
        if checks or context:
            notes["Nutrition"] = (
                ". ".join(checks[:2] or [f"{len(meals)} days logged"])
                + ". Partial logs can understate intake. "
                + ("Plan around " + ", ".join(context) + ". " if context else "")
                + "Record portions and drinks for seven days including recovery days, then compare complete days against your own goals."
            )
    if "Recovery" in notes:
        notes = {"Recovery": notes.pop("Recovery"), **notes}
    return notes


def overview(rows):
    """Lifetime values without sending the full journal to the browser."""
    metrics = {}
    peaks = {}
    completed = minutes = timed = 0
    latest = []
    finished = set()
    broken = set()
    logged = set()
    for row in (
        rows.filter(kind__in=["body", "practice", "workout"])
        .only("data", "day", "kind", "parent")
        .order_by("-day", "-created")
        .iterator()
    ):
        data = row.data
        if row.kind == "body":
            for key in ("kg", "height", "waist", "chest", "fat"):
                if key in data:
                    metrics.setdefault(key, [data[key], str(row.day)])
            continue
        if row.kind == "practice":
            title = data["stage"]
            for k in ("seconds", "reps"):
                if k in data:
                    label = (str(row.parent_id), title, k)
                    if label not in peaks or data[k] > peaks[label][0]:
                        peaks[label] = [data[k], str(row.day)]
        else:
            state = status(data)
            completed += int(state == "Completed")
            logged.add((row.parent_id, row.day))
            if state == "Completed":
                finished.add(row.day)
            elif state in ("Partial", "Skipped") or (
                state == "Pending" and row.day < today()
            ):
                broken.add(row.day)
            if state in ("Completed", "Partial") and "minutes" in data:
                minutes += data["minutes"]
                timed += 1
            title = data["name"] + " · " + state
        if len(latest) < 5:
            latest.append([str(row.day), title])
    if finished:
        start = min(finished)
        end = today() - DAY
        due = scheduled_sessions(
            rows.filter(kind="plan", day__lte=end, data__end__gte=str(start)),
            start,
            end,
        )
        broken.update(day for _, day in due - logged)
    last_break = max(broken - finished, default=date.min)
    return dict(
        streak=sum(1 for day in finished if day > last_break),
        body=metrics,
        completed=completed,
        hours=round(minutes / 60, 2) if timed else None,
        activity=latest,
        peaks=[[*k, *v] for k, v in peaks.items()],
    )


def plan_progress(rows, current):
    """All plans in two queries, with the same historical schedule as reports."""
    plans = list(rows.filter(kind="plan").only("day", "data", "owner"))
    if not plans:
        return {}
    due = scheduled_sessions(plans, min(p.day for p in plans), current)
    totals = Counter(pk for pk, _ in due)
    completed = Counter()
    logged = set()
    for parent, day, data in (
        rows.filter(kind="workout", parent__isnull=False, day__lte=current)
        .values_list("parent_id", "day", "data")
        .iterator()
    ):
        if (parent, day) in due:
            state = status(data)
            if state == "Completed":
                completed[parent] += 1
            if state not in ("Pending", "Partial"):
                logged.add((parent, day))
    result = {}
    for plan in plans:
        cursor = max(current, plan.day)
        end = date.fromisoformat(plan.data["end"])
        weekdays = {x["weekday"] for x in plan.data["schedule"]}
        upcoming = None
        if plan.data["status"] == "Active":
            while cursor <= end:
                if (
                    cursor.weekday() in weekdays
                    and between(cursor, plan)
                    and not resting(plan.data, cursor)
                    and (plan.pk, cursor) not in logged
                ):
                    upcoming = str(cursor)
                    break
                cursor += DAY
        result[str(plan.pk)] = dict(
            due=totals[plan.pk], done=completed[plan.pk], next=upcoming
        )
    return result
