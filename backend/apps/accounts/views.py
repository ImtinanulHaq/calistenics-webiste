from django.views.decorators.csrf import csrf_protect
from drf_spectacular.utils import extend_schema
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .services import Input, auth


@extend_schema(request=Input, responses=dict)
@api_view(["POST"])
@permission_classes([AllowAny])
@csrf_protect
def authentication(request, action):
    result = auth(request, action)
    return Response(result, status=400 if "error" in result else 200)
