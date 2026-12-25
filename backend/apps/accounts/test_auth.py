import re
from datetime import timedelta
import pytest
from django.core import mail
from django.core.cache import cache
from django.utils.timezone import now
from rest_framework.test import APIClient
from .models import Challenge,User

pytestmark=pytest.mark.django_db(transaction=True)
@pytest.fixture
def call():
 cache.clear()
 client=APIClient()
 def post(action,**data):
  return client.post('/api/v1/auth/'+action+'/',data,format='json')
 return post

person=dict(name='Test',email='Test@example.org',age=21)
def code():return re.search(r'\b\d{6}\b',mail.outbox[-1].body)[0]

def test_signup(call):
 assert call('signup',**person,role='owner').status_code==200
 assert not User.objects.exists()
 token=code()
 assert call('verify',code=token).status_code==200
 assert call('verify',code=token).status_code==400
 assert call('finish',new_password='tiny').status_code==400
 assert call('finish',new_password='a long test phrase here').status_code==200
 assert User.objects.get().role=='member'
 assert call('logout').status_code==200
 assert call('login',email=person['email'],password='a long test phrase here').status_code==200
 assert call('revoke',password='a long test phrase here').status_code==200

def test_expiry(call):
 call('signup',**person)
 assert call('resend').status_code==429
 token=code()
 for _ in range(5):assert call('verify',code='invalid').status_code==400
 assert call('verify',code=token).status_code==400
 cache.clear()
 call('signup',**person)
 Challenge.objects.update(created=now()-timedelta(minutes=11))
 assert call('verify',code=code()).status_code==400

def test_csrf():
 assert APIClient(enforce_csrf_checks=True).post('/api/v1/auth/signup/',person).status_code==403
