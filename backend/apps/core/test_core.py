import io
from datetime import timedelta
from unittest.mock import patch

import pytest
from django.core.cache import cache
from django.utils.timezone import now
from PIL import Image
from rest_framework.exceptions import ValidationError
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.media_library.service import check, store_image
from apps.reels.validation import shortcode

from .models import KINDS, Entry, Media, Registration
from .seed import seed

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def clear():
    cache.clear()


def client(role="member", age=22):
    api = APIClient()
    if role != "visitor":
        user = User.objects.create(
            email=str(User.objects.count()) + "@example.test",
            role=role,
            age=age,
            name="Name",
        )
        api.force_authenticate(user)
    return api


@pytest.mark.parametrize("role", ["visitor", "member", "editor", "admin", "owner"])
def test_permissions(role):
    api = client(role)
    for section in KINDS + [
        "members",
        "community",
        "staff",
        "messages",
        "registrations",
        "media",
        "audit",
        "overview",
        "athletes",
    ]:
        expect = role in ["admin", "owner", "editor"]
        if section in [
            "members",
            "community",
            "messages",
            "registrations",
            "audit",
            "athletes",
            "settings",
            "seo",
            "social",
            "navigation",
        ]:
            expect = role in ["admin", "owner"]
        if section == "staff":
            expect = role == "owner"
        assert api.get("/api/v1/admin/" + section + "/").status_code == (
            200 if expect else 403
        )
    assert api.get("/api/v1/me/").status_code == (403 if role == "visitor" else 200)
    assert api.get("/api/v1/content/").status_code == 200
    assert api.get("/api/v1/site-config/").status_code == 200


def test_editor():
    api = client("editor")
    path = "/api/v1/admin/skills/"
    data = {"title": "Tuck", "body": "<script>test</script>hold", "slug": "tuck"}
    assert api.post(path, {**data, "link": "javascript:alert(1)"}).status_code == 400
    item = api.post(path, data, format="json").json()
    assert item["body"] == "hold"
    url = path + item["id"] + "/"
    detail = "/api/v1/content/skills/tuck/"
    assert api.get(detail).status_code == 404
    assert api.patch(url, {"published": True}, format="json").status_code == 200
    assert api.get(detail).json()["title"] == "Tuck"
    assert api.get("/api/v1/content/skills/", {"q": "' OR 1=1--"}).json()["count"] == 0
    assert api.delete(url).status_code == 200
    assert api.get(detail).status_code == 404
    assert api.patch(url, {"deleted": False}, format="json").status_code == 200
    assert not Entry.objects.get().deleted
    assert (
        api.patch("/api/v1/admin/settings/" + item["id"] + "/", data).status_code == 403
    )


def test_events():
    a, b = client(), client()
    e = Entry.objects.create(
        kind="events",
        slug="test",
        title="Test",
        capacity=1,
        published=True,
        starts=now() + timedelta(days=1),
    )
    url = f"/api/v1/me/events/{e.id}/"
    for who, status in [(a, 200), (a, 400), (b, 400)]:
        assert who.post(url, {"medical": True}, format="json").status_code == status
    assert b.delete(url).status_code == 200 and Registration.objects.count() == 1
    assert a.delete(url).status_code == 200 and Registration.objects.count() == 0
    assert b.post(url, {}).status_code == 400


def test_contact():
    c = client("visitor")
    data = {"name": "Test", "email": "test@example.test", "body": "hello"}
    assert c.post("/api/v1/contact/", data | {"website": "trap"}).status_code == 400
    for _ in range(4):
        assert c.post("/api/v1/contact/", data).status_code == 201
    assert c.post("/api/v1/contact/", data).status_code == 429
    assert (
        APIClient(enforce_csrf_checks=True)
        .post("/api/v1/contact/", data, HTTP_ORIGIN="https://example.net")
        .status_code
        == 403
    )


