import sys,json,uuid
from pathlib import Path
H=Path(__file__).resolve().parents[1];R=H.parents[1];sys.path.insert(0,str(R/'consolidation/sprint_02c2'));sys.path.insert(0,str(H/'auth'));import lab
from online_accounts import IDENTITIES
u=IDENTITIES[0];pw=json.loads((lab.STATE/(lab.PREFIX+'-identities.json')).read_text())[u['id']];c,b=lab.api('auth','/token?grant_type=password',{'email':u['email'],'password':pw});assert c==200;t=b['access_token']
def rpc(n,a):
 c,b=lab.api('rest','/rpc/'+n,a,t);assert c==200,(c,b.get('code'));return b
f=json.loads((R/'datasets/caba_demo_60/catalog.json').read_text())['facilities'][0]['id'];v=lab.sql("SELECT id FROM vehicles WHERE user_id='"+u['id']+"' LIMIT 1;").stdout.strip()
h=rpc('pf_create_booking_hold',{'p_facility_id':f,'p_vehicle_id':v,'p_starts_at':'2026-12-09T12:00:00-03:00','p_ends_at':'2026-12-09T14:00:00-03:00','p_payment_method':'demo_simulated','p_idempotency_key':str(uuid.uuid4())});assert h['ok'];bid=h['booking']['id'];assert rpc('pf_confirm_booking_demo',{'p_booking_id':bid,'p_payment_method':'demo_simulated'})['ok']
before=json.loads(lab.sql("SELECT jsonb_build_object('booking_amount',b.total_amount,'payment_amount',p.amount,'payment_status',p.status) FROM bookings b JOIN payments p ON p.booking_id=b.id WHERE b.id='"+bid+"';").stdout);assert before['payment_status']=='approved'
assert rpc('pf_cancel_booking',{'p_booking_id':bid,'p_reason':'pre09 synthetic financial contract'})['ok'];replay=rpc('pf_cancel_booking',{'p_booking_id':bid,'p_reason':'pre09 synthetic financial contract'});assert replay['code']=='ALREADY_CANCELLED'
after=json.loads(lab.sql("SELECT jsonb_build_object('booking_amount',b.total_amount,'payment_amount',p.amount,'payment_status',p.status,'booking_status',b.status,'active_QR',(SELECT count(*) FROM booking_access_tokens WHERE booking_id=b.id AND revoked_at IS NULL)) FROM bookings b JOIN payments p ON p.booking_id=b.id WHERE b.id='"+bid+"';").stdout);assert after==before|{'booking_status':'cancelled','active_QR':0}
(H/'evidence/pre09-paid-contract.json').write_text(json.dumps({'id':'S3-PRE09-PAID-CANCEL','result':'PASS','observed':{'before':before,'after':after,'replay_code':replay['code'],'external_provider_called':False,'scope':'Exact pre09 retains approved simulated payment; NO refund claim. Approved09 academic reversal is a separate compatibility scenario.'}},indent=2));print('Pre09 paid cancellation PASS: amount preserved, payment stays approved, no refund claimed; QR revoked; replay explicit')
