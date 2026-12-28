"""Separate Django sessions for the site and the member-only training API."""

from django.conf import settings
from django.contrib.sessions.middleware import SessionMiddleware

HUB_PATH = "/api/v1/hub/"
HUB_COOKIE = "crew_hub"


class ScopedSessions(SessionMiddleware):
    def process_request(self, request):
        request.hub_scope = request.path_info.startswith(HUB_PATH)
        name = settings.SESSION_COOKIE_NAME
        if request.hub_scope:
            # Keep Django's signing, expiry, rotation and invalidation mechanisms.
            # Never change process-wide settings in a threaded worker.
            request.COOKIES = request.COOKIES.copy()
            request.COOKIES.pop(name, None)
            if HUB_COOKIE in request.COOKIES:
                request.COOKIES[name] = request.COOKIES[HUB_COOKIE]
        super().process_request(request)
        if (
            name in request.COOKIES
            and request.session.get("hub_scope", False) != request.hub_scope
        ):
            # Reject a copied cookie even when renamed. Do not revoke the original.
            request.session = self.SessionStore()

    def process_response(self, request, response):
        if not getattr(request, "hub_scope", False):
            return super().process_response(request, response)
        if request.session.modified and not request.session.is_empty():
            request.session["hub_scope"] = True
        response = super().process_response(request, response)
        name = settings.SESSION_COOKIE_NAME
        if name in response.cookies:
            original = response.cookies.pop(name)
            response.cookies[HUB_COOKIE] = original.value
            response.cookies[HUB_COOKIE].update(original)
            response.cookies[HUB_COOKIE]["path"] = HUB_PATH
        return response
