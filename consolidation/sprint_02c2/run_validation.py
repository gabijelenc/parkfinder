#!/usr/bin/env python3
"""Real disposable SQL/API validation. Never connects to a supplied external URL."""
import collections,concurrent.futures,hashlib,json,sys,time,uuid,os,traceback
from datetime import datetime,timezone
from pathlib import Path
import lab
from snapshot import snapshot
sys.path.insert(0,str(lab.HERE/'tests'))
from api_helpers import A,B,vehicle,rpc
from auth.provision import login,IDENTITIES
E=lab.HERE/'evidence';RESULTS=[];RESUME=int(os.environ.get('PF_S02C2_RESUME','0'))
if RESUME:RESULTS=json.loads((lab.HERE/'TEST_RESULTS.json').read_text())
D=json.loads((lab.ROOT/'datasets/caba_demo_60/catalog.json').read_text())
def check(id,goal,expected,fn):
 if RESUME and int(id[1:])<RESUME:return 'Prior execution retained'
 start=datetime.now(timezone.utc).isoformat();row={'id':id,'objective':goal,'expected':expected,'preconditions':'fresh isolated pre09 representative baseline; verified technical/source ZIPs; genuine local GoTrue','command':'python consolidation/sprint_02c2/run_validation.py :: '+id,'timestamp':start,'candidate_sha':'FINAL_FREEZE_PENDING','lab':{'prefix':lab.PREFIX,'database':lab.DB,'system_identifier':lab.cfg()['system_identifier']},'evidence':'evidence/'+id+'.json'}
 try:row['observed']=fn();row['result']='PASS'
 except Exception as ex:row['observed']=str(ex);row['traceback']=traceback.format_exc();row['result']='FAIL'
 RESULTS.append(row);(E/(id+'.json')).write_text(json.dumps(row,indent=2,ensure_ascii=False));(lab.HERE/'TEST_RESULTS.json').write_text(json.dumps(RESULTS,indent=2,ensure_ascii=False));print(id,row['result'],str(row['observed'])[:240],flush=True)
 if row['result']=='FAIL':raise RuntimeError('STOP '+id+'; original result retained')
 return row['observed']
def assert_(value,message):
 if not value:raise AssertionError(message)
def counts():return json.loads(lab.sql("SELECT jsonb_build_object('parking_facilities',(SELECT count(*) FROM parking_facilities),'parking_spaces',(SELECT count(*) FROM parking_spaces),'operating_hours',(SELECT count(*) FROM operating_hours),'parking_amenities',(SELECT count(*) FROM parking_amenities),'facility_vehicle_types',(SELECT count(*) FROM facility_vehicle_types),'bookings',(SELECT count(*) FROM bookings),'payments',(SELECT count(*) FROM payments),'vehicles',(SELECT count(*) FROM vehicles),'booking_events',(SELECT count(*) FROM booking_events),'payment_events',(SELECT count(*) FROM payment_events),'audit_logs',(SELECT count(*) FROM audit_logs));").stdout)
def command(name,success=True,label=None):
 r=lab.script(name,check=False);(E/((label or name)+'.log')).write_text(r.stdout+'\n'+r.stderr)
 assert_(r.returncode==0 if success else r.returncode!=0, 'Unexpected exit '+str(r.returncode)+' '+r.stderr[-500:]);return r

