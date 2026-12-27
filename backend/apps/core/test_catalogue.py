from io import StringIO

import pytest
from django.core.management import call_command
from rest_framework.test import APIClient

from apps.core.models import Entry


@pytest.mark.django_db
def test_catalogue():
    def populate(*args):
        stream = StringIO()
        call_command("populate_cali_crew", *args, stdout=stream)
        return stream.getvalue()

    sample = Entry.objects.create(kind="shop", slug="reserved", title="Private draft")
    hero = Entry.objects.create(
        kind="homepage", slug="hero", title="Edited", published=True
    )
    assert "update homepage/hero" in populate("--dry-run", "--update")
    assert Entry.objects.count() == 2
    populate()
    hero.refresh_from_db()
    assert hero.title == "Edited"
    populate("--update")
    assert "created 0, updated 0" in populate("--update")
    assert Entry.objects.get(pk=sample.pk).title == "Private draft"
    programs = Entry.objects.filter(kind="programs")
    assert programs.count() == 10
    assert sum(i.guide.count("Progression criteria |") for i in programs.exclude(category="Goal")) == 77
    assert all(len(i.steps.splitlines()) == 7 for i in programs)
    skills = Entry.objects.filter(kind="skills")
    assert skills.count() == 19
    assert all(
        "## Progression ladder" in i.guide and "## Common mistakes" in i.guide
        for i in skills
    )
    assert Entry.objects.filter(kind="athletes", image=None).count() == 3
    client = APIClient()
    response = client.get("/api/v1/content/")
    assert response.status_code == 200
    assert not any("guide" in item for item in response.json()["items"])
    assert (
        "Wall Push-up"
        in client.get("/api/v1/content/programs/totally-beginner/").json()["guide"]
    )
    programs.update(published=False)
    assert client.get("/api/v1/content/programs/totally-beginner/").status_code == 404
