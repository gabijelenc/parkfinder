import sys,uuid,json
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import lab
from auth.provision import IDENTITIES,login
A=IDENTITIES[1]['id'];B=IDENTITIES[2]['id']
def rpc(name,params,token):
 code,body=lab.api('rest','/rpc/'+name,params,token)
 assert code<300,(name,code,body)
 return body

def vehicle(uid,token,plate):
 # Stable explicit fixture identities; creation through authenticated REST/RLS.
 vid=str(uuid.uuid5(uuid.UUID(uid),plate))
 status,rows=lab.api('rest','/vehicles?id=eq.'+vid+'&select=id',bearer=token)
 assert status==200
 if not rows:
  status,body=lab.api('rest','/vehicles',{'id':vid,'user_id':uid,'plate':plate,'make':'Synthetic','model':'2C2 QA','vehicle_type':'car','height_m':1.45,'is_default':False},token)
  assert status in (200,201),(status,body)
 return vid

def base_history():
 token=login(A);vid=vehicle(A,token,'S02C2-BASE-01')
 f=lab.sql("SELECT id FROM parking_facilities WHERE slug='garage-puerto-madero';").stdout.strip()
 for n in range(5):
  key=str(uuid.uuid5(uuid.UUID(A),'baseline-booking-'+str(n)))
  # Fixed reference, no date shifting, all five are cancelled before catalog import.
  h=rpc('pf_create_booking_hold',dict(p_facility_id=f,p_vehicle_id=vid,p_starts_at=f'2026-12-06T{10+n:02}:00:00-03:00',p_ends_at=f'2026-12-06T{11+n:02}:00:00-03:00',p_payment_method='pay_at_garage',p_idempotency_key=key),token)
  assert h.get('ok'),h
  bid=h['booking']['id'];c=rpc('pf_confirm_booking_demo',{'p_booking_id':bid,'p_payment_method':'pay_at_garage'},token);assert c.get('ok'),c
  c=rpc('pf_cancel_booking',{'p_booking_id':bid,'p_reason':'synthetic-baseline-fixture'},token);assert c.get('ok'),c
 print('Representative baseline: five cancelled synthetic bookings/payments created through real local Auth and SQL RPC; not remote backup records')
if __name__=='__main__':base_history()
