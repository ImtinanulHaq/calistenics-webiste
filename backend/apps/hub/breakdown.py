"""User-scoped, range-limited aggregates built while reading the journal."""

from collections import Counter, defaultdict
from datetime import date

from .journal import DAY, between


def week(day):
    return str(day - DAY * day.weekday())


def comparisons(points):
    return [
        f"{name} · {values[0]} → {values[-1]}"
        for name, values in points.items()
        if len(values) > 1
    ]


class Breakdown:
    def __init__(self, plans, scheduled, start):
        self.start = str(start)
        self.plans = {p.pk: p for p in plans}
        self.planned = Counter(pk for pk, _ in scheduled)
        self.states = defaultdict(Counter)
        self.metrics = defaultdict(lambda: defaultdict(list))
        self.periods = defaultdict(Counter)
        self.skills = defaultdict(lambda: defaultdict(Counter))
        self.practices = defaultdict(list)
        self.types = Counter()
        self.exercises = defaultdict(Counter)
        self.units = {
            "water": "ml",
            "calories": "kcal",
            "protein": "g",
            "carbs": "g",
            "fat": "g",
        }

    def workout(self, r, state, due):
        d = r.data
        active = state in ("Completed", "Partial")
        if r.parent_id:
            c = self.states[r.parent_id]
            c[state] += 1
            if due and state == "Completed":
                c["fulfilled"] += 1
            if active and "minutes" in d:
                c["minutes"] += d["minutes"]
        if not active:
            return
        category = next(
            (
                x["category"]
                for x in d["exercises"]
                if x.get("category") and x["status"] not in ("Skipped", "Pending")
            ),
            None,
        )
        self.types[category or ("Custom" if d["custom"] else "Unclassified")] += 1
        for name in {
            x.get("actual") or x["name"]
            for x in d["exercises"]
            if x["status"] not in ("Skipped", "Pending")
        }:
            self.exercises[name][week(r.day)] += 1

    def practice(self, r, name):
        d = r.data
        stage = d["stage"]
        c = self.skills[str(r.parent_id)][week(r.day)]
        c["sessions"] += 1
        if "attempts" in d:
            c["attempts"] += d["attempts"]
        if "total" in d:
            c["total seconds"] += d["total"]
            c["timed sessions"] += 1
        for k in ("seconds", "reps"):
            if k in d:
                title = stage + " · best " + k
                c[title] = max(c[title], d[k])
                self.periods["Monthly · " + name + " · " + title][
                    str(r.day)[:7] + "-01"
                ] = max(
                    self.periods["Monthly · " + name + " · " + title][
                        str(r.day)[:7] + "-01"
                    ],
                    d[k],
                )
        self.practices[str(r.parent_id)].append(
            [str(r.day), stage, d.get("seconds"), d.get("reps"), d["quality"]]
        )

    def finish(self, daily, meals, skills, series):
        for day, c in sorted(daily.items()):
            for label, key in [
                ("Weekly", week(date.fromisoformat(day))),
                ("Monthly", day[:7] + "-01"),
            ]:
                for field in (
                    "Completed",
                    "Partial",
                    "Skipped",
                    "Scheduled",
                    "Plan completions",
                    "Training hours",
                ):
                    if field in c:
                        self.periods[label + " · " + field][key] += c[field]
                if c["Completed"] + c["Partial"]:
                    self.periods[
                        label
                        + (
                            " · sessions"
                            if label == "Weekly"
                            else " · workout sessions"
                        )
                    ][key] += c["Completed"] + c["Partial"]
        for label in ("Weekly", "Monthly"):
            for key, n in self.periods[label + " · Scheduled"].items():
                if n:
                    self.periods[label + " · completion %"][key] = round(
                        100 * self.periods[label + " · Plan completions"][key] / n, 1
                    )
        for name, counts in self.exercises.items():
            self.periods["Weekly · " + name + " · sessions"] = counts
        for pk, s in skills.items():
            for w, counts in self.skills[str(pk)].items():
                if counts["timed sessions"]:
                    counts["mean logged total (s)"] = round(
                        counts["total seconds"] / counts["timed sessions"], 1
                    )
                for k, v in counts.items():
                    self.periods["Weekly skill · " + s["name"] + " · " + k][w] = v
        for day, logged in meals.items():
            for key, n in logged.items():
                metric = key + " (" + self.units[key] + ")"
                series["Intake · " + metric].append([day, round(n, 2)])
                self.periods["Weekly intake · " + metric][
                    week(date.fromisoformat(day))
                ] += n
        for name, values in self.periods.items():
            for day, n in sorted(values.items()):
                series[name].append([max(day, self.start), round(n, 3)])
        programs = []
        for pk, p in self.plans.items():
            c = self.states[pk]
            planned = self.planned[pk]
            changes = comparisons(self.metrics[pk])
            related = {}
            for label, points in series.items():
                if label.startswith(("Body ·", "Skill ·")):
                    related[label] = [
                        n for day, n in points if between(date.fromisoformat(day), p)
                    ]
            hours = round(c["minutes"] / 60, 2) if "minutes" in c else None
            programs.append(
                dict(
                    id=str(pk),
                    name=p.data["name"],
                    status=p.data["status"],
                    start=str(p.day),
                    end=p.data["end"],
                    duration=(date.fromisoformat(p.data["end"]) - p.day).days + 1,
                    planned=planned,
                    completed=c["Completed"],
                    partial=c["Partial"],
                    skipped=c["Skipped"],
                    hours=hours,
                    rate=round(100 * c["fulfilled"] / planned, 1) if planned else None,
                    summary=f"You finished {c['fulfilled']} of {planned} scheduled sessions within the selected dates. "
                    + (
                        "Compare the first and last logs below."
                        if changes
                        else "Log comparable exercises twice to see changes."
                    ),
                    changes=changes,
                    related=comparisons(related),
                )
            )
        return dict(
            programs=programs,
            distribution=self.types,
            weeklySkills=self.skills,
            practices=self.practices,
        )
