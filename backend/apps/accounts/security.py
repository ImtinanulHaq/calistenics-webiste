import time,json,logging,hashlib,hmac,base64,os
import requests
from cryptography.fernet import Fernet
from django.conf import settings
from django.core.cache import cache
from django.contrib.auth import logout
from django.contrib.auth.password_validation import CommonPasswordValidator
from django.core.exceptions import ValidationError as Invalid
from rest_framework.exceptions import APIException,Throttled,ValidationError
from rest_framework.throttling import BaseThrottle
from rest_framework.response import Response
from .models import Audit

def ip(request):return request.META.get('HTTP_X_REAL_IP',request.META.get('REMOTE_ADDR','127.0.0.1'))
def audit(r,event):
 actor=getattr(r.user,'pk',None)
 Audit.objects.create(actor=actor,action=event)
 logging.warning(json.dumps({'actor':str(actor),'event':event}))
def error(exc,context):
 from rest_framework.views import exception_handler
 r=exception_handler(exc,context)
 if r is None:
  logging.error('API failure %s',type(exc).__name__)
  return Response({'error':'Service temporarily unavailable.'},503)
 if r.status_code==403:audit(context['request'],'permission denied')
 data=r.data
 while isinstance(data,(list,dict)) and data:data=next(iter(data.values())) if isinstance(data,dict) else data[0]
 r.data={'error':str(data)}
 return r
class Timeout:
 def __init__(self,get_response):self.next=get_response
 def __call__(self,r):
  if r.user.is_authenticated and r.user.staff:
   if time.time()-r.session.get('start',0)>=28800: logout(r)
   else:r.session.set_expiry(1800)
  response=self.next(r)
  response['Cache-Control']='private, no-store'
  return response

def digest(value):return hmac.new(settings.OTP_PEPPER.encode(),value.encode(),'sha256').hexdigest()
def cipher():return Fernet(base64.urlsafe_b64encode(hashlib.sha256(settings.SECRET_KEY.encode()).digest()))
def limit(key,n,seconds):
 key=digest(key)
 try:
  if not cache.add(key,1,seconds) and cache.incr(key)>n:raise Throttled(seconds)
 except Throttled:raise
 except Exception:raise Unavailable()
class Unavailable(APIException):
 status_code=503
 default_detail='Service temporarily unavailable. Try again later.'
class Limit(BaseThrottle):
 def allow_request(self,r,view):
  if not r.user.is_authenticated:limit('anon'+ip(r),int(os.getenv('ANON_LIMIT','100')),60)
  return True

def password(value,staff=False):
 minimum=15 if staff else 12
 if not isinstance(value,str) or not minimum<=len(value)<=128:raise ValidationError(f'Use {minimum} to 128 characters.')
 try:CommonPasswordValidator().validate(value)
 except Invalid:raise ValidationError('Choose a less common password.')
 if settings.BREACH_CHECK:
  key=hashlib.sha1(value.encode(),usedforsecurity=False).hexdigest().upper()
  try:
   res=requests.get('https://api.pwnedpasswords.com/range/'+key[:5],headers={'Add-Padding':'true'},timeout=6)
   res.raise_for_status()
   rows=dict(row.split(':') for row in res.text.splitlines())
   if not rows:raise Unavailable()
  except Exception:raise Unavailable()
  if int(rows.get(key[5:],0)):raise ValidationError('This password appeared in a breach. Choose another.')
 return value
