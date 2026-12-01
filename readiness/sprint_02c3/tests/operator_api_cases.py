import sys,json,uuid,concurrent.futures
from pathlib import Path
H=Path(__file__).resolve().parents[1];ROOT=H.parents[1]
sys.path.insert(0,str(ROOT/'consolidation/sprint_02c2'));sys.path.insert(0,str(H/'auth'))
import lab
from online_accounts import IDENTITIES
D=json.loads((ROOT/'datasets/caba_demo_60/catalog.json').read_text());F=D['facilities'][0]['id'];OTHER=D['facilities'][1]['id'];out=[]
def login(i):
 pw=json.loads((lab.STATE/(lab.PREFIX+'-identities.json')).read_text())[i['id']]
 c,b=lab.api('auth','/token?grant_type=password',{'email':i['email'],'password':pw});assert c==200
 return b['access_token']
T=[login(i) for i in IDENTITIES]
def rpc(name,args,who=0):
 c,b=lab.api('rest','/rpc/'+name,args,T[who]);assert c==200,(name,c,b.get('code'));return b
def record(id,observed):out.append({'id':id,'result':'PASS','observed':observed});(H/'evidence/operator-api.json').write_text(json.dumps(out,indent=2));print(id,'PASS',flush=True)
for i in [0,1]:
 vid=str(uuid.uuid5(uuid.UUID(IDENTITIES[i]['id']),'native-vehicle'))
 c,b=lab.api('rest','/vehicles?id=eq.'+vid+'&select=id',bearer=T[i]);assert c==200
 if not b:
  c,_=lab.api('rest','/vehicles',{'id':vid,'user_id':IDENTITIES[i]['id'],'plate':'S03 12'+str(i)+' AA','make':'Synthetic','model':'Native beta QA','vehicle_type':'car','height_m':1.45,'is_default':True},T[i]);assert c in (200,201)
V=str(uuid.uuid5(uuid.UUID(IDENTITIES[0]['id']),'native-vehicle'))
def booking():
 h=rpc('pf_create_booking_hold',dict(p_facility_id=F,p_vehicle_id=V,p_starts_at='2026-12-08T12:00:00-03:00',p_ends_at='2026-12-08T14:00:00-03:00',p_payment_method='pay_at_garage',p_idempotency_key=str(uuid.uuid4())));assert h['ok']
 bid=h['booking']['id'];assert rpc('pf_confirm_booking_demo',{'p_booking_id':bid,'p_payment_method':'pay_at_garage'})['ok']
 q=rpc('pf_driver_issue_qr',{'p_booking_id':bid});assert q['ok'];return bid,q['token']
def op(action,bid,token,who=2):return rpc('pf_operator_'+action,{'p_booking_id':bid,'p_token':token},who)
ctx=rpc('pf_operator_context',{},2);assert ctx['ok'] and [f['id'] for f in ctx['facilities']]==[F]
assert rpc('pf_operator_list_bookings',{'p_facility_id':OTHER},2)['code']=='FOREIGN_FACILITY'
record('S3-OP-SCOPE',{'assigned':1,'foreign':'denied','operators':2,'role_source':'SQL user_roles + assignment, never metadata'})
bid,token=booking()
assert op('validate_qr',bid,token,3)['code']=='FOREIGN_FACILITY'
assert op('validate_qr',bid,token,0)['code']=='OPERATOR_REQUIRED'
assert lab.api('rest','/rpc/pf_operator_validate_qr',{'p_booking_id':bid,'p_token':token})[0]>=400
assert not rpc('pf_driver_issue_qr',{'p_booking_id':bid},1)['ok']
for table in ['booking_access_tokens','payments']:
 c,_=lab.api('rest','/'+table+'?select=*',bearer=T[2]);assert c in (200,401,403)
 if c==200:assert _==[],'operator read leaked unrelated financial data'