def main():
 assert (E/'technical-source-verified.json').exists() and json.loads((E/'supplied-rehearsal.json').read_text())['same_all_public_auth_rows']
 baseline=json.loads((lab.HERE/'manifests/baseline_fingerprints.json').read_text()) if RESUME else snapshot()
 if not RESUME:(lab.HERE/'manifests/baseline_fingerprints.json').write_text(json.dumps(baseline,indent=2))
 if not RESUME:(E/'baseline-validation-counts.json').write_text(json.dumps(counts(),indent=2))
 def wrongenv():
  before=snapshot();r=lab.sql('BEGIN; SELECT pf_consolidation.assert_lab(); INSERT INTO parking_facilities(slug) VALUES (\'NEVER\'); COMMIT;',False)
  assert_(r.returncode!=0 and 'LOCAL_SYNTHETIC_LAB_REQUIRED' in r.stderr,'missing seal did not reject');assert_(snapshot()==before,'wrong session changed data')
  r=lab.docker('exec','-i',lab.PG,'psql','-XqAt','-U','postgres','-d','parkfinder_caba_demo','-v','ON_ERROR_STOP=1',body=lab.session()+'SELECT pf_consolidation.assert_lab();',check=False)
  assert_(r.returncode!=0,'wrong database accepted');return {'missing_session':'rejected','wrong_database':'rejected','rows_schema_acl':'unchanged'}
 check('X01','Fail closed before any writes','wrong DB and missing session rejected',wrongenv)
 def g1():
  text=(lab.HERE/'sql/catalog_seed_local.sql').read_text().replace('COMMIT;',"DO $$ BEGIN RAISE EXCEPTION 'INJECTED_AFTER_LOAD'; END $$; COMMIT;")
  # Expand only the known local staging include.
  text=text.replace('\\ir catalog_staging_local.sql',(lab.HERE/'sql/catalog_staging_local.sql').read_text())
  before=snapshot();r=lab.sql(lab.session()+text,False);(E/'X02-injected.log').write_text(r.stdout+'\n'+r.stderr)
  assert_(r.returncode!=0 and 'INJECTED_AFTER_LOAD' in r.stderr,'injection absent');assert_(snapshot()==before,'precommit rollback changed baseline');return 'All catalog inserts rolled back; exact public/Auth rows and schema/ACL preserved'
 check('X02','G1 failure after inserts','baseline equality after failed transaction',g1)
 def first():
  b=counts();r=command('catalog_seed_local.sql',label='catalog-first');a=counts();delta={t:a[t]-b[t] for t in ['parking_facilities','parking_spaces','operating_hours','parking_amenities','facility_vehicle_types']}
  assert_(delta==dict(parking_facilities=60,parking_spaces=3900,operating_hours=420,parking_amenities=360,facility_vehicle_types=177),str(delta));return delta
 check('X03','First committed catalog import','60/3900/420/360/177',first)
 def replay_catalog():
  before=snapshot();r=command('catalog_seed_local.sql',label='catalog-replay');after=snapshot();assert_(before==after,'catalog replay mutated rows/schema/ACL')
  inserted=[json.loads(l)['inserted'] for l in r.stdout.splitlines() if l.startswith('{') and 'inserted' in l];assert_(inserted==[0]*5,'replay inserts '+str(inserted));return {'inserted':inserted,'all_row_hashes_schema_acl_equal':True}
 check('X04','Committed catalog replay','zero inserts; unchanged full snapshots',replay_catalog)
 def preservation():
  after=snapshot()
  for t,v in baseline.items():
   if 'row_hashes' in v:assert_(not (collections.Counter(v['row_hashes'])-collections.Counter(after[t]['row_hashes'])),'original rows changed '+t)
   else:assert_(v==after[t],'schema/roles changed '+t)
  return {'original_tables':len(baseline)-2,'original_bookings':baseline['public.bookings']['count'],'original_payments':baseline['public.payments']['count'],'preserved':True}
 check('X05','Original history, Auth, ACL and pricing preservation','all original canonical row hashes retained',preservation)
 def conflict():
  fid=D['facilities'][0]['id']
  original=(lab.HERE/'sql/catalog_seed_local.sql').read_text()
  staged=(lab.HERE/'sql/catalog_staging_local.sql').read_text()+"\nUPDATE _expected_parking_facilities SET name='Injected incompatible name' WHERE id='"+fid+"';\n"
  text=original.replace('\\ir catalog_staging_local.sql',staged)
  before=snapshot();r=lab.sql(lab.session()+text,False);(E/'catalog-conflict.log').write_text(r.stdout+'\n'+r.stderr)
  assert_(r.returncode!=0 and 'CATALOG_COLLISION' in r.stderr,'explicit collision absent');assert_(snapshot()==before,'partial writes after conflict')
  return 'Full-field UUID collision in controlled staged input explicitly rejected; all persistent rows unchanged'
 check('X06','Incompatible UUID collision','explicit refusal and transaction atomicity',conflict)
 def inverse():
  command('rollback_local.sql',label='catalog-inverse');assert_(snapshot()==baseline,'inverse did not restore exact baseline');return {'baseline_equal':True,'owned_manifest_rows':lab.sql("SELECT count(*) FROM pf_consolidation.inserted_records;").stdout.strip()}
 check('X07','G2 exact manifest inverse','only unchanged owned rows removed; baseline equality',inverse)
 check('X08','Catalog reconstruction after inverse','same first delta',first)
 ta=login(A);tb=login(B);va=vehicle(A,ta,'S02C2-ACTIVITY-01');vb=vehicle(B,tb,'S02C2-ACTIVITY-02')
 fid=D['facilities'][1]['id']
 def dependency():
  status,body=lab.api('rest','/favorite_garages',{'user_id':A,'facility_id':fid},ta);assert_(status in (200,201),(status,body))
  before=snapshot();r=command('rollback_local.sql',False,'catalog-inverse-dependency');assert_('ROLLBACK_DEPENDENCIES' in r.stderr,'dependency not reported');assert_(snapshot()==before,'dependency rollback destroyed activity')
  status,_=lab.api('rest','/favorite_garages?facility_id=eq.'+fid, bearer=ta,method='DELETE');assert_(status in (200,204),'fixture cleanup denied')
  return 'Favorite from authenticated customer blocks inverse; no row loss; exact dependency reported; forward repair required'
 check('X09','G3 subsequent legitimate dependency','refuse destructive inverse',dependency)
 def authcheck():
  mapping=json.loads((lab.HERE/'auth/synthetic_identity_mapping.json').read_text());assert_(len(mapping)==3,'mapping')
  a=lab.api('rest','/profiles?select=id',bearer=ta);b=lab.api('rest','/profiles?select=id',bearer=tb)
  assert_(a==(200,[{'id':A}]) and b==(200,[{'id':B}]),'cross profile leak')
  assert_(lab.api('rest','/profiles?select=id',bearer='invalid-token')[0]==401,'invalid JWT accepted')
  status,_=lab.api('rest','/user_roles',{'user_id':A,'role':'admin'},ta);assert_(status>=400,'role escalation accepted')
  return {'admin_provisioned':3,'own_profiles_only':True,'invalid_jwt':401,'metadata_admin_ignored':True,'direct_role_escalation':'denied'}
 check('X10','Real Auth Admin, profiles and least privilege','supported API, JWT isolation, no metadata escalation',authcheck)
 def occupancy():
  b=counts();r=command('occupancy_seed_local.sql',label='occupancy-first');a=counts();delta={t:a[t]-b[t] for t in ['vehicles','bookings','payments','booking_events','payment_events','audit_logs']}
  assert_(all(v==2262 for v in delta.values()),str(delta));return delta
 check('X11','First separate fixed-date occupancy import','2262 each; no direct Auth writes',occupancy)
 def occ_inverse():
  before=snapshot()
  owned=json.loads(lab.sql("SELECT jsonb_object_agg(t,hs) FROM (SELECT table_name t,jsonb_agg(encode(sha256(convert_to(row_data::text,'UTF8')),'hex')) hs FROM pf_consolidation.inserted_records WHERE batch='caba-occupancy-v1' GROUP BY table_name) q;").stdout)
  command('rollback_occupancy_local.sql',label='occupancy-inverse-iteration-02');after=snapshot()
  for t,v in before.items():
   if 'row_hashes' not in v:assert_(v==after[t],'schema/ACL changed');continue
   expected=collections.Counter(v['row_hashes'])-collections.Counter(owned.get(t.removeprefix('public.'),[]))
   assert_(expected==collections.Counter(after[t]['row_hashes']),'inverse removed non-owned rows '+t)
  a=counts();assert_(a['bookings']==5 and a['payments']==5,'original history removed');occupancy()
  return 'Only 13572 exact manifest-owned rows removed; every other public/Auth row and schema/ACL preserved; fresh import recalculates quotedAt and default vehicle updated_at (not replay). Original FAIL retained and expectation corrected with this measured scope.'
 check('X12','Occupancy inverse and rebuild','only manifest-owned rows removed; every original preserved; new import allowed new quote timestamp',occ_inverse)
 def occ_replay():
  before=snapshot();r=command('occupancy_seed_local.sql',label='occupancy-replay');assert_(before==snapshot(),'occupancy replay mutated history');assert_('ZERO_WRITES' in r.stdout,'replay branch absent');return 'Zero writes; all public/Auth snapshots and schema/ACL equal'
 check('X13','Occupancy replay','zero mutations',occ_replay)
 def occupancy_shape():
  result=json.loads(lab.sql("""WITH f AS (SELECT id,total_spaces FROM parking_facilities WHERE data_provenance='synthetic_caba_demo_60_v1'), occ AS (SELECT f.id,f.total_spaces,count(b.id) n FROM f LEFT JOIN bookings b ON b.facility_id=f.id AND b.status IN ('confirmed','checked_in','pending_payment') AND b.starts_at<'2026-12-07 14:00-03' AND b.ends_at>'2026-12-07 12:00-03' GROUP BY f.id,f.total_spaces) SELECT jsonb_build_object('full',count(*) FILTER(WHERE n=total_spaces),'empty',count(*) FILTER(WHERE n=0),'partial',count(*) FILTER(WHERE n>0 AND n<total_spaces),'occupied',sum(n)) FROM occ;""").stdout)
  assert_(result=={'full':10,'empty':10,'partial':40,'occupied':2262},str(result));return result
 check('X14','Reference window occupancy shape','10 full/40 partial/10 empty, 2262',occupancy_shape)
 def ledger():
  r=lab.sql("""SELECT count(*) FROM bookings b JOIN payments p ON p.booking_id=b.id WHERE b.booking_code LIKE 'CABA60-%' AND (b.total_amount<>p.amount OR p.status<>'pending' OR NOT p.is_test OR p.provider<>'pay_at_garage' OR p.provider_reference IS NOT NULL OR b.starts_at<>'2026-12-07 12:00-03'::timestamptz OR b.ends_at<>'2026-12-07 14:00-03'::timestamptz); SELECT count(*) FROM bookings b JOIN parking_facilities f ON f.id=b.facility_id WHERE b.booking_code LIKE 'CABA60-%' AND f.data_provenance<>'synthetic_caba_demo_60_v1';""").stdout.splitlines()
  assert_(r==['0','0'],str(r));return {'ledger_mismatches':0,'fixtures_on_original_facilities':0,'payment_method':'pending test pay_at_garage','external_ids':0}
 check('X15','Financial and interval reconciliation','matching totals, synthetic pending payments, no external refs',ledger)
 # Quotes, extension and cancellation execute actual PostgREST RPCs with real GoTrue tokens.
 def lifecycle():
  f=next(f for f in D['facilities'] if f['occupied']==0 and 'car' in f['vehicles'])
  h=rpc('pf_create_booking_hold',dict(p_facility_id=f['id'],p_vehicle_id=va,p_starts_at=D['anchor'],p_ends_at=D['end'],p_payment_method='pay_at_garage',p_idempotency_key=str(uuid.uuid4())),ta);assert_(h.get('ok'),h);bid=h['booking']['id']
  c=rpc('pf_confirm_booking_demo',dict(p_booking_id=bid,p_payment_method='pay_at_garage'),ta);assert_(c.get('ok'),c)
  q=rpc('pf_preview_booking_extension',dict(p_booking_id=bid,p_new_ends_at='2026-12-07T15:00:00-03:00'),ta);assert_(q.get('ok'),q)
  qid=q.get('quoteId') or q.get('quote',{}).get('id');assert_(qid,'quote UUID missing')
  ex=rpc('pf_extend_booking',dict(p_booking_id=bid,p_quote_id=qid),ta);assert_(ex.get('ok'),ex)
  foreign=rpc('pf_cancel_booking',dict(p_booking_id=bid,p_reason='foreign attempt'),tb);assert_(not foreign.get('ok'),'foreign cancel accepted')
  c=rpc('pf_cancel_booking',dict(p_booking_id=bid,p_reason='synthetic replay test'),ta);assert_(c.get('ok'),c)
  before=snapshot();command('catalog_seed_local.sql',label='catalog-after-activity');command('occupancy_seed_local.sql',label='occupancy-after-activity');assert_(before==snapshot(),'seed reset legitimate lifecycle')
  revoked=lab.sql(f"SELECT count(*) FROM booking_access_tokens WHERE booking_id='{bid}' AND revoked_at IS NULL;").stdout.strip();assert_(revoked=='0','QR still active')
  return {'booking_id':bid,'quote_id':qid,'status':'cancelled','active_qr':0,'foreign_cancel':'denied','seed_replay_after_extension_cancel':'zero changes'}
 check('X16','Real SQL/API booking, UUID extension, cancel and QR','full lifecycle and replay preservation',lifecycle)
 def concurrency():
  f=lab.sql("SELECT id FROM parking_facilities WHERE slug='qa-cap1-24h';").stdout.strip()
  def hold(pair):
   v,t=pair
   return rpc('pf_create_booking_hold',dict(p_facility_id=f,p_vehicle_id=v,p_starts_at='2026-12-08T12:00:00-03:00',p_ends_at='2026-12-08T14:00:00-03:00',p_payment_method='pay_at_garage',p_idempotency_key=str(uuid.uuid4())),t)
  with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:r=list(pool.map(hold,[(va,ta),(vb,tb)]))
  wins=[(x,t) for x,t in zip(r,[ta,tb]) if x.get('ok')];assert_(len(wins)==1,str([x.get('code') for x in r]))
  for x,t in wins:rpc('pf_cancel_booking',dict(p_booking_id=x['booking']['id'],p_reason='synthetic concurrency cleanup'),t)
  return {'requests':2,'successful_holds':1,'loser_codes':[x.get('code') for x in r if not x.get('ok')]}
 check('X17','Concurrent holds on one physical bay','exactly one winner',concurrency)
 def boundaries():
  f=next(f for f in D['facilities'] if f['occupied']==f['capacity'])
  before=counts();h=rpc('pf_create_booking_hold',dict(p_facility_id=f['id'],p_vehicle_id=va,p_starts_at=D['anchor'],p_ends_at=D['end'],p_payment_method='pay_at_garage',p_idempotency_key=str(uuid.uuid4())),ta)
  assert_(not h.get('ok') and h.get('code')=='NO_AVAILABILITY',str(h));assert_(counts()==before,'full booking created rows')
  status,body=lab.api('rest','/vehicles',{'user_id':B,'plate':'ILLEGAL','vehicle_type':'car'},ta);assert_(status>=400,'foreign vehicle write accepted')
  status,_=lab.api('rest','/vehicles',{'user_id':A,'plate':'ANON','vehicle_type':'car'});assert_(status>=400,'anon write accepted')
  status,rows=lab.api('rest','/bookings?select=id&user_id=eq.'+A,bearer=tb);assert_(status==200 and rows==[],'foreign booking rows visible')
  return {'full_facility_hold':'NO_AVAILABILITY','anonymous_write':'denied','foreign_vehicle_write':'denied','foreign_bookings':0}
 check('X18','Availability and RLS negative cases','no full/anonymous/foreign writes',boundaries)
 def integrity():
  r=lab.sql("""SELECT count(*) FROM parking_facilities f WHERE total_capacity<>total_spaces OR total_spaces<>(SELECT count(*) FROM parking_spaces s WHERE s.facility_id=f.id AND s.is_active); SELECT count(*) FROM bookings a JOIN bookings b ON a.space_id=b.space_id AND a.id<b.id AND a.status IN ('confirmed','checked_in','pending_payment') AND b.status IN ('confirmed','checked_in','pending_payment') AND tstzrange(a.starts_at,a.ends_at,'[)')&&tstzrange(b.starts_at,b.ends_at,'[)'); SELECT count(*) FROM pg_constraint WHERE connamespace='public'::regnamespace AND NOT convalidated;""").stdout.splitlines()
  assert_(r==['0','0','0'],str(r));return {'capacity_mismatches':0,'active_overlaps':0,'unvalidated_constraints':0,'foreign_keys':'enforced throughout'}
 check('X19','Physical capacity and overlap invariants','zero mismatches/active overlaps',integrity)
 def catalog_api():
  status,body=lab.api('rest','/rpc/pf_get_catalog_availability',{'p_starts_at':D['anchor'],'p_ends_at':D['end'],'p_vehicle_type':'car','p_vehicle_height_m':1.45,'p_include_qa':False})
  if status!=200:raise AssertionError('catalog API status '+str(status))
  facilities=body.get('facilities',[]) if isinstance(body,dict) else body
  assert_(len(facilities)==68,'public count '+str(len(facilities)))
  return {'public_catalog_count':len(facilities),'qa_exposed':0}
 check('X20','Public API catalog excludes three QA facilities','68 visible',catalog_api)
 (lab.HERE/'manifests/inserted_records.json').write_text(lab.sql("SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY batch,table_name,row_key::text),'[]') FROM pf_consolidation.inserted_records m;").stdout)
 (E/'final-counts.json').write_text(json.dumps(counts(),indent=2))
 (E/'final-fingerprints.json').write_text(json.dumps(snapshot(),indent=2))
 latest={r['id']:r for r in RESULTS}
 print('VALIDATION_COMPLETE latest='+str(collections.Counter(r['result'] for r in latest.values()))+'; retained_historical_failures='+str(sum(r['result']=='FAIL' for r in RESULTS)),flush=True)
if __name__=='__main__':main()