def test_manual_directories():
    owner = client("owner")
    guest = client("visitor")
    assert client().post("/api/v1/me/apply/", {}, format="json").status_code == 400
    assert owner.get("/api/v1/admin/applications/").status_code == 400
    member = {"title": "Test", "category": "Beginner", "published": True}
    url = "/api/v1/admin/community/"
    assert owner.post(url, member, format="json").status_code == 200
    assert guest.get("/api/v1/content/athletes/").json()["count"] == 0
    assert (
        owner.post("/api/v1/admin/athletes/", member, format="json").status_code == 400
    )
    asset = Media.objects.create(file="test.webp", status="ready", alt="test")
    data = member | {
        "image": str(asset.id),
        "body": "Introduction",
        "steps": "Planche",
        "details": "About me",
    }
    assert owner.post("/api/v1/admin/athletes/", data, format="json").status_code == 200
    assert guest.get("/api/v1/content/athletes/test/").json()["steps"] == "Planche"
    assert guest.get("/api/v1/content/community/").json()["count"] == 1


def test_pdf():
    import base64

    owner = client("owner")
    url = "/api/v1/admin/programs/"
    d = {"title": "A", "published": True, "pdf": "invalid"}
    assert owner.post(url, d, format="json").status_code == 400
    assert not Entry.objects.exists()
    from pypdf import PdfWriter

    output = io.BytesIO()
    writer = PdfWriter()
    writer.add_blank_page(120, 120)
    writer.write(output)
    raw = output.getvalue()
    d["pdf"] = base64.b64encode(raw).decode()
    result = owner.post(url, d, format="json").json()
    link = "/api/v1/programs/a/pdf/"
    assert client("visitor").get(link).content == raw
    owner.patch(url + result["id"] + "/", {"published": False}, format="json")
    assert client("visitor").get(link).status_code == 404


def test_reel():
    assert shortcode("https://www.instagram.com/reel/abc_X-2/?igsh=a") == "abc_X-2"
    for bad in [
        "http://instagram.com/reel/x",
        "https://instagram.com.evil/reel/x",
        "<script>",
        "https://instagram.com/reel/a/b",
    ]:
        with pytest.raises(ValidationError):
            shortcode(bad)


