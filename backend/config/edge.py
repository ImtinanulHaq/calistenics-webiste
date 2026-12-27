from ipaddress import ip_address
from threading import Lock

from django.conf import settings
from django.db import DatabaseError, connection
from django.http import JsonResponse


def health(request):
    return JsonResponse({"healthy": True})


def ready(request):
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
    except DatabaseError:
        return JsonResponse({"ready": False}, status=503)
    return JsonResponse({"ready": True})


def client_ip(request):
    # Render Free public ingress only. Ignore user-supplied X-Real-IP and XFF.
    try:
        return str(ip_address(request.META.get("HTTP_CF_CONNECTING_IP", "")))
    except ValueError:
        return request.META.get("REMOTE_ADDR", "127.0.0.1")


class Headers:
    def __init__(self, get_response):
        self.next = get_response
        self.media_slot = Lock()

    def __call__(self, request):
        if request.path in ("/healthz", "/readyz"):
            return (health if request.path == "/healthz" else ready)(request)
        if request.path == "/index.html":
            request.path_info = request.path = "/"
        if (
            request.method in ("POST", "PATCH", "PUT")
            and int(request.META.get("CONTENT_LENGTH") or 0) > 26_000_000
        ):
            return JsonResponse({"error": "File too large."}, status=413)
        # The Render entry point uses one process and two request threads.
        # Reserve at most one for multipart body reads, storage and validation.
        if (
            request.path.startswith("/api/v1/admin/media/")
            and request.method in ("POST", "PATCH")
            and request.content_type == "multipart/form-data"
        ):
            if not self.media_slot.acquire(blocking=False):
                return JsonResponse(
                    {
                        "error": "Another upload is in progress. Wait for it to finish and retry."
                    },
                    status=409,
                    headers={"Cache-Control": "no-store"},
                )
            try:
                response = self.next(request)
            finally:
                self.media_slot.release()
        else:
            response = self.next(request)
        if (
            request.path.startswith("/published-media/")
            and response.status_code in (200, 206)
            and response.get("Accept-Ranges") == "bytes"
        ):
            response["Cache-Control"] = "private, max-age=300"
        host = settings.STORAGE_ORIGIN
        response["Content-Security-Policy"] = response.get(
            "Content-Security-Policy"
        ) or (
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            f"img-src 'self' https://i.ytimg.com data: blob: {host}; media-src 'self' blob: {host}; "
            "frame-src https://www.youtube-nocookie.com https://www.instagram.com https://www.google.com; "
            "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'"
        )
        response["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        response["X-Frame-Options"] = "DENY"
        return response
