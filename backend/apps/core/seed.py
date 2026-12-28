import io
import json
import math
from pathlib import Path

from django.conf import settings
from django.db.models import Value
from django.db.models.functions import Concat
from django.utils.text import slugify
from PIL import Image, ImageDraw

from apps.media_library.service import store_image

from .editorial import COMMUNITY, FAQ, GUIDE, ORDER
from .graphics import diagram
from .models import Entry, Media, Seed


def graphic(slot):
    icon = slot in ["logo", "favicon"]
    im = Image.new(
        "RGBA", (512, 512) if icon else (1200, 800), "#00000000" if icon else "#202d59"
    )
    illustration = diagram(slot)
    draw = ImageDraw.Draw(im)
    x, y = im.width // 2, im.height // 2
    if illustration:
        im = illustration
    elif slot == "avatar":
        draw.ellipse((450, 140, 750, 440), fill="#d3d9e5")
        draw.ellipse((270, 490, 930, 1150), fill="#d3d9e5")
    else:
        for i in range(8):
            a = i * math.pi / 4

            def point(r, a=a):
                return x + r * math.cos(a), y + r * math.sin(a)

            draw.line(
                [point(70), point(240)],
                fill="#f2a71b" if i == 7 or not icon else "#24357a",
                width=64 if icon else 36,
            )
    f = io.BytesIO()
    im.save(f, "PNG")
    return f