def test_image(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    f = io.BytesIO()
    Image.new("RGB", (16, 16)).save(f, "PNG")
    check(f, ".png")
    with pytest.raises(ValidationError):
        check(f, ".jpg")
    with pytest.raises(ValidationError):
        check(io.BytesIO(b"<svg/>"), ".png")
    m = Media(alt="test")
    store_image(m, f)
    assert m.file.name.endswith(".webp") and len(list(tmp_path.iterdir())) == 2


def test_seed_and_seo(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    with patch("apps.core.seed.store_image"):
        seed()
        obj = Entry.objects.get(kind="skills", slug="planche")
        obj.title = "Changed"
        obj.save()
        Entry.objects.get(kind="skills", slug="handstand").delete()
        seed()
        assert Entry.objects.filter(kind="skills").count() == 10
        obj.refresh_from_db()
        assert obj.title == "Changed"
    visitor = client("visitor")
    assert visitor.get("/sitemap.xml").status_code == 200
    assert visitor.get("/robots.txt").status_code == 200
    with patch("apps.core.seo.requests.get") as http:
        http.return_value.text = "<head></head>"
        assert visitor.get("/nothing").status_code == 404
        assert b"Changed" in visitor.get("/skills/planche").content
        assert b"noindex" in visitor.get("/admin").content


def test_graphic_slots():
    from .graphics import POSES, PRODUCTS, diagram

    for name in [*POSES, *PRODUCTS]:
        assert diagram("sample-" + name).size == (1200, 800)
    assert diagram("skills-handstand") is None


def test_upload_boundary(monkeypatch):
    from django.core.files.uploadedfile import SimpleUploadedFile

    from apps.media_library.service import upload

    monkeypatch.setenv("IMAGE_MB", "0")
    with pytest.raises(ValidationError, match="too large"):
        upload(Media(), SimpleUploadedFile("image.jpg", b"wrong"))
    with pytest.raises(ValidationError, match="description"):
        upload(Media(category="other"), SimpleUploadedFile("image.mp4", b"wrong"))


def test_page_editor(settings, tmp_path):
    from .routes import BUILT_IN

    settings.MEDIA_ROOT = tmp_path

    # A seeded record needs the same file type as the worker's processed output.
    def processed(asset, source):
        asset.file = "test.webp"

    with patch("apps.core.seed.store_image", side_effect=processed):
        seed()
    owner = client("owner")
    editor = client("editor")
    visitor = client("visitor")
    base = "/api/v1/admin/pages/"
    rows = owner.get(base).json()
    assert BUILT_IN.issubset({row["slug"] for row in rows})
    for row in rows:
        path = base + row["id"] + "/"
        data = {"title": "Updated " + row["slug"], "body": "Visible introduction"}
        assert owner.patch(path, data, format="json").status_code == 200
        assert (
            visitor.get("/api/v1/content/pages/" + row["slug"] + "/").json()["title"]
            == data["title"]
        )
        if row["slug"] == "login":
            assert editor.patch(path, data, format="json").status_code == 403
            assert (
                owner.patch(path, {"slug": "other"}, format="json").status_code == 400
            )
    with patch("apps.core.seed.store_image"):
        seed()
    assert Entry.objects.filter(
        kind="pages", title__startswith="Updated "
    ).count() == len(rows)
    extra = owner.post(
        base, {"title": "Our mission", "published": True}, format="json"
    ).json()
    with patch("apps.core.seo.requests.get") as http:
        http.return_value.text = "<head></head>"
        assert visitor.get("/our-mission").status_code == 200
        assert b"/our-mission" in visitor.get("/sitemap.xml").content
        owner.patch(base + extra["id"] + "/", {"published": False}, format="json")
        assert visitor.get("/our-mission").status_code == 404
        assert b"/our-mission" not in visitor.get("/sitemap.xml").content


def test_video_management():
    a = client("owner")
    link = "https://youtu.be/abcdefghijk"
    meta = "/api/v1/video-metadata/"
    assert client().post(meta, {"url": link}).status_code == 403
    with patch("apps.core.validation.requests.get") as fetch:
        fetch.return_value.json.return_value = {
            "title": "Routine",
            "author_name": "Coach",
        }
        assert a.post(meta, {"url": "https://other.example"}).status_code == 400
        fetch.assert_not_called()
        assert a.post(meta, {"url": link}).json()["title"] == "Routine"
        ig = "https://www.instagram.com/reel/abc/"
        assert a.post(meta, {"url": ig}).json()["thumbnail"] == ""
        assert "instagram_oembed" in fetch.call_args.args[0]
    base = "/api/v1/admin/reels/"
    row = a.post(
        base, {"title": "Sample", "link": link, "published": True}, format="json"
    ).json()
    assert row["category"] == "youtube"
    path = base + row["id"] + "/"
    assert a.patch(path, {"link": ig}, format="json").json()["category"] == "instagram"
    clip = Media.objects.create(file="sample.mp4", status="ready", alt="clip")
    assert a.patch(path, {"video": str(clip.pk)}, format="json").status_code == 400
    assert (
        a.patch(path, {"video": str(clip.pk), "link": ""}, format="json").json()[
            "category"
        ]
        == "upload"
    )
    assert (
        client("visitor")
        .get("/api/v1/content/reels/sample/")
        .json()["video_data"]["file"]
        .endswith("mp4")
    )


def test_contact_fields_and_maps():
    a = client("admin")
    for slug, bad, good in [
        ("whatsapp", "00", "+923000000000"),
        ("instagram", "https://fake.org/", "https://instagram.com/profile"),
        ("contact", "invalid", "a@example.org"),
    ]:
        data = {"title": slug, "published": True, "body": bad}
        assert a.post("/api/v1/admin/settings/", data, format="json").status_code == 400
        data["body"] = good
        assert a.post("/api/v1/admin/settings/", data, format="json").status_code == 200
        assert a.get("/api/v1/site-config/").json()[slug] == good
    url = "/api/v1/admin/locations/"
    assert (
        a.post(
            url, {"title": "Park", "link": "https://example.com/"}, format="json"
        ).status_code
        == 400
    )
    assert (
        a.post(
            url,
            {"title": "Park", "link": "https://maps.app.goo.gl/example"},
            format="json",
        ).status_code
        == 200
    )


def test_authorised_instagram_cover(monkeypatch, settings, tmp_path):
    from apps.reels.instagram import account_clip, cover

    settings.MEDIA_ROOT = tmp_path
    monkeypatch.setenv("INSTAGRAM_ACCESS_TOKEN", "fixture")
    assert cover("abc", "https://cdninstagram.com.example.org/x.jpg", "") is None
    buf = io.BytesIO()
    Image.new("RGB", (100, 150)).save(buf, format="JPEG")
    with patch("apps.reels.instagram.requests.get") as fetch:
        response = fetch.return_value
        response.json.return_value = {
            "data": [
                {"permalink": "https://www.instagram.com/reel/abc2/"},
                {
                    "permalink": "https://www.instagram.com/reel/abc/",
                    "caption": "Routine\nTry this",
                    "thumbnail_url": "https://x.cdninstagram.com/x.jpg",
                },
            ]
        }
        download = response.__enter__.return_value
        download.status_code = 200
        download.headers = {"Content-Type": "image/jpeg"}
        download.iter_content.return_value = [buf.getvalue()]
        assert account_clip("missing") is None
        result = account_clip("abc")
        assert result["title"] == "Routine"
        assert result["thumbnail"].endswith(".webp")
        assert account_clip("abc")["image"] == result["image"]
        assert fetch.call_count == 4
        assert fetch.call_args.kwargs["allow_redirects"] is False


def test_public_snapshot_does_not_store_sessions(django_assert_num_queries):
    from django.test import Client

    member = User.objects.create(email="private@example.test", name="Private")
    signed_in = Client()
    signed_in.force_login(member)
    Entry.objects.create(kind="faq", slug="example", title="Visible", published=True)
    with (
        patch("apps.core.seo.revision", return_value=object()),
        patch("apps.core.seo.requests.get") as http,
    ):
        http.return_value.text = '<head></head><div id="root"></div>'
        personal = signed_in.get("/faq")
        assert member.email.encode() in personal.content
        with django_assert_num_queries(0):
            anonymous = Client().get("/faq")
        assert member.email.encode() not in anonymous.content
        assert b"Visible" in anonymous.content
        assert (
            personal["Cache-Control"]
            == anonymous["Cache-Control"]
            == "private, no-store"
        )


def test_admin_listing_query_budget(django_assert_num_queries):
    from .views import listing

    for i in range(4):
        clip = Media.objects.create(alt=str(i), file=f"{i}.mp4", status="ready")
        Entry.objects.create(kind="reels", slug=str(i), title=str(i), video=clip)
    with django_assert_num_queries(2):
        assert len(listing("reels")) == 4
    with django_assert_num_queries(4):
        assert sorted(row["usage"] for row in listing("media")) == [
            [str(i)] for i in range(4)
        ]
    with django_assert_num_queries(3):
        assert listing("overview")["counts"]["Published"] == 0


def test_single_snapshot_build_per_worker():
    from concurrent.futures import ThreadPoolExecutor
    from time import sleep

    from .snapshot import public_data

    calls = []

    @public_data
    def build(key):
        calls.append(key)
        sleep(0.01)
        return key

    with ThreadPoolExecutor(max_workers=4) as pool:
        assert list(pool.map(build, [1] * 8)) == [1] * 8
    assert build(2) == 2
    assert build(None) is None
    assert calls == [1, 2, None]
