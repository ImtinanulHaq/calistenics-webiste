from django.conf import settings
from django.views.decorators.csrf import csrf_protect
from drf_spectacular.utils import extend_schema
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from . import devices
from .services import Input, auth


@extend_schema(request=Input, responses=dict)
@api_view(["POST"])
@permission_classes([AllowAny])
@csrf_protect
def authentication(request, action):
    if action in ("devices", "forget", "forget-all"):
        result = devices.manage(request, action)
    else:
        result = auth(request, action)
    response = Response(result, status=400 if "error" in result else 200)
    if hasattr(request, "admin_cookie"):
        name, value, age = request.admin_cookie
        response.set_cookie(
            name,
            value,
            max_age=max(age, 0),
            secure=settings.SESSION_COOKIE_SECURE,
            httponly=True,
            samesite="Strict",
            path=devices.PATH,
        )
    return response