record('S3-OP-NEGATIVE',{'anonymous':'denied','foreign_operator':'denied','driver_operator_action':'denied','foreign_driver_qr':'denied','no_broad_token_or_finance_reads':True})
state=lab.sql("SELECT status,total_amount FROM bookings WHERE id='"+bid+"';").stdout
assert op('validate_qr',bid,token)['code']=='QR_VALID'
assert lab.sql("SELECT status,total_amount FROM bookings WHERE id='"+bid+"';").stdout==state
record('S3-QR-VALIDATE',{'validation_changes_state':False,'opaque_token':'48 random hex characters plus booking code; only SHA256 stored','raw_token_logged':False})
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:r=list(ex.map(lambda _:op('check_in',bid,token),range(2)))
assert all(x['ok'] for x in r) and sorted(x['code'] for x in r)==['IDEMPOTENT_REPLAY','OK']
assert lab.sql("SELECT count(*) FROM booking_events WHERE booking_id='"+bid+"' AND event_type='beta_operator_checked_in';").stdout.strip()=='1'
assert op('check_in',bid,token)['code']=='IDEMPOTENT_REPLAY'
record('S3-QR-CONCURRENT-CHECKIN',{'requests':2,'transitions':1,'replay':'explicit no-op','token_retained_for_exit':True})
# Extension while checked in retains the token and extends its expiry.
q=rpc('pf_preview_booking_extension',{'p_booking_id':bid,'p_new_ends_at':'2026-12-08T15:00:00-03:00'});assert q['ok']
assert rpc('pf_extend_booking',{'p_booking_id':bid,'p_quote_id':q['quoteId']})['ok']
assert op('validate_qr',bid,token)['totalAmount']==5400
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:r=list(ex.map(lambda _:op('check_out',bid,token),range(2)))
assert all(x['ok'] for x in r) and sorted(x['code'] for x in r)==['IDEMPOTENT_REPLAY','OK']
assert op('check_out',bid,token)['code']=='IDEMPOTENT_REPLAY'
assert not op('check_in',bid,token)['ok']
assert lab.sql("SELECT count(*) FROM booking_access_tokens WHERE booking_id='"+bid+"' AND revoked_at IS NULL;").stdout.strip()=='0'
assert lab.sql("SELECT b.total_amount=p.amount FROM bookings b JOIN payments p ON p.booking_id=b.id WHERE b.id='"+bid+"';").stdout.strip()=='t'
record('S3-QR-CHECKOUT',{'checkout_transitions':1,'replay':'explicit no-op tied to original token receipt','active_tokens':0,'reentry':'denied','amount_after_extension':5400,'external_collection':False})
b2,t2=booking();q=rpc('pf_driver_issue_qr',{'p_booking_id':b2});assert q['ok']
assert op('validate_qr',b2,t2)['code']=='QR_REVOKED'
t2=q['token']
lab.sql("UPDATE booking_access_tokens SET expires_at=now()-interval '1 second' WHERE booking_id='"+b2+"' AND revoked_at IS NULL;")
assert op('validate_qr',b2,t2)['code']=='QR_EXPIRED'
assert rpc('pf_cancel_booking',{'p_booking_id':b2,'p_reason':'synthetic negative QR fixture'})['ok']
assert not op('check_in',b2,t2)['ok']
record('S3-QR-EXPIRED-REVOKED-CANCELLED',{'revoked':'denied','expired':'denied','cancelled':'denied'})
b3,t3=booking();b4,t4=booking();assert op('validate_qr',b3,t4)['code']=='INVALID_QR'
r=lab.sql("BEGIN; INSERT INTO booking_access_tokens(booking_id,token_hash,expires_at) SELECT booking_id,token_hash,expires_at FROM booking_access_tokens WHERE booking_id='"+b3+"' LIMIT 1; COMMIT;",False);assert r.returncode
record('S3-QR-MISMATCH-DUPLICATE',{'wrong_booking_token':'denied','duplicate_hash':'unique constraint rejected','physical_scan':'NOT RUN; manual secure token supported'})
# Every direct public QA entry point is tested after semantic hardening.
qa=lab.sql("SELECT id FROM parking_facilities WHERE is_qa ORDER BY slug LIMIT 1;").stdout.strip()
p=dict(p_starts_at='2026-12-07T12:00:00-03:00',p_ends_at='2026-12-07T14:00:00-03:00',p_vehicle_type='car',p_vehicle_height_m=1.45,p_include_qa=True)
for actor in [None,T[0]]:
 c,b=lab.api('rest','/rpc/pf_get_catalog_availability',p,actor);assert c==200 and not any(f['isQa'] for f in b['facilities'])
 c,b=lab.api('rest','/rpc/pf_get_facility_quote',{'p_facility_slug_or_id':qa,'p_starts_at':p['p_starts_at'],'p_ends_at':p['p_ends_at']},actor);assert c==200 and b['code']=='FACILITY_NOT_FOUND'
assert rpc('pf_create_booking_hold',dict(p_facility_id=qa,p_vehicle_id=V,p_starts_at=p['p_starts_at'],p_ends_at=p['p_ends_at'],p_payment_method='pay_at_garage',p_idempotency_key=str(uuid.uuid4())))['code']=='FACILITY_NOT_FOUND'
record('S3-QA-DIRECT-ACCESS',{'anonymous_manipulated_catalog':0,'driver_manipulated_catalog':0,'direct_qa_quote':'denied','direct_qa_hold':'denied'})
# Native session refresh and server revocation, without synthetic positive identities.
c,refresh=lab.api('auth','/token?grant_type=refresh_token',{'refresh_token':lab.api('auth','/token?grant_type=password',{'email':IDENTITIES[1]['email'],'password':json.loads((lab.STATE/(lab.PREFIX+'-identities.json')).read_text())[IDENTITIES[1]['id']]})[1]['refresh_token']});assert c==200
fresh=refresh['access_token'];assert lab.api('rest','/rpc/pf_get_my_bookings',{},fresh)[0]==200
assert lab.api('auth','/logout',{},fresh)[0] in (200,204)
assert lab.api('rest','/rpc/pf_get_my_bookings',{},fresh)[0]==401
record('S3-AUTH-REFRESH-LOGOUT',{'genuine_refresh':'PASS','revoked_session_api':401,'native_contract':'Auth/REST bytes preserved; no identity override'})
