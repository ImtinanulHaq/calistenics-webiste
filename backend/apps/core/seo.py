import json
from urllib.parse import urljoin

import requests
from django.conf import settings
from django.http import HttpResponse
from django.middleware.csrf import get_token
from django.utils.html import escape, json_script

from .models import live
from .routes import BUILT_IN, DETAIL, PRIVATE, PUBLIC
from .snapshot import public_data, revision
from .views import profile, public_bundle, public_settings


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
        + list(
            live()
            .filter(kind="pages")
            .exclude(slug__in=BUILT_IN)
            .values_list("slug", flat=True)
        )
        + [f"{x.kind}/{x.slug}" for x in live().filter(kind__in=DETAIL)]
    )
    return HttpResponse(
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
        + "".join(f"<url><loc>{escape(origin(r) + '/' + p)}</loc></url>" for p in pages)
        + "</urlset>",
        content_type="application/xml",
    )


@public_data
def page_data(version):
    config = public_settings(version)
    bundle = public_bundle(version)
    guest = json_script({**config, **bundle, "user": None}, "initial-site")
    return config, bundle, guest


def index(r, route=""):
    path = route.rstrip("/")
    parts = path.split("/")
    key = parts[0]
    b, bundle, guest = page_data(revision())
    items = bundle["items"]

    def find(kind, slug):
        return next((i for i in items if i["kind"] == kind and i["slug"] == slug), None)

    item = find("pages", key)
    title = key.replace("-", " ").title()
    valid = path in [
        "",
        "performance-hub/sign-in",
        "performance-hub/sign-up",
    ] + PUBLIC + PRIVATE or (len(parts) == 1 and bool(item) and key != "404")
    if len(parts) == 2 and key in DETAIL:
        item = find(key, parts[1])
        valid = bool(item)
    if not valid:
        item = find("pages", "404")
        title = "Page not found"
    base = origin(r)
    url = base + "/" + path
    seo = find("seo", key or "home")
    title = (seo or item)["title"] if seo or item else title or b["tagline"]
    desc = (
        (seo or item)["body"][:190]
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
    if item and item["starts"]:
        location = next(
            (i["title"] for i in items if i["id"] == str(item["location"])),
            item["details"],
        )
        data.append(
            {
                "@type": "Event",
                "name": title,
                "startDate": item["starts"],
                "location": location,
            }
        )
    if key == "faq":
        data.append(
            {
                "@type": "FAQPage",
                "mainEntity": [
                    {
                        "@type": "Question",
                        "name": q["title"],
                        "acceptedAnswer": {"@type": "Answer", "text": q["body"]},
                    }
                    for q in items
                    if q["kind"] == "faq"
                ],
            }
        )
    meta = f'<title>{escape(name)}</title><link rel="canonical" href="{escape(url)}"><meta name="description" content="{escape(desc)}">'
    if not path:
        hero = find("homepage", "hero")
        slides = (
            [
                a
                for a in [hero["video_data"], hero["image_data"], *hero["extra_data"]]
                if a
            ]
            if hero
            else []
        )
        order = hero.get("slide_order", []) if hero else []
        cover = min(
            slides,
            key=lambda a: (
                order.index(str(a["id"])) if str(a["id"]) in order else len(order)
            ),
            default=None,
        )
        if cover and cover == hero["video_data"]:
            meta += f'<link rel="preload" as="image" fetchpriority="high" href="{escape(cover["small"])}">'
        elif cover and cover["small"]:
            small, full = escape(cover["small"]), escape(cover["file"])
            meta += f'<link rel="preload" as="image" fetchpriority="high" href="{full}" imagesrcset="{small} 720w, {full} 2000w" imagesizes="(max-width:500px) 320px, (max-width:760px) 100vw, 62vw">'
    if not valid or key in PRIVATE:
        meta += '<meta name="robots" content="noindex">'
    assets = b["assets"]
    if "favicon" in assets and assets["favicon"]["file"]:
        meta += f'<link rel="icon" href="{escape(assets["favicon"]["file"])}">'
    image = (item and item["image_data"]) or assets.get("share")
    for k, v in {
        "title": name,
        "description": desc,
        "url": url,
        "type": "website",
        "image": urljoin(base, image["file"]) if image and image["file"] else "",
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
        script = guest
        if r.user.is_authenticated and key != "performance-hub":
            script = json_script(
                {**b, **bundle, "user": profile(r.user)}, "initial-site"
            )
        template = template.replace(
            '<div id="root">',
            str(script) + '<div id="root">',
        )
    return HttpResponse(
        template.replace("</head>", meta + "</head>"), status=200 if valid else 404
    )
