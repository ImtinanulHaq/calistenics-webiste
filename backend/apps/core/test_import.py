import json
from io import BytesIO
from unittest.mock import MagicMock, patch

import pytest
from django.core.cache import cache
from django.db import DatabaseError
from PIL import Image

from .importer.media import fetch
from .importer.schema import schema
from .models import KINDS, Entry, ImportBatch, Media
from .test_core import client

pytestmark = pytest.mark.django_db
base = "/api/v1/imports/"


@pytest.fixture
def api():
    cache.clear()
    return client("admin")


def send(api, action, **data):
    return api.post(base + action + "/", data, format="json")


def body(records, section="faq", operation="create"):
    return dict(
        section=section,
        text=json.dumps(
            dict(
                schema_version="1.0",
                section=section,
                records=records,
                operation=operation,
            )
        ),
    )


def confirm(api, data):
    res = send(api, "preview", **data)
    assert res.status_code == 200 and res.json()["ticket"], res.content[:600]
    return send(api, "confirm", **data, ticket=res.json()["ticket"])


def test_permissions_and_format(api):
    for role in ("visitor", "member", "editor"):
        c = client(role)
        assert c.get(base + "templates/").status_code == 403
        assert send(c, "confirm").status_code == 403
    assert set(api.get(base + "templates/").json()) == set(KINDS)
    for invalid in [
        "{",
        "[]",
        '{"a":2,"a":3}',
        "[NaN]",
        "x" * 1000001,
        body([])["text"],
        body([{}] * 101)["text"],
    ]:
        assert send(api, "preview", section="faq", text=invalid).status_code == 400
    assert send(api, "preview", section="staff", text="{}").status_code == 400
    assert send(api, "confirm", **body([{}])).status_code == 400


def test_large_and_duplicate(api):
    rows = [
        dict(slug=f"question-{i}", title=f"Question {i}", body="Answer", published=True)
        for i in range(100)
    ]
    data = body(rows)
    preview = send(api, "preview", **data).json()
    assert not Entry.objects.exists()
    assert (
        send(api, "confirm", ticket=preview["ticket"], **body(rows[:2])).status_code
        == 400
    )
    resp = send(api, "confirm", ticket=preview["ticket"], **data)
    assert resp.status_code == 200, resp.content
    assert resp.json()["created_count"] == 100
    assert not send(api, "preview", **data).json()["ticket"]
    assert send(api, "confirm", ticket=preview["ticket"], **data).status_code == 400
    assert confirm(api, body(rows, operation="skip")).json()["skipped"] == 100
    assert api.get(base + "history/").json()[1]["total"] == 100
    assert send(api, "rollback", id=resp.json()["id"]).status_code == 200
    assert Entry.objects.filter(deleted=True).count() == 100
    assert send(api, "rollback", id=resp.json()["id"]).status_code == 400


def test_changes(api):
    row = Entry.objects.create(kind="faq", title="Question", slug="ask", body="Old")
    data = body([dict(slug="ask", body="New")], operation="update")
    review = send(api, "preview", **data).json()
    assert review["rows"][0]["before"]["body"] == "Old"
    row.body = "Changed"
    row.save()
    assert send(api, "confirm", ticket=review["ticket"], **data).status_code == 400
    resp = confirm(api, data).json()
    assert resp["updated_count"] == 1
    assert send(api, "rollback", id=resp["id"]).status_code == 200
    row.refresh_from_db()
    assert row.body == "Changed"
    resp = confirm(api, data).json()
    row.title = "Later"
    row.save()
    assert send(api, "rollback", id=resp["id"]).status_code == 400


def test_bad_rows(api):
    rows = [
        {"slug": str(i), "title": "Example", "body": "Text", **bad}
        for i, bad in enumerate(
            [
                {"title": ""},
                {"body": []},
                {"published": "yes"},
                {"position": True},
                {"deleted": True},
                {"body": "<script>x</script>"},
                {"slug": "??"},
            ]
        )
    ]
    data = body([*rows, dict(slug="okay", title="Question", body="Answer")])
    r = send(api, "preview", **data).json()
    assert all(x.get("error") for x in r["rows"][:-1])
    assert not r["ticket"]
    assert confirm(api, dict(data, skip=list(range(len(rows))))).json()[
        "skipped"
    ] == len(rows)
    for kind, bad in [
        ("settings", {"slug": "contact", "body": "wrong"}),
        ("events", {"starts": "2025-01-01"}),
        ("community", {"category": "other"}),
        ("shop", {"price": -1}),
        ("reels", {"link": "https://example.org"}),
        ("navigation", {"link": "javascript:alert(1)"}),
        ("athletes", {"image": "broken"}),
    ]:
        record = schema(kind)["example"]["records"][0] | bad
        assert not send(api, "preview", **body([record], kind)).json()["ticket"], kind


