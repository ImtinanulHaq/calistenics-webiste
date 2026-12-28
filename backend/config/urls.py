from django.conf import settings
from django.urls import path
from drf_spectacular.views import SpectacularAPIView

from apps.accounts.views import authentication
from apps.core import seo
from apps.core import views as v
from apps.core.documents import download
from apps.core.importer.views import imports
from apps.core.validation import metadata
from apps.hub.access import access
from apps.hub.views import hub
from apps.media_library.delivery import published

urlpatterns = [
    path("api/v1/hub/auth/<slug:action>/", access),
    path("api/v1/hub/<slug:action>/", hub),
    path("published-media/<uuid:pk>/<slug:field>/<str:filename>", published),
    path("api/v1/imports/<slug:action>/", imports),
    path("api/v1/video-metadata/", metadata),
    path("api/v1/programs/<slug:slug>/pdf/", download),
    path("health/", v.health),
    path("api/v1/auth/session/", v.session),
    path("api/v1/auth/<slug:action>/", authentication),
    path("api/v1/site-config/", v.config),
    path("api/v1/content/", v.public),
    path("api/v1/content/<slug:kind>/", v.public),
    path("api/v1/content/<slug:kind>/<slug:slug>/", v.public),
    path("api/v1/contact/", v.contact),
    path("api/v1/me/", v.me),
    path("api/v1/me/<slug:action>/", v.me),
    path("api/v1/me/events/<uuid:id>/", v.me, {"action": "events"}),
    path("api/v1/admin/<slug:section>/", v.manage),
    path("api/v1/admin/<slug:section>/<uuid:id>/", v.manage),
    path("robots.txt", seo.robots),
    path("sitemap.xml", seo.sitemap),
]
if not settings.SESSION_COOKIE_SECURE:
    urlpatterns.append(path("api/v1/schema/", SpectacularAPIView.as_view()))
urlpatterns.extend([path("", seo.index), path("<path:route>", seo.index)])
