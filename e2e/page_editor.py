"""Run the browser editor checks with an isolated local test DB and media folder."""

import json
import os
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path
from unittest.mock import patch
from socketserver import ThreadingMixIn
from wsgiref.simple_server import WSGIServer, WSGIRequestHandler, make_server

import django

project = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(project / "backend"))
os.environ["DJANGO_SETTINGS_MODULE"] = "config.settings.test"
django.setup()

from django.conf import settings
from django.core.management import call_command
from django.core.wsgi import get_wsgi_application
from django.test import Client
from django.urls import path
from django.views.static import serve
from apps.accounts.models import User
from apps.core.models import Entry
from config.urls import urlpatterns


class Server(ThreadingMixIn, WSGIServer):
    daemon_threads = True
    request_queue_size = 64


class Quiet(WSGIRequestHandler):
    def log_message(self, *args):
        pass


with tempfile.TemporaryDirectory() as tmp:
    settings.DATABASES["default"]["NAME"] = tmp + "/test.sqlite3"
    settings.MEDIA_ROOT = tmp + "/media"
    settings.PENDING_ROOT = tmp
    settings.INLINE_JOBS = True
    settings.ALLOWED_HOSTS = ["127.0.0.1"]
    dist = project / "frontend/dist"
    assert (dist / "index.html").exists(), "Build the frontend first."
    urlpatterns[:0] = [
        path("assets/<path:path>", serve, {"document_root": dist / "assets"}),
        path("theme.js", serve, {"path": "theme.js", "document_root": dist}),
        path("media/<path:path>", serve, {"document_root": settings.MEDIA_ROOT}),
    ]
    from PIL import Image

    Path(settings.MEDIA_ROOT).mkdir()
    Image.new("RGB", (50, 50), "navy").save(Path(settings.MEDIA_ROOT) / "test.webp")
    call_command("migrate", verbosity=0)

    # The editor check covers text changes. Avoid processing the whole photo library.
    def processed(asset, source):
        asset.file = "test.webp"

    with patch("apps.core.seed.store_image", side_effect=processed):
        call_command("seed")
    if "--catalogue" in sys.argv:
        call_command("populate_cali_crew", "--update")
    if "--hub" in sys.argv:
        from hub_fixture import run

        with make_server(
            "127.0.0.1", 0, get_wsgi_application(), server_class=Server, handler_class=Quiet
        ) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            try:
                run(server, tmp)
            finally:
                server.shutdown()
        sys.exit(0)
    owner = User.objects.create(email="owner@example.test", name="Test", role="owner")
    c = Client()
    c.force_login(owner)
    session = c.session
    session["start"] = time.time()
    session.save()
    with make_server(
        "127.0.0.1", 0, get_wsgi_application(), server_class=Server, handler_class=Quiet
    ) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            subprocess.run(
                [
                    "node",
                    str(
                        project
                        / (
                            "e2e/framing.mjs"
                            if "--framing" in sys.argv
                            else "e2e/catalogue.mjs"
                            if "--catalogue" in sys.argv
                            else "e2e/importer.mjs"
                            if "--imports" in sys.argv
                            else "e2e/directories.mjs"
                            if "--directories" in sys.argv
                            else "e2e/homepage.mjs"
                            if "--homepage" in sys.argv
                            else "e2e/page_editor.mjs"
                        )
                    ),
                ],
                check=True,
                text=True,
                input=json.dumps(
                    {
                        "port": server.server_port,
                        "session": session.session_key,
                        "pages": list(
                            Entry.objects.filter(kind="pages").values_list(
                                "slug", flat=True
                            )
                        ),
                    }
                ),
            )
        finally:
            server.shutdown()
