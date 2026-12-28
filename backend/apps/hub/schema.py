import base64
from io import BytesIO

from PIL import Image, ImageOps
from rest_framework import serializers as s


def text(n=400):
    return s.CharField(required=False, allow_blank=True, max_length=n)


def number(high=10000):
    return s.FloatField(required=False, min_value=0, max_value=high)


def count(high=10000):
    return s.IntegerField(required=False, min_value=0, max_value=high)


def choice(*values):
    return s.ChoiceField(choices=values)


class Goal(s.Serializer):
    name = s.CharField(max_length=120)
    priority = choice("High", "Medium", "Low")
    current = text()
    target = text()
    deadline = s.DateField(required=False)


class Profile(s.Serializer):
    diet = text()
    budget = text()
    calories = number(30000)
    protein = number()
    carbs = number()
    fat = number()
    water = number(30000)
    preferences = text()
    skills = text()
    recovery = text()
    target_weight = number(700)
    avatar = text(400000)

    def validate_avatar(self, value):
        if not value:
            return ""
        try:
            raw = base64.b64decode(value, validate=True)
            with Image.open(BytesIO(raw), formats=["JPEG", "WEBP", "PNG"]) as im:
                if im.width * im.height > 4000000 or getattr(im, "is_animated", False):
                    raise ValueError
                image = ImageOps.fit(
                    ImageOps.exif_transpose(im).convert("RGB"), (144, 144)
                )
                image.info.clear()
                out = BytesIO()
                image.save(out, "WEBP", quality=82)
                return base64.b64encode(out.getvalue()).decode("ascii")
        except (OSError, ValueError, Image.DecompressionBombError, SyntaxError):
            raise s.ValidationError(
                "Use a still JPEG, WebP or PNG up to four megapixels."
            ) from None

    def validate_assessment(self, value):
        if len(value) > 24 or any(len(k) > 60 for k in value):
            raise s.ValidationError("Check assessment fields.")
        return value

    gender = text(50)
    country = text(80)
    city = text(80)
    level = choice("Totally Beginner", "Beginner", "Intermediate", "Advanced")
    background = text(1200)
    gym = text()
    calisthenics = text()
    equipment = text()
    frequency = count(7)
    minutes = count(1440)
    assessment = s.DictField(child=count(86400), required=False)
    lever = text()
    goals = Goal(many=True, max_length=20)
    limitations = text(1200)
    sleep = number(24)
    activity = text()
    ai = s.BooleanField(default=False)


class Exercise(s.Serializer):
    name = s.CharField(max_length=160)
    weekday = count(6)
    category = text(80)
    prescription = text(800)
    alternative = text(160)
    instructions = text(1200)
    sets = count(500)
    reps = count()
    seconds = number(86400)
    kg = number(1500)
    rest = count(7200)
    actual = text(160)
    reason = text()
    notes = text()
    status = s.ChoiceField(
        choices=["Pending", "Completed", "Partial", "Skipped", "Replaced"],
        required=False,
    )

    def validate(self, d):
        if d.get("status") != "Replaced":
            d.pop("actual", None)
        if d.get("status") == "Replaced" and not d.get("actual"):
            raise s.ValidationError("Name the replacement exercise.")
        return d


class Plan(s.Serializer):
    name = s.CharField(max_length=120)
    description = text(1200)
    goal = text()
    level = text(60)
    end = s.DateField()
    status = choice("Active", "Paused", "Completed", "Archived")
    schedule = Exercise(many=True, max_length=120, allow_empty=False)
    breaks = s.ListField(
        child=s.ListField(child=s.DateField(), max_length=2), read_only=True
    )

    def validate_schedule(self, items):
        if any("weekday" not in x for x in items):
            raise s.ValidationError("Choose a training day.")
        return items


class Workout(s.Serializer):
    name = s.CharField(max_length=120)
    minutes = count(1440)
    notes = text(1200)
    custom = s.BooleanField(default=False)
    rest = s.BooleanField(default=False)
    exercises = Exercise(many=True, max_length=120)

    def validate(self, d):
        if d["rest"] and d["exercises"]:
            raise s.ValidationError("Keep recovery days separate from exercises.")
        if not d["rest"] and (
            not d["exercises"] or any("status" not in x for x in d["exercises"])
        ):
            raise s.ValidationError("Add an exercise and status.")
        return d


class Skill(s.Serializer):
    ladder = text(3000)
    name = s.CharField(max_length=120)
    mode = choice("Static", "Dynamic", "Balance")
    stage = s.CharField(max_length=120)
    target = text(120)
    baseline = number(86400)
    aim = number(86400)
    deadline = s.DateField(required=False)


class Practice(s.Serializer):
    stage = s.CharField(max_length=120)
    seconds = number(86400)
    total = number(86400)
    attempts = count()
    success = count()
    falls = count()
    sets = count()
    reps = count()
    kg = number(1500)
    difficulty = text()
    notes = text()
    quality = choice("Developing", "Controlled", "Pain or discomfort")
    achieved = s.BooleanField(default=False)

    def validate(self, d):
        if d.get("success", 0) + d.get("falls", 0) > d.get("attempts", 100000):
            raise s.ValidationError("Check the number of attempts.")
        if d.get("total", 86400) < d.get("seconds", 0):
            raise s.ValidationError("Total hold must include your best hold.")
        return d


class Meal(s.Serializer):
    quantity = text(200)
    time = s.RegexField(r"^(?:[01]\d|2[0-3]):[0-5]\d$", required=False)
    name = s.CharField(max_length=160)
    foods = text(1200)
    calories = number(30000)
    protein = number()
    fat = number()
    carbs = number()
    water = number(30000)
    notes = text()


class Body(s.Serializer):
    kg = s.FloatField(min_value=1, max_value=700, required=False)

    def validate(self, d):
        if not set(d).intersection({"kg", "height", "fat", "waist", "chest"}):
            raise s.ValidationError("Add a body measurement.")
        return d

    height = number(275)
    fat = number(100)
    waist = number(400)
    chest = number(400)
    notes = text()


class Message(s.Serializer):
    thread = s.RegexField(r"^(?:default|[a-f0-9-]{36})$", default="default")
    question = s.CharField(max_length=1200)


class Envelope(s.Serializer):
    id = s.UUIDField()
    kind = choice(
        "profile", "plan", "workout", "skill", "practice", "meal", "body", "chat"
    )
    version = s.IntegerField(min_value=0)
    day = s.DateField()
    source = s.UUIDField(required=False, allow_null=True)
    parent = s.UUIDField(required=False, allow_null=True)
    data = s.DictField()


schemas = dict(
    profile=Profile,
    plan=Plan,
    workout=Workout,
    skill=Skill,
    practice=Practice,
    meal=Meal,
    body=Body,
    chat=Message,
)
