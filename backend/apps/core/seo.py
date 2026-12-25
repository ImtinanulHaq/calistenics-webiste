import json

import requests
from django.conf import settings
from django.http import HttpResponse
from django.middleware.csrf import get_token
from django.utils.html import escape, json_script

from .models import brand, live
from .views import profile, public_bundle, public_people, public_settings

PUBLIC = [
    "about",
    "calisthenics",
    "community",
    "athletes",
    "programs",
    "skills",
    "events",
    "gallery",
    "reels",
    "shop",
    "join",
    "locations",
    "faq",
    "contact",
    "privacy",
    "terms",
    "guidelines",
]
PRIVATE = [
    "login",
    "signup",
    "forgot-password",
    "reset-password",
    "verify-otp",
    "account",
    "admin",
    "offline",
    "403",
    "500",
]
DETAIL = ["programs", "skills", "events", "shop"]


def origin(r):
    return r.build_absolute_uri("/")[:-1]


def robots(r):
    return HttpResponse(
        "User-agent: *\n"
        + "".join("Disallow: /" + p + "\n" for p in PRIVATE + ["api"])
        + "Sitemap: "
        + origin(r)
        + "/sitemap.xml",
        content_type="text/plain",
    )


def sitemap(r):
    pages = (
        [""]
        + PUBLIC
        + [f"{x.kind}/{x.slug}" for x in live().filter(kind__in=DETAIL)]
        + ["athletes/" + str(u["id"]) for u in public_people()]
    )
    return HttpResponse(
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
        + "".join(f"<url><loc>{escape(origin(r) + '/' + p)}</loc></url>" for p in pages)
        + "</urlset>",
        content_type="application/xml",
    )


def index(r, route=""):
    path = route.rstrip("/")
    parts = path.split("/")
    key = parts[0]
    item = live().filter(kind="pages", slug=key).first()
    title = key.replace("-", " ").title()
    valid = path in [""] + PUBLIC + PRIVATE
    if len(parts) == 2 and key in DETAIL:
        item = live().filter(kind=key, slug=parts[1]).first()
        valid = bool(item)
    if len(parts) == 2 and key == "athletes":
        person = next((p for p in public_people() if str(p["id"]) == parts[1]), None)
        valid = bool(person)
        if person:
            title = person["name"]
    b = brand()
    base = origin(r)
    url = base + "/" + path
    seo = live().filter(kind="seo", slug=key or "home").first()
    title = (seo or item).title if seo or item else title or b["tagline"]
    desc = (
        (seo or item).body[:190]
        if seo or item
        else b["tagline"] + " · " + b["location"]
    )
    name = title + " | " + b["name"]
    data = [
        {"@type": "Organization", "name": b["name"], "url": base},
        {
            "@type": "BreadcrumbList",
            "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": title, "item": url}
            ],
        },
    ]
    if item and item.starts:
        data.append(
            {
                "@type": "Event",
                "name": title,
                "startDate": item.starts.isoformat(),
                "location": item.location.title if item.location else item.details,
            }
        )
    if key == "faq":
        data.append(
            {
                "@type": "FAQPage",
                "mainEntity": [
                    {
                        "@type": "Question",
                        "name": q.title,
                        "acceptedAnswer": {"@type": "Answer", "text": q.body},
                    }
                    for q in live().filter(kind="faq")
                ],
            }
        )
    meta = f'<title>{escape(name)}</title><link rel="canonical" href="{escape(url)}"><meta name="description" content="{escape(desc)}">'
    if not path:
        hero = (
            live().filter(kind="homepage", slug="hero").select_related("image").first()
        )
        if hero and hero.image and hero.image.small and not hero.image.hidden:
            meta += f'<link rel="preload" as="image" fetchpriority="high" href="{hero.image.file.url}" imagesrcset="{hero.image.small.url} 720w, {hero.image.file.url} 2000w" imagesizes="(max-width:500px) 320px, (max-width:760px) 100vw, 62vw">'
    if not valid or key in PRIVATE:
        meta += '<meta name="robots" content="noindex">'
    assets = {
        x.slug: x.image
        for x in live()
        .filter(kind="settings", slug__in=["favicon", "share"])
        .select_related("image")
        if x.image and not x.image.hidden
    }
    if "favicon" in assets and assets["favicon"].file:
        meta += f'<link rel="icon" href="{assets["favicon"].file.url}">'
    image = (
        item.image
        if item and item.image and not item.image.hidden
        else assets.get("share")
    )
    for k, v in {
        "title": name,
        "description": desc,
        "url": url,
        "type": "website",
        "image": base + image.file.url if image and image.file else "",
        "card": "summary_large_image",
    }.items():
        meta += f'<meta property="og:{k}" content="{escape(v)}"><meta name="twitter:{k}" content="{escape(v)}">'
    meta += (
        '<script type="application/ld+json">'
        + json.dumps({"@context": "https://schema.org", "@graph": data}).replace(
            "<", "\\u003c"
        )
        + "</script>"
    )
    local = settings.BASE_DIR.parent / "frontend/dist/index.html"
    template = (
        local.read_text()
        if local.is_file()
        else requests.get("http://proxy:9091/", timeout=4, allow_redirects=False).text
    )
    if valid:
        get_token(r)
        initial = {
            **public_settings(),
            **public_bundle(),
            "user": profile(r.user) if r.user.is_authenticated else None,
        }
        template = template.replace(
            '<div id="root">',
            str(json_script(initial, "initial-site")) + '<div id="root">',
        )
    return HttpResponse(
        template.replace("</head>", meta + "</head>"), status=200 if valid else 404
    )
