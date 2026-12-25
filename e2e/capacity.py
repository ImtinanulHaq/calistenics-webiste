"""Run via docker compose exec -T backend python manage.py shell < e2e/capacity.py."""
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier
from uuid import uuid4

from django.db import connections
from django.utils.timezone import now
from rest_framework.exceptions import ValidationError
from apps.accounts.models import User
from apps.core.models import Entry,Registration
from apps.core.services import reserve

barrier=Barrier(2)
users=[User.objects.create(email=f"{uuid4()}@example.test",name="Test") for _ in range(2)]
event=Entry.objects.create(kind="events",title="Capacity check",slug=str(uuid4()),published=True,capacity=1,starts=now()+timedelta(hours=1))

def race(user):
    try:
        barrier.wait(timeout=10)
        reserve(user,event.pk,False)
        return True
    except ValidationError:
        return False
    finally:
        connections.close_all()

try:
    with ThreadPoolExecutor(2) as pool:
        assert sum(pool.map(race,users))==1
    assert Registration.objects.filter(event=event).count()==1
    print("Concurrent one-seat test passed")
finally:
    for user in users:
        user.delete()
    event.delete()
