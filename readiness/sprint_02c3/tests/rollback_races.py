"""Two-session inverse races, each on an independently fresh labelled lab/volume."""
import os,sys,json,uuid,time,subprocess,concurrent.futures,hashlib
from pathlib import Path
H=Path(__file__).resolve().parents[1];ROOT=H.parents[1];L=ROOT/'consolidation/sprint_02c2'
sys.path.insert(0,str(L));import lab
from auth.provision import provision,login,IDENTITIES
sys.path.insert(0,str(L/'tests'));from api_helpers import base_history
D=json.loads((ROOT/'datasets/caba_demo_60/catalog.json').read_text())
CASES=['quote_writer','quote_inverse','booking_writer','booking_inverse','finance','qr','audit','favorite','timeout_retry']
def rpc(name,args,token):
 c,b=lab.api('rest','/rpc/'+name,args,token);
 if c>=400:
  assert b.get('code') in ('55P03','57014'),(c,b.get('code'))
  return {'ok':False,'code':b['code'],'http_status':c,'controlled_failure':True}
 return b

def case(name):
 E=H/'evidence/rollback-races'/name;E.mkdir(parents=True,exist_ok=True)
 lab.start();provision();base_history();lab.script('catalog_seed_local.sql')
 occupancy=name not in ('booking_writer','booking_inverse','favorite')
 if occupancy:lab.script('occupancy_seed_local.sql')
 lab.sql(lab.session()+(H/'sql/operator_contract_local.sql').read_text())
 lab.sql(lab.session()+(H/'sql/native_session_hook_local.sql').read_text())
 owner=IDENTITIES[0]['id'] if occupancy else IDENTITIES[1]['id'];token=login(owner)
 s=next(s for f in D['facilities'] for s in f['spaces'] if s['occupied']);bid=s['booking_id']
 inverse='rollback_occupancy_local.sql' if occupancy else 'rollback_local.sql'
 def state():return lab.sql("SELECT jsonb_build_object('facilities',(SELECT count(*) FROM parking_facilities),'bookings',(SELECT count(*) FROM bookings),'payments',(SELECT count(*) FROM payments),'quotes',(SELECT count(*) FROM booking_extension_quotes),'tokens',(SELECT count(*) FROM booking_access_tokens),'audit',(SELECT count(*) FROM audit_logs),'events',(SELECT count(*) FROM booking_events),'favorites',(SELECT count(*) FROM favorite_garages));").stdout.strip()
 def inv(label='inverse'):
  r=lab.script(inverse,False);(E/(label+'.log')).write_text(r.stdout+'\n'+r.stderr);return r
 def preview():return rpc('pf_preview_booking_extension',{'p_booking_id':bid,'p_new_ends_at':'2026-12-07T15:00:00-03:00'},token)
 def hold():
  v=lab.sql("SELECT id FROM vehicles WHERE user_id='"+owner+"' LIMIT 1;").stdout.strip()
  return rpc('pf_create_booking_hold',{'p_facility_id':D['facilities'][0]['id'],'p_vehicle_id':v,'p_starts_at':D['anchor'],'p_ends_at':D['end'],'p_payment_method':'pay_at_garage','p_idempotency_key':str(uuid.uuid4())},token)
 def prepare_paused_inverse():
  text=(lab.HERE/'sql'/inverse).read_text().replace('\\ir catalog_staging_local.sql',(lab.HERE/'sql/catalog_staging_local.sql').read_text())
  marker='LOCK TABLE pf_consolidation.inserted_records IN SHARE ROW EXCLUSIVE MODE;'
  assert marker in text;text=text.replace(marker,marker+"\nSELECT pg_sleep(1.5);")
  body="SET application_name='s03_inverse_barrier';\n"+lab.session()+text
  pool=concurrent.futures.ThreadPoolExecutor(max_workers=1);future=pool.submit(lab.sql,body,False)
  deadline=time.monotonic()+10
  while time.monotonic()<deadline:
   if lab.sql("SELECT count(*) FROM pg_stat_activity WHERE application_name='s03_inverse_barrier' AND wait_event='PgSleep';").stdout.strip()=='1':return pool,future
   time.sleep(.03)
  raise RuntimeError('BARRIER_NOT_REACHED')
 before=state();observed={}
 if name in ('quote_writer','finance'):
  q=preview();assert q['ok']
  if name=='finance':assert rpc('pf_extend_booking',{'p_booking_id':bid,'p_quote_id':q['quoteId']},token)['ok']
  committed=state();r=inv();assert r.returncode!=0 and state()==committed
  if name=='quote_writer':
   second=inv('retry_after_committed_dependency');assert second.returncode!=0 and state()==committed
  observed={'writer_committed_first':True,'inverse':'refused without mutation','retry_preserves_dependency':True,'financial_activity':name=='finance'}
 elif name in ('quote_inverse','booking_inverse'):
  pool,future=prepare_paused_inverse();result=preview() if name=='quote_inverse' else hold();r=future.result(timeout=30);pool.shutdown()
  (E/'inverse.log').write_text(r.stdout+'\n'+r.stderr)
  assert r.returncode==0 and not result['ok']
  assert lab.sql('SELECT count(*) FROM bookings;').stdout.strip()=='5'
  observed={'inverse_lock_acquired_first':True,'concurrent_rpc_code':result['code'],'writer_silent_loss':False,'original_bookings':5,'new_quote_rows':lab.sql('SELECT count(*) FROM booking_extension_quotes;').stdout.strip()}
 elif name=='booking_writer':
  h=hold();assert h['ok'];committed=state();r=inv();assert r.returncode and committed==state()
  observed={'legitimate_new_hold':'preserved','inverse':'refused','no_partial_delete':True}
 elif name=='qr':
  q=rpc('pf_driver_issue_qr',{'p_booking_id':bid},token);assert q['ok']
  committed=state();r=inv();assert r.returncode and state()==committed
  observed={'new_qr_and_audit':'preserved','inverse':'refused','token_exported':False}
 elif name=='audit':
  lab.sql("INSERT INTO audit_logs(action,entity_type,entity_id,details) VALUES('qa.post_import','booking','"+bid+"','{\"synthetic\":true}');")
  committed=state();r=inv();assert r.returncode and 'ROLLBACK_POSTERIOR_AUDIT' in r.stderr and state()==committed
  observed={'semantic_non_FK_audit':'preserved','inverse':'refused before deletion'}
 elif name=='favorite':
  c,_=lab.api('rest','/favorite_garages',{'user_id':owner,'facility_id':D['facilities'][0]['id']},token);assert c in (200,201)
  committed=state();r=inv();assert r.returncode and state()==committed
  observed={'favorite':'preserved','inverse':'refused','no_partial_delete':True}
 elif name=='timeout_retry':
  pool=concurrent.futures.ThreadPoolExecutor(max_workers=1)
  future=pool.submit(lab.sql,"SET application_name='s03_foreign_lock'; BEGIN; LOCK TABLE booking_extension_quotes IN ROW EXCLUSIVE MODE; SELECT pg_sleep(3); ROLLBACK;",False)
  deadline=time.monotonic()+10
  while time.monotonic()<deadline:
   if lab.sql("SELECT count(*) FROM pg_stat_activity WHERE application_name='s03_foreign_lock' AND wait_event='PgSleep';").stdout.strip()=='1':break
   time.sleep(.03)
  r=inv('controlled_timeout');assert r.returncode and 'lock timeout' in r.stderr and state()==before
  future.result(timeout=10);pool.shutdown();r2=inv('explicit_retry_after_lock_release');assert r2.returncode==0
  assert lab.sql('SELECT count(*) FROM bookings;').stdout.strip()=='5'
  observed={'lock_timeout':'explicit failure and full rollback','first_attempt_unchanged':True,'manual_retry_after_nonmutating_lock_release':'succeeded','original_bookings':5}
 # Direct/indirect FK and delete-trigger inventory captured from the actual lab.
 inventory=lab.sql("SELECT jsonb_build_object('constraint',conname,'child',conrelid::regclass::text,'parent',confrelid::regclass::text,'delete_action',confdeltype) FROM pg_constraint WHERE contype='f' AND connamespace='public'::regnamespace ORDER BY conrelid::regclass::text,conname; SELECT jsonb_build_object('trigger',tgname,'table',tgrelid::regclass::text,'type',tgtype) FROM pg_trigger WHERE NOT tgisinternal AND (tgtype & 8)<>0;").stdout
 (E/'dependency-inventory.jsonl').write_text(inventory)
 report={'id':'S3-RACE-'+name,'result':'PASS','prefix':lab.PREFIX,'system_identifier':lab.cfg()['system_identifier'],'command':'python readiness/sprint_02c3/tests/rollback_races.py --case '+name,'before':json.loads(before),'after':json.loads(state()),'observed':observed,'isolation':'fresh own network/volume; local real Auth/REST; no external target'}
 (E/'result.json').write_text(json.dumps(report,indent=2));lab.docker('logs',lab.PG) # retained below with known local secrets removed
 for service in ['pg','auth','rest']:
  r=lab.docker('logs',lab.PREFIX+'-'+service,check=False);text=r.stdout+'\n'+r.stderr
  for k in ['password','jwt','seal']:text=text.replace(lab.cfg()[k],'[REDACTED_LOCAL_SECRET]')
  (E/(service+'.log')).write_text(text)
 lab.docker('inspect',lab.PG) # no environment emitted
 subprocess.run(['python',str(L/'lab.py'),'stop'],check=True,capture_output=True)
 print(name,'PASS',flush=True)
if __name__=='__main__':
 if '--case' in sys.argv:case(sys.argv[sys.argv.index('--case')+1])
 else:
  for n,name in enumerate(CASES,1):
   env=dict(os.environ,PF_LOCAL_PREFIX=os.environ.get('PF_RACE_PREFIX','pf-s02c3-race-final')+'-'+str(n))
   r=subprocess.run(['python','-u',__file__,'--case',name],env=env,text=True,capture_output=True)
   e=H/'evidence/rollback-races';e.mkdir(exist_ok=True);(e/(name+'-execution.log')).write_text(r.stdout+'\n'+r.stderr)
   if r.returncode:raise RuntimeError(name+' failed; original log retained')
   print(name,'PASS',flush=True)
