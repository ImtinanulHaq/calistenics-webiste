from collections import Counter, defaultdict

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
    if states == {"Pending"}:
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


def report(user, start, end):
    rows = Record.objects.filter(owner=user)
    plans = list(rows.filter(kind="plan", day__lte=end, data__end__gte=str(start)))
    skills = {r.pk: r.data for r in rows.filter(kind="skill")}
    events = defaultdict(list)
    scheduled = set()
    counts = Counter()
    series = defaultdict(list)
    meals = defaultdict(Counter)
    achievements = []
    recent = {}
    skips = Counter()
    days = set()
    for p in plans:
        weekdays = {x["weekday"] for x in p.data["schedule"]}
        past = p.data.get("past_days", {})
        day = max(start, p.day)
        while day <= end:
            due = past.get(str(day), day.weekday() in weekdays)
            if due and between(day, p):
                scheduled.add((p.pk, day))
            day += DAY
    counts["Scheduled"] = len(scheduled)
    for r in (
        rows.filter(
            kind__in=["workout", "practice", "body", "meal"], day__range=(start, end)
        )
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
            for key in ["kg", "height", "fat", "waist", "chest"]:
                point("Body · " + key, d.get(key))
        if r.kind == "practice":
            skill = skills[r.parent_id]
            events[day].append("Skill · " + skill["name"])
            counts["Practices"] += 1
            counts["Successful attempts"] += d.get("success", 0)
            counts["Attempts"] += d.get("attempts", 0)
            counts["Misses"] += d.get("falls", 0)
            counts["Hold seconds"] += d.get("total", d.get("seconds", 0))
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
        events[day].append(("Custom · " if d["custom"] else "") + state)
        counts[state] += 1
        if (r.parent_id, r.day) in scheduled:
            scheduled.remove((r.parent_id, r.day))
            if state == "Completed":
                counts["Plan completions"] += 1
        if state in ("Completed", "Partial"):
            counts["Sessions"] += 1
            counts["Minutes"] += d.get("minutes", 0)
        if state == "Completed":
            days.add(r.day)
        if state == "Rest":
            counts["Recovery days"] += 1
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
            counts["Added kg × reps"] += round(reps * e.get("kg", 0), 2)
            for key in ("reps", "kg", "seconds", "sets"):
                point("Exercise · " + name + " · " + key, e.get(key))
    for _, day in scheduled:
        label = "Missed" if day < today() else "Due"
        events[str(day)].append(label)
        counts[label] += 1
    streak = 0
    day = end
    while day >= start:
        labels = events.get(str(day), [])
        if day in days:
            streak += 1
        elif "Missed" in labels or "Skipped" in labels or "Partial" in labels:
            break
        day -= DAY
    counts["Streak"] = streak
    if counts["Scheduled"]:
        counts["Plan completion %"] = round(
            100 * counts["Plan completions"] / counts["Scheduled"]
        )
    if counts["Sessions"]:
        counts["Training hours"] = round(counts["Minutes"] / 60, 2)
        counts["Sessions per week"] = round(
            counts["Sessions"] * 7 / max(7, (end - start).days + 1), 1
        )
        counts["Mean minutes"] = round(counts["Minutes"] / counts["Sessions"], 1)
    counts["Training days"] = len(days)
    counts["Nutrition days"] = len(meals)
    trends = {k: trend(v) for k, v in series.items()}
    profile = rows.filter(kind="profile").first()
    p = profile.data if profile else {}
    advice = recommend(p, counts, recent, skips, meals, user.age)
    return dict(
        goals=p.get("goals", []),
        counts=counts,
        calendar=events,
        series=trends,
        meals=meals,
        milestones=achievements,
        advice=advice,
    )


def recommend(p, c, recent, skips, meals, age):
    notes = {}
    if c["Missed"] or skips:
        example = skips.most_common(1)[0][0] if skips else "your next session"
        notes["Training"] = (
            f"{c['Missed']} missed sessions and {sum(skips.values())} skipped exercises. Check what got in the way of {example}. Shorten the next two sessions or use an easier variation and compare completion."
        )
    elif c["Sessions"]:
        notes["Training"] = (
            f"{c['Sessions']} sessions logged at {p.get('level', 'your current level')}. Repeat the same targets twice with clean form before adding one rep. Compare like variations."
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
    else:
        notes["Recovery"] = (
            "Keep recovery days between hard sessions. Record sleep and discomfort to help interpret changes in performance."
        )
    for name, log in recent.items():
        stage = log[-1][1]["stage"]
        values = [
            d.get("seconds", d.get("reps")) for _, d in log if d["stage"] == stage
        ]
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
    return notes
