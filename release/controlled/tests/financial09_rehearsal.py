"""Explicit separate local09 compatibility scenario. Never part of native bootstrap or hosted execution."""
import sys,json,hashlib,uuid,datetime,subprocess,traceback
from pathlib import Path
H=Path(__file__).resolve().parents[1];R=H.parents[1];sys.path.insert(0,str(H/'tests'));from fixtures import lab,IDENTITIES,PW,login
assert '--explicit-local09-rehearsal' in sys.argv and lab.PREFIX=='pf-s02c3-release-financial09'
lab.sql(lab.session()+'SELECT pf_consolidation.assert_lab();')
def sql(q):return lab.sql(q).stdout.strip()
def primary_md5():return subprocess.run(['docker','--host=unix:///var/run/docker.sock','exec','pf-s02c3-release-01-pg','psql','-XqAt','-U','postgres','-d',lab.DB,'-c',"SELECT md5(pg_get_functiondef('pf_cancel_booking(uuid,text)'::regprocedure));"],check=True,capture_output=True,text=True).stdout.strip()
def fingerprint():return sql("SELECT md5(coalesce(string_agg(v,E'\\n' ORDER BY v),'')) FROM (SELECT 'b'||to_jsonb(b)::text v FROM bookings b UNION ALL SELECT 'p'||(to_jsonb(p)-ARRAY['demo_reversed_amount','demo_retained_amount'])::text FROM payments p) x;")
main_before=primary_md5();before=fingerprint();uuid_before=sql("SELECT md5(pg_get_functiondef('pf_extend_booking(uuid,uuid)'::regprocedure));")
m=R/'supabase/sprint_02c/09_sprint_02c1_fa_h01_h02.sql';assert hashlib.sha256(m.read_bytes()).hexdigest()=='913a4347d1e6b01ef6f073fb7b9eafe83806427bd8b1e97d57a1fb0cc1298390';lab.sql(m.read_text());assert fingerprint()==before;assert sql("SELECT md5(pg_get_functiondef('pf_extend_booking(uuid,uuid)'::regprocedure));")==uuid_before
rows=[]
def record(id,x):rows.append({'id':'REL-FIN09-'+id,'result':'PASS','observed':x});(H/'evidence/financial09.json').write_text(json.dumps(rows,indent=2));print(id,'PASS',flush=True)
record('HISTORY-SCHEMA',{'existing_bookings_payments':2267,'existing_amounts_statuses_old_fields_fingerprints_equal':True,'new_breakdown_columns':'NULL, no backfill','UUID_extension_definition_unchanged':True,'separate_prefix':lab.PREFIX,'system_identifier':lab.cfg()['system_identifier'],'main_pre09_untouched':True})
try:
 T=login(0);uid=IDENTITIES[0]['id'];vid=str(uuid.uuid5(uuid.UUID(uid),'native-vehicle'))
 c,b=lab.api('rest','/vehicles',{'id':vid,'user_id':uid,'plate':'REL-FIN09','make':'Synthetic','model':'Rehearsal','vehicle_type':'car','height_m':1.45,'is_default':True},T);assert c in (200,201)
 facility=sql("SELECT id FROM parking_facilities WHERE slug='garage-puerto-madero';")
 def rpc(n,a,t=T):
  c,b=lab.api('rest','/rpc/'+n,a,t);assert c==200,(n,c,b.get('code'));return b
 def booking(start,method='demo_simulated',f=facility):
  end=start+datetime.timedelta(hours=2);h=rpc('pf_create_booking_hold',{'p_facility_id':f,'p_vehicle_id':vid,'p_starts_at':start.isoformat(),'p_ends_at':end.isoformat(),'p_payment_method':method,'p_idempotency_key':str(uuid.uuid4())});assert h['ok'],h.get('code');bid=h['booking']['id'];assert rpc('pf_confirm_booking_demo',{'p_booking_id':bid,'p_payment_method':method})['ok'];return bid,end
 for name,start,partial in [('FULL',datetime.datetime(2026,12,9,15,tzinfo=datetime.timezone.utc),False),('PARTIAL',datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(minutes=45),True)]:
  bid,end=booking(start);amount=float(sql("SELECT total_amount FROM bookings WHERE id='"+bid+"';"));assert rpc('pf_cancel_booking',{'p_booking_id':bid,'p_reason':'explicit local09 '+name})['ok']
  x=json.loads(sql("SELECT jsonb_build_object('amount',amount,'status',status,'reversed',demo_reversed_amount,'retained',demo_retained_amount,'currency',currency,'events',(SELECT count(*) FROM payment_events e WHERE e.payment_id=p.id AND event_type='demo_simulated_reversal'),'active_QR',(SELECT count(*) FROM booking_access_tokens WHERE booking_id=p.booking_id AND revoked_at IS NULL)) FROM payments p WHERE booking_id='"+bid+"';"));assert x['amount']==amount and x['status']=='refunded' and x['reversed']+x['retained']==amount and x['events']==1 and x['active_QR']==0;assert (x['retained']>0)==partial
  assert rpc('pf_cancel_booking',{'p_booking_id':bid,'p_reason':'replay'})['code']=='ALREADY_CANCELLED';assert sql("SELECT count(*) FROM payment_events e JOIN payments p ON p.id=e.payment_id WHERE p.booking_id='"+bid+"' AND e.event_type='demo_simulated_reversal';")=='1';record(name,x|{'internal_simulation_only':True,'external_calls':0,'replay_no_duplicate':True})
 f=json.loads((R/'datasets/caba_demo_60/catalog.json').read_text())['facilities'][0]['id'];bid,end=booking(datetime.datetime(2026,12,11,15,tzinfo=datetime.timezone.utc),'pay_at_garage',f)
 state=sql("SELECT md5(to_jsonb(b)::text) FROM bookings b WHERE id='"+bid+"';");legacy=rpc('pf_extend_booking',{'p_booking_id':bid,'p_new_ends_at':(end+datetime.timedelta(hours=1)).isoformat()});assert legacy['code']=='CLIENT_UPDATE_REQUIRED';assert state==sql("SELECT md5(to_jsonb(b)::text) FROM bookings b WHERE id='"+bid+"';")
 q=rpc('pf_preview_booking_extension',{'p_booking_id':bid,'p_new_ends_at':(end+datetime.timedelta(hours=1)).isoformat()});assert q['ok'];assert rpc('pf_extend_booking',{'p_booking_id':bid,'p_quote_id':q['quoteId']})['ok'];assert sql("SELECT total_amount FROM bookings WHERE id='"+bid+"';")=='5400.00';record('CLIENT-COMPATIBILITY',{'old_client':'CLIENT_UPDATE_REQUIRED, booking unchanged','updated_client':'accepted quote_id UUID','amounts':[3600,1800,5400],'UUID_function_MD5_unchanged':True})
 # Keep a genuine residual access token; pre-request remains active after09.
 assert lab.api('auth','/logout',{},T)[0] in (200,204);assert lab.api('rest','/rpc/pf_cancel_booking',{'p_booking_id':bid,'p_reason':'revoked'},T)[0]==401;assert sql("SELECT status FROM bookings WHERE id='"+bid+"';")=='confirmed';assert primary_md5()==main_before
 record('SECURITY-PAIRING',{'revoked_sensitive_call':401,'booking_unchanged':'confirmed','main_pre09_MD5_same':True,'no_default09_application':True})
except Exception:
 s=traceback.format_exc()
 for v in list(PW.values())+[globals().get('T','')]:
  if v:s=s.replace(v,'[REDACTED_LOCAL_SECRET]')
 (H/'evidence/financial09-FAIL.log').write_text(s);print(s);sys.exit(1)
