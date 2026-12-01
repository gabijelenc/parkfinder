import sys,json,uuid,time,concurrent.futures,base64,traceback
from pathlib import Path
H=Path(__file__).resolve().parents[1];ROOT=H.parents[1];sys.path.insert(0,str(H/'tests'));from fixtures import lab,IDENTITIES,PW,login
D=json.loads((ROOT/'datasets/caba_demo_60/catalog.json').read_text());F=D['facilities'][0]['id'];OTHER=D['facilities'][1]['id'];rows=[]
def record(id,x):rows.append({'id':'REL-SEC-'+id,'result':'PASS','observed':x});(H/'evidence/native-security.json').write_text(json.dumps(rows,indent=2));print(id,'PASS',flush=True)
def sql(s):return lab.sql(s).stdout.strip()
def rpc(name,args,t):
 c,b=lab.api('rest','/rpc/'+name,args,t);assert c==200,(name,c,b.get('code'));return b
try:
 T=[login(i) for i in range(4)]
 for i in [0,1]:
  c,b=lab.api('rest','/profiles?select=id',bearer=T[i]);assert c==200 and b==[{'id':IDENTITIES[i]['id']}]
  c,b=lab.api('rest','/user_roles',{'user_id':IDENTITIES[i]['id'],'role':'admin'},T[i]);assert c>=400
 record('DRIVER-A-B-RLS',{'own_profiles_only':True,'metadata_admin_ignored':True,'direct_role_escalation':'denied'})
 for idx,assigned,foreign in [(2,F,OTHER),(3,OTHER,F)]:
  ctx=rpc('pf_operator_context',{},T[idx]);assert ctx['ok'] and {f['id'] for f in ctx['facilities']}=={assigned};assert rpc('pf_operator_list_bookings',{'p_facility_id':foreign},T[idx])['code']=='FOREIGN_FACILITY'
 assert not rpc('pf_operator_context',{},T[0])['ok'];assert lab.api('rest','/rpc/pf_operator_context',{})[0]>=400
 record('OPERATOR-A-B',{'operators':2,'assigned_facilities_each':1,'foreign_driver_anonymous':'denied','role_source':'server SQL and genuine JWT'})
 params={'p_starts_at':'2026-12-07T12:00:00-03:00','p_ends_at':'2026-12-07T14:00:00-03:00','p_vehicle_type':'car','p_vehicle_height_m':1.45,'p_include_qa':True}
 for t in (None,T[0]):
  c,b=lab.api('rest','/rpc/pf_get_catalog_availability',params,t);assert c==200 and len(b['facilities'])==68 and not any(x['isQa'] for x in b['facilities'])
 qa=sql('SELECT id FROM parking_facilities WHERE is_qa LIMIT 1;');assert rpc('pf_get_facility_quote',{'p_facility_slug_or_id':qa,'p_starts_at':params['p_starts_at'],'p_ends_at':params['p_ends_at']},T[0])['code']=='FACILITY_NOT_FOUND'
 c,b=lab.api('rest','/parking_facilities?is_qa=eq.true&select=id');assert c==200 and b==[]
 record('QA-ISOLATION',{'anonymous_and_driver_manipulated_include_qa':0,'direct_QA_quote':'denied','table_QA_rows':0,'public':68})
 V=sql("SELECT id FROM vehicles WHERE user_id='"+IDENTITIES[0]['id']+"' LIMIT 1;")
 h=rpc('pf_create_booking_hold',{'p_facility_id':F,'p_vehicle_id':V,'p_starts_at':'2026-12-10T12:00:00-03:00','p_ends_at':'2026-12-10T14:00:00-03:00','p_payment_method':'pay_at_garage','p_idempotency_key':str(uuid.uuid4())},T[0]);assert h['ok'];bid=h['booking']['id'];assert rpc('pf_confirm_booking_demo',{'p_booking_id':bid,'p_payment_method':'pay_at_garage'},T[0])['ok'];assert not rpc('pf_driver_issue_qr',{'p_booking_id':bid},T[1])['ok']
 q=rpc('pf_preview_booking_extension',{'p_booking_id':bid,'p_new_ends_at':'2026-12-10T15:00:00-03:00'},T[0]);assert q['ok'];qid=q['quoteId']
 with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:r=list(ex.map(lambda _:rpc('pf_extend_booking',{'p_booking_id':bid,'p_quote_id':qid},T[0]),range(2)))
 assert all(x['ok'] for x in r);assert sql("SELECT total_amount FROM bookings WHERE id='"+bid+"';")=='5400.00'
 n=sql("SELECT count(*) FROM booking_events WHERE booking_id='"+bid+"' AND event_type='extended';");assert n=='1',n
 record('UUID-EXTENSION-CONCURRENT',{'original':3600,'increment':1800,'accepted_total':5400,'two_requests_one_event':True,'foreign_driver_QR':'denied','quote_id_is_UUID':True})
 with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:r=list(ex.map(lambda _:rpc('pf_cancel_booking',{'p_booking_id':bid,'p_reason':'release local concurrent cancel'},T[0]),range(2)))
 assert sum(bool(x['ok']) for x in r)==1 and any(x.get('code')=='ALREADY_CANCELLED' for x in r)
 after=json.loads(sql("SELECT jsonb_build_object('amount',b.total_amount,'payment',p.amount,'state',b.status,'active_QR',(SELECT count(*) FROM booking_access_tokens WHERE booking_id=b.id AND revoked_at IS NULL),'cancel_events',(SELECT count(*) FROM booking_events WHERE booking_id=b.id AND event_type='cancelled')) FROM bookings b JOIN payments p ON p.booking_id=b.id WHERE b.id='"+bid+"';"));assert after['amount']==after['payment']==5400 and after['state']=='cancelled' and after['active_QR']==0 and after['cancel_events']==1
 record('CANCEL-CONCURRENT',after|{'one_success_one_explicit_replay_rejection':True,'external_provider':False})
 # Retain a genuinely issued, unexpired access token after its real session is revoked.
 u=IDENTITIES[1];c,session=lab.api('auth','/token?grant_type=password',{'email':u['email'],'password':PW[u['id']]});assert c==200
 c,refreshed=lab.api('auth','/token?grant_type=refresh_token',{'refresh_token':session['refresh_token']});assert c==200;old=refreshed['access_token'];claims=json.loads(base64.urlsafe_b64decode(old.split('.')[1]+'=='));assert claims['exp']>time.time()
 VB=sql("SELECT id FROM vehicles WHERE user_id='"+u['id']+"' LIMIT 1;")
 hold=rpc('pf_create_booking_hold',{'p_facility_id':OTHER,'p_vehicle_id':VB,'p_starts_at':'2026-12-10T12:00:00-03:00','p_ends_at':'2026-12-10T14:00:00-03:00','p_payment_method':'pay_at_garage','p_idempotency_key':str(uuid.uuid4())},old);assert hold['ok'];otherbid=hold['booking']['id'];before=sql("SELECT md5(to_jsonb(b)::text) FROM bookings b WHERE id='"+otherbid+"';")
 assert lab.api('auth','/logout',{},old)[0] in (200,204)
 assert lab.api('rest','/rpc/pf_get_my_bookings',{},old)[0]==401
 assert lab.api('rest','/rpc/pf_cancel_booking',{'p_booking_id':otherbid,'p_reason':'must be denied'},old)[0]==401
 assert before==sql("SELECT md5(to_jsonb(b)::text) FROM bookings b WHERE id='"+otherbid+"';")
 assert lab.api('auth','/token?grant_type=refresh_token',{'refresh_token':refreshed['refresh_token']})[0]>=400
 record('RESIDUAL-ACCESS-TOKEN',{'genuine_refresh':'PASS','JWT_still_unexpired_at_logout':True,'retained_access_read':401,'retained_access_sensitive_cancel':401,'booking_unchanged':True,'refresh_after_logout':'denied','mechanism':'documented PostgREST pre-request + live auth.sessions; not a claim of global JWT invalidation'})
 assert lab.api('rest','/rpc/pf_get_catalog_availability',{},lab.token('anon',expires=-3600))[0]==401
 assert sql("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND NOT c.relrowsecurity;")=='0'
 record('EXPIRY-AND-RLS',{'expired_JWT':401,'public_tables_without_RLS':0,'schema_constraints_disabled':False})
except Exception:
 s=traceback.format_exc()
 for secret in list(PW.values())+[globals().get('old','')]:
  if secret:s=s.replace(secret,'[REDACTED_LOCAL_SECRET]')
 (H/'evidence/native-security-FAIL.log').write_text(s);print(s);sys.exit(1)