def seed():
    folder = settings.BASE_DIR / "seed_assets"
    Path(settings.MEDIA_ROOT).mkdir(parents=True, exist_ok=True)
    photos = json.loads((folder / "manifest.json").read_text())

    def asset(slot, num=None):
        if Seed.objects.get_or_create(key="media/" + slot)[1]:
            p = photos.get(str(num))
            m = Media(
                slot=slot,
                alt=p["alt"] if p else slot.replace("-", " ").title(),
                category="Starter",
                status="ready",
            )
            store_image(m, folder / p["file"] if p else graphic(slot))
            m.save()
        return Media.objects.filter(slot=slot).first()

    def add(kind, title, body="", num=None, slug=None, **options):
        slug = slug or slugify(title)
        if not Seed.objects.get_or_create(key=kind + "/" + slug)[1]:
            return
        if Entry.objects.filter(kind=kind, slug=slug).exists():
            return
        slot = kind + "-" + slug if num is not None else ""
        Entry.objects.create(
            kind=kind,
            title=title,
            slug=slug,
            body=body,
            image=asset(slot, num) if slot else None,
            original=slot,
            published=True,
            **options,
        )

    for key in [
        "name",
        "location",
        "tagline",
        "contact",
        "copyright",
        "whatsapp",
        "instagram",
        "facebook",
        "logo",
        "favicon",
        "share",
        "avatar",
    ]:
        media = asset(key) if key in ["logo", "favicon", "share", "avatar"] else None
        if (
            Seed.objects.get_or_create(key="settings/" + key)[1]
            and not Entry.objects.filter(kind="settings", slug=key).exists()
        ):
            Entry.objects.create(
                kind="settings",
                slug=key,
                title=key.title(),
                body={
                    "whatsapp": "+923098939584",
                    "instagram": "https://www.instagram.com/your_community/",
                    "facebook": "https://www.facebook.com/your_community/",
                }.get(key, ""),
                original=key,
                image=media,
                published=True,
            )
    for i, key in enumerate(
        [
            "Home",
            "About",
            "Programs",
            "Skills",
            "Events",
            "Community",
            "Shop",
            "Athletes",
            "Reels",
            "Locations",
            "FAQ",
            "Contact",
            "Calisthenics",
        ]
    ):
        add("navigation", key, link="/" if not i else "/" + key.lower(), position=i)
    sections = [
        (
            "hero",
            "Built by bodyweight.",
            "Train calisthenics in Faisalabad. Learn the skills, build strength and find people to train with.",
            13,
        ),
        (
            "about",
            "Rooted in Faisalabad.",
            "From a first push-up to a clean muscle-up, we want people across the city to have a place to learn together.",
            19,
        ),
        (
            "calisthenics",
            "What is calisthenics?",
            "Use your body weight as resistance. Change the angle, leverage or range to make each movement fit your level.",
            30,
        ),
        ("skills", "Skills library", "Pick a skill and follow the progression.", None),
        (
            "programs",
            "Training programs",
            "Start with the level you can repeat with control.",
            None,
        ),
        ("activities", "Latest activities", "Training notes will appear here.", None),
        ("reels", "From Instagram", "New clips will appear here.", None),
        (
            "community",
            "Better together.",
            "Share the bars, take turns and ask before offering feedback.",
            14,
        ),
        ("athletes", "Athletes", "Public profiles appear here with permission.", None),
        ("events", "Events & workshops", "No dates announced yet.", 34),
        ("shop", "Coming soon", "Equipment and apparel previews.", None),
        ("locations", "Training locations", "Confirmed spots will appear here.", 0),
        ("faq", "Common questions", "", None),
    ]
    asset("slide-two", 30)
    asset("slide-three", 1)
    for i, (k, t, b, n) in enumerate(sections):
        add(
            "homepage",
            t,
            b,
            n,
            k,
            position=i,
            link="/community" if not i else "/" + k,
            details="Meet the community" if not i else "",
            steps="Explore programs" if not i else "",
            category="/programs" if not i else "",
        )
    hero = Entry.objects.filter(kind="homepage", slug="hero").first()
    if hero and Seed.objects.get_or_create(key="hero-extras")[1]:
        hero.extras.add(*Media.objects.filter(slot__startswith="slide-"))
    for k, t, b, n in sections[1:]:
        if k in [
            "about",
            "calisthenics",
            "community",
            "locations",
            "events",
            "faq",
            "contact",
            "athletes",
            "reels",
            "activities",
        ]:
            add(
                "pages",
                {"community": "Community", "about": "About us"}.get(k, t),
                b,
                n if n else 0,
                k,
                details={
                    "about": "Mission\nMake bodyweight training easier to start in Faisalabad.\n\nVision\nA city where beginners and experienced athletes can share the same bars.\n\nGoals\nTeach progressions, connect neighbourhoods and organise open sessions.",
                    "calisthenics": "Build strength, balance and coordination with little equipment. Learn the basic movements below.",
                    "community": "Training partners can share progress, practise skills and plan workshops. Respect every starting point.",
                }.get(k, ""),
            )
    # Add page introductions to existing installations without overwriting changes.
    for slug, title in {
        "skills": "Skills library",
        "programs": "Training programs",
        "shop": "Shop · Coming Soon",
        "contact": "Contact us",
        "login": "Sign in",
        "forgot-password": "Reset password",
        "reset-password": "Set password",
        "verify-otp": "Verify code",
        "account": "My account",
        "performance-hub": "Performance Hub",
        "admin": "Overview",
        "offline": "You are offline",
        "403": "403 · Access denied",
        "404": "404 · Page not found",
        "500": "500 · Something went wrong",
    }.items():
        add("pages", title, slug=slug)
    for slug, title, text in [
        (
            "privacy",
            "Privacy policy",
            "We use account details to authenticate you, manage applications and reserve places. Email delivery uses an SMTP provider. Maps and Instagram connect after you press play or load. Export or delete your account in account settings. Contact us for other requests.",
        ),
        (
            "terms",
            "Terms of use",
            "Use your own email. Members must be at least 13. Under 18s need guardian consent. Training is voluntary. Catalogue previews are not offers for sale.",
        ),
        (
            "guidelines",
            "Community guidelines",
            "Take turns. Keep equipment clear. Ask before filming. Obtain guardian permission for images of minors. Report unsafe behaviour through Contact.",
        ),
    ]:
        add("pages", title, "Draft for legal review\n\n" + text, slug=slug)
    for i, (title, steps, prep, mistake, num) in enumerate(
        [
            (
                "Planche",
                "Planche lean|Tuck planche|Advanced tuck|Straddle planche",
                "Straight-arm plank",
                "Bent elbows or sinking shoulders",
                0,
            ),
            (
                "Front Lever",
                "Active hang|Tuck lever|One-leg lever|Straddle lever",
                "Controlled pull-ups",
                "Letting the hips sag",
                0,
            ),
            (
                "Back Lever",
                "Supported inversion|Tuck back lever|Advanced tuck|Straddle hold",
                "Comfortable ring support",
                "Forcing shoulder extension",
                0,
            ),
            (
                "Handstand",
                "Pike hold|Wall walk|Chest-to-wall hold|Toe pulls",
                "Plank and overhead mobility",
                "Arching the lower back",
                1,
            ),
            (
                "Handstand Push-up",
                "Pike push-up|Elevated pike|Wall negative|Wall press",
                "Stable wall handstand",
                "Dropping onto the head",
                0,
            ),
            (
                "90-degree Push-up",
                "Deep pike push-up|Bent-arm hold|Assisted negative|Assisted press",
                "Handstand push-up",
                "Rushing the transition",
                0,
            ),
            (
                "Muscle-up",
                "High pull-up|Straight bar dip|Low bar transition|Band-assisted rep",
                "Pull-ups and dips",
                "Leading with one elbow",
                0,
            ),
            (
                "Human Flag",
                "Vertical support|Tuck flag|One-leg flag|Straddle flag",
                "Side plank and strong grip",
                "Collapsing the bottom arm",
                0,
            ),
            (
                "L-sit",
                "Support hold|Tuck hold|Single leg extension",
                "Dip support",
                "Shrugging the shoulders",
                0,
            ),
            (
                "V-sit",
                "Seated leg lifts|L-sit|High L-sit|Tuck V-sit",
                "L-sit",
                "Swinging the legs",
                0,
            ),
            (
                "Pistol Squat",
                "Box squat|Split squat|Assisted pistol|Box pistol",
                "Stable squat",
                "Lifting the heel",
                0,
            ),
        ]
    ):
        add(
            "skills",
            title,
            "Start with " + prep.lower() + ".",
            num,
            position=i,
            steps=steps.replace("|", "\n") + "\n" + title,
            category="Intermediate" if i in [3, 8, 10] else "Advanced",
            details="Common mistake · " + mistake + ".",
            featured=i in [0, 1, 3, 6],
        )
    for i, (name, n) in enumerate(
        zip(
            ["Push-ups", "Pull-ups", "Dips", "Squats", "Planks", "Handstands"],
            [9, 31, 30, 0, 0, 10],
            strict=True,
        )
    ):
        add("movements", name, num=n, position=i)
    for i, (level, plan, n) in enumerate(
        [
            (
                "Beginner",
                "Push-ups · 2 × 6\nAssisted pull-ups · 2 × 4\nSquats · 2 × 10\nPlanks · 2 × 15 s",
                9,
            ),
            (
                "Intermediate",
                "Pull-ups · 3 × 5\nDips · 3 × 6\nPike push-ups · 3 × 6\nL-sits · 3 × 10 s",
                22,
            ),
            (
                "Advanced",
                "Muscle-ups · 3 × 2\nHandstands · 3 × 15 s\nFront levers · 3 × 5 s\nPlanche · 3 × 5 s\nHandstand push-ups · 3 × 3",
                10,
            ),
        ]
    ):
        add(
            "programs",
            level,
            "Monday and Thursday · Rest 90–120 seconds between sets.",
            n,
            steps=plan,
            details="Use a supported variation first. Add one rep or a few seconds when all sets feel controlled.",
            category=level,
            sample=True,
            position=i,
        )
    for i, name in enumerate(
        ["Parallettes", "Pull-up bars", "Resistance bands", "Apparel", "Accessories"]
    ):
        add(
            "shop",
            name,
            "Illustrative image · Coming Soon",
            0,
            category=name,
            position=i,
            sample=True,
            details="Coming Soon",
        )
    for i, (title, body) in enumerate(FAQ):
        add("faq", title, body, position=i)

    if Seed.objects.get_or_create(key="community-release-v2")[1]:
        # Archive obsolete records without deleting historical assets or people.
        Entry.objects.filter(
            kind__in=["pages", "homepage", "navigation", "seo"],
            slug__in=["gallery", "join", "signup"],
        ).update(kind=Concat(Value("old_"), "kind"), published=False)
        Entry.objects.filter(kind="settings", slug="contact", body="").update(
            body="team@calisthenics.example"
        )
        Entry.objects.filter(
            kind="pages",
            slug="privacy",
            body__contains="manage applications and reserve places. Email delivery uses an SMTP provider.",
        ).update(
            body="Draft for legal review\n\nWe use account information for authentication and event reservations. The team manages public community and athlete profiles with permission. Contact us to correct or remove a listing. Video previews and maps may connect to external providers. We use email services to deliver codes."
        )
        Entry.objects.filter(
            kind="pages",
            slug="terms",
            body__endswith="Catalogue previews are not offers for sale.",
        ).update(
            body="Draft for legal review\n\nUse your own contact information. Under 18s need guardian consent. Training is voluntary. Confirm availability, delivery and payment terms directly with the team before paying. Orders are dispatched after payment verification."
        )
        if not Entry.objects.filter(kind="locations").exists():
            Entry.objects.create(
                kind="locations",
                slug="training-spot",
                title="Training spot · replace before publishing",
                body="Faisalabad, Punjab, Pakistan",
                link="https://www.google.com/maps/search/?api=1&query=Faisalabad",
                published=False,
                sample=True,
            )
        for clip in Entry.objects.filter(kind="reels", link="").exclude(shortcode=""):
            clip.link = f"https://www.instagram.com/reel/{clip.shortcode}/"
            clip.category = "instagram"
            clip.save(update_fields=["link", "category"])
        Entry.objects.filter(kind="gallery").update(
            kind=Concat(Value("old_"), "kind"), published=False
        )
        Entry.objects.filter(
            kind="navigation",
            link__in=["/join", "/login", "/account", "/signup", "/gallery"],
        ).update(published=False)
        Entry.objects.filter(kind="homepage", link="/join").update(
            link="/community", details="Meet the community"
        )
        Entry.objects.filter(kind="homepage", slug="shop", title="Coming soon").update(
            title="Equipment shop",
            body="Browse training equipment and order directly from our team.",
        )
        Entry.objects.filter(
            kind__in=["pages", "homepage"], slug="reels", title="From Instagram"
        ).update(title="Reels & videos")
        Entry.objects.filter(
            kind="pages", slug="shop", title="Shop · Coming Soon"
        ).update(title="Equipment shop", details=ORDER)
        Entry.objects.filter(
            kind="pages",
            slug="community",
            details="Training partners can share progress, practise skills and plan workshops. Respect every starting point.",
        ).update(details=COMMUNITY)
        Entry.objects.filter(
            kind="pages",
            slug="calisthenics",
            details="Build strength, balance and coordination with little equipment. Learn the basic movements below.",
        ).update(details=GUIDE)
        Entry.objects.filter(
            kind="shop", body="Illustrative image · Coming Soon"
        ).update(
            body="Contact the team for specifications and stock updates.", details=""
        )
        Entry.objects.filter(
            kind="skills",
            slug="planche",
            steps="Planche lean\nTuck planche\nAdvanced tuck\nStraddle planche\nPlanche",
        ).update(
            steps="Planche Lean\nTuck Planche\nAdvanced Tuck Planche\nStraddle Planche\nFull Planche"
        )
        for line in [
            "Where do you train?|Check Locations for confirmed spots in Faisalabad.",
            "Can I start as a beginner?|Yes. The beginner plan includes assisted movements.",
            "Do I need equipment?|Start with floor movements. Pulling exercises need a secure bar.",
            "How do I join?|Verify your email and complete the separate Join Us form.",
            "Is there an age limit?|You must be 13 or older. Under 18s need guardian consent.",
            "How do I reserve a place?|Sign in and open an upcoming event.",
            "Can I cancel a reservation?|Open My events in your account to cancel.",
            "Will my profile appear publicly?|Only adults who opt in and receive approval are listed.",
            "Can I buy equipment?|The shop is a preview only.",
            "How can I suggest a spot?|Send the details through Contact.",
        ]:
            title, body = line.split("|")
            row = Entry.objects.filter(kind="faq", slug=slugify(title), body=body)
            updated = dict(FAQ).get(title)
            if updated:
                row.update(body=updated)
            else:
                row.update(kind=Concat(Value("old_"), "kind"), published=False)