def test_examples_and_media(api):
    asset = Media.objects.create(file="cover.webp", status="ready", alt="cover")
    vid = Media.objects.create(file="video.mp4", status="ready", alt="video")
    for k in KINDS:
        record = schema(k)["example"]["records"][0]
        if k == "athletes":
            record["image"] = str(asset.pk)
        if k == "shop":
            record["extras"] = [str(asset.pk)]
        if k == "homepage":
            Entry.objects.create(kind=k, slug="hero", title="Hello")
        res = confirm(api, body([record], k, "update" if k == "homepage" else "create"))
        assert res.status_code == 200, (k, res.content)
    assert (
        confirm(
            api, body([dict(slug="manual", title="Test", video=str(vid.pk))], "reels")
        ).status_code
        == 200
    )
    assert Entry.objects.get(kind="shop").extras.get() == asset


def test_rollback_on_db_failure(api):
    rows = [
        dict(slug="a", title="A", body="first"),
        dict(slug="b", title="B", body="second"),
    ]
    with patch("apps.core.importer.engine.audit", side_effect=DatabaseError):
        assert confirm(api, body(rows)).status_code == 503
    assert not Entry.objects.exists() and not ImportBatch.objects.exists()


def test_remote(api, settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    url = "https://images.example.com/test.jpg"
    jpg = BytesIO()
    Image.new("RGB", (20, 40)).save(jpg, format="JPEG")
    with patch(
        "apps.core.importer.media.socket.getaddrinfo",
        return_value=[(0, 0, 0, "", ("127.0.0.1", 443))],
    ):
        assert (
            send(api, "photo", section="athletes", url=url, rights=True).status_code
            == 400
        )
    resp = MagicMock(status=200, headers={"Content-Type": "image/jpeg"})
    with (
        patch(
            "apps.core.importer.media.socket.getaddrinfo",
            return_value=[(0, 0, 0, "", ("8.8.8.8", 443))],
        ),
        patch("apps.core.importer.media.urllib3.HTTPSConnectionPool") as pool,
    ):
        pool.return_value.__enter__.return_value.urlopen.return_value.__enter__.return_value = resp
        resp.read1.side_effect = [jpg.getvalue(), b""]
        assert (
            send(api, "photo", section="athletes", url=url, rights=True).status_code
            == 200
        )
        assert pool.call_args.args[0] == "8.8.8.8"
        resp.status = 302
        with pytest.raises(ValueError):
            fetch(url)
    data = body(
        [schema("athletes")["example"]["records"][0] | {"image": url}], "athletes"
    )
    assert (
        send(api, "preview", **data).json()["photos"][url].startswith("data:image/webp")
    )
    assert not Media.objects.exists()
    res = confirm(api, data)
    assert res.status_code == 200, res.content
    assert Entry.objects.get().image.file.name.endswith(".webp")


def test_json_schema_catalog(api):
    from jsonschema import Draft202012Validator

    specs = api.get(base + "templates/").json()
    for spec in specs.values():
        Draft202012Validator.check_schema(spec["document"])
        Draft202012Validator(spec["document"]).validate(spec["example"])


def test_media_failure_and_mixed_modes(api, settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    src = "https://images.example.org/cover.png"
    from .importer.media import key

    photo = BytesIO()
    Image.new("RGB", (40, 40)).save(photo, format="WEBP")
    cache.set(key(api.handler._force_user, src), (photo.getvalue(), "thumbnail"))
    original = Entry.objects.create(kind="shop", slug="bars", title="Bars")
    data = body(
        [dict(slug="bars", price=40), dict(slug="new", title="Kit", image=src)], "shop"
    )
    data["modes"] = {"0": "update"}
    with patch("apps.core.importer.engine.audit", side_effect=DatabaseError):
        assert confirm(api, data).status_code == 503
    original.refresh_from_db()
    assert original.price is None and not Media.objects.exists()
    assert not list(tmp_path.rglob("*.webp"))
    res = confirm(api, data).json()
    assert res["created_count"] == res["updated_count"] == 1
    assert send(api, "rollback", id=res["id"]).status_code == 200
    original.refresh_from_db()
    assert original.price is None and Media.objects.count() == 1


def test_linked_event_prevents_rollback(api):
    from .models import Registration

    event = schema("events")["example"]["records"][0]
    res = confirm(api, body([event], "events")).json()
    Registration.objects.create(event=Entry.objects.get(), user=api.handler._force_user)
    assert send(api, "rollback", id=res["id"]).status_code == 400
    assert Entry.objects.get().deleted is False
