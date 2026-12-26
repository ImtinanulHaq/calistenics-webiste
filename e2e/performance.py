"""Read-only local request timings via manage.py shell. No records are printed."""

from statistics import median
from time import perf_counter

from apps.accounts.models import User
from apps.core.views import content
from django.db import connection
from rest_framework.test import APIClient


def measure(route):
    client = APIClient(HTTP_HOST="localhost")
    if route.startswith("/api/v1/admin/"):
        # Measure the view independently of login. Never create a real account.
        client.force_authenticate(user=User(role="owner", active=True))
    timings = []

    def record(execute, sql, params, many, context):
        start = perf_counter()
        try:
            return execute(sql, params, many, context)
        finally:
            timings.append((perf_counter() - start) * 1000)

    runs = []
    for _ in range(9):
        timings.clear()
        with connection.execute_wrapper(record):
            start = perf_counter()
            result = client.get(route)
            elapsed = (perf_counter() - start) * 1000
        assert result.status_code == 200, (route, result.status_code)
        runs.append((len(timings), sum(timings), elapsed))
    print(route, *(round(median(values), 2) for values in zip(*runs)))


print(
    content()
    .exclude(kind="settings")
    .explain(analyze=True, buffers=True)
    .splitlines()[0]
)
print("Route / SQL count / SQL ms / request ms")
for route in (
    "/",
    "/skills",
    "/faq",
    "/api/v1/content/",
    "/api/v1/content/skills/",
    "/api/v1/site-config/",
    "/api/v1/admin/media/",
    "/api/v1/admin/overview/",
):
    measure(route)
