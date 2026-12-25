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
        "applications",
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
            "applications",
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


def test_profile():
    a, b = client(), client(age=16)
    data = {"name": "A", "bio": "Hello", "consent": True}
    assert a.patch("/api/v1/me/", data, format="json").json()["consent"]
    assert not b.patch("/api/v1/me/", data, format="json").json()["consent"]
    assert not a.get("/api/v1/content/athletes/").json()
    admin = client("admin")
    u = User.objects.get(age=22, role="member")
    assert (
        admin.patch(
            f"/api/v1/admin/athletes/{u.pk}/", {"approved": True}, format="json"
        ).status_code
        == 200
    )
    assert "email" not in a.get("/api/v1/content/athletes/").json()[0]
    form = dict(
        name="Test",
        age=22,
        area="test",
        phone="00000000",
        level="Beginner",
        goals="training",
        consent=True,
        medical=True,
    )
    assert a.post("/api/v1/me/apply/", form, format="json").status_code == 201
    assert a.post("/api/v1/me/apply/", form, format="json").status_code == 400
    assert not b.get("/api/v1/me/export/").json()["application"]
    assert (
        admin.patch(
            f"/api/v1/admin/applications/{u.application.pk}/",
            {"status": "Approved"},
            format="json",
        ).status_code
        == 200
    )
    assert a.get("/api/v1/me/").json()["application"]["status"] == "Approved"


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
    with pytest.raises(ValidationError, match="gallery"):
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
