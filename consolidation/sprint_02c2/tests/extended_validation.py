import sys,json,uuid,secrets,hashlib,collections
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]));sys.path.insert(0,str(Path(__file__).resolve().parent))
import lab
import run_validation as v
from snapshot import snapshot
from auth.provision import login,IDENTITIES
v.RESULTS=json.loads((lab.HERE/'TEST_RESULTS.json').read_text());D=v.D;E=v.E

def catalog_available():
 status,body=lab.api('rest','/rpc/pf_get_catalog_availability',dict(p_starts_at=D['anchor'],p_ends_at=D['end'],p_vehicle_type='car',p_vehicle_height_m=1.45,p_include_qa=False))
 assert status==200 and body['ok']
 rows=body['facilities'];ids={x['id'] for x in rows};full={f['id'] for f in D['facilities'] if f['occupied']==f['capacity']}
 visible={x['id'] for x in rows if x['evaluation']['eligible']}
 assert len(rows)==68 and all(not x['isQa'] for x in rows) and not(full&visible)
 assert len(visible)==58,(len(visible),[x['evaluation']['reasonCode'] for x in rows if not x['evaluation']['eligible']])
 return {'public':68,'bookable':len(visible),'full_caba_excluded':len(full),'qa_exposed':0,'method':'real anonymous local PostgREST RPC; eligible flag from SQL, not hardcoded UI'}
v.check('X21','Equivalent public/available filter in reference window','68 public; 58 bookable; ten full excluded',catalog_available)

def collisions():
 original=(lab.HERE/'sql/catalog_seed_local.sql').read_text();staged=(lab.HERE/'sql/catalog_staging_local.sql').read_text()
 cases={'slug':"UPDATE _expected_parking_facilities SET id='"+str(uuid.uuid4())+"' WHERE id='"+D['facilities'][0]['id']+"';",'child_composite':"UPDATE _expected_parking_spaces SET id='"+str(uuid.uuid4())+"' WHERE id='"+D['facilities'][0]['spaces'][0]['id']+"';",'amenity_value':"UPDATE _expected_parking_amenities SET available=NOT available WHERE facility_id='"+D['facilities'][0]['id']+"' AND amenity='covered';"}
 out={}
 for name,inject in cases.items():
  before=snapshot();r=lab.sql(lab.session()+original.replace('\\ir catalog_staging_local.sql',staged+'\n'+inject),False)
  assert r.returncode and 'CATALOG_COLLISION' in r.stderr
  assert snapshot()==before
  (E/('collision-'+name+'.log')).write_text(r.stdout+'\n'+r.stderr);out[name]='refused without mutation'
 return out
v.check('X22','Natural/composite keys and complete content checks','all collisions rejected atomically',collisions)

def ledger_missing():
 # Remove one fixture payment inside a transaction that is never committed.
 # This exercises the actual replay guard, not a mocked response.
 body=(lab.HERE/'sql/occupancy_seed_local.sql').read_text()
 p=D['facilities'][0]
 s=next(s for f in D['facilities'] for s in f['spaces'] if s['occupied'])
 inject="DELETE FROM payment_events WHERE id='"+s['payment_event_id']+"'; DELETE FROM payments WHERE id='"+s['payment_id']+"';\n"
 body=body.replace('SELECT pf_consolidation.assert_lab();','SELECT pf_consolidation.assert_lab();\n'+inject)
 # Resolve catalog staging include even though replay takes the other branch.
 body=body.replace('\\ir catalog_staging_local.sql',(lab.HERE/'sql/catalog_staging_local.sql').read_text())
 before=snapshot();r=lab.sql(lab.session()+body,False);assert r.returncode and 'OCCUPANCY_LEDGER_MISSING:payments' in r.stderr
 assert before==snapshot();(E/'occupancy-missing-ledger.log').write_text(r.stdout+'\n'+r.stderr)
 return 'Missing payment detected; no silent financial reconstruction; deliberate deletion rolled back with the failed transaction'
v.check('X23','Incomplete financial ledger on replay','abort and preserve persistent ledger',ledger_missing)

def rebuild_diagnostic():
 def manifest():return json.loads(lab.sql("SELECT jsonb_agg(to_jsonb(m) ORDER BY table_name,row_key::text) FROM pf_consolidation.inserted_records m WHERE batch='caba-occupancy-v1';").stdout)
 before=manifest();v.command('rollback_occupancy_local.sql',label='occupancy-diagnostic-inverse');v.command('occupancy_seed_local.sql',label='occupancy-diagnostic-rebuild');after=manifest()
 differences=collections.Counter()
 for a,b in zip(before,after):
  assert a['table_name']==b['table_name'] and a['row_key']==b['row_key']
  x=a['row_data'];y=b['row_data'];t=a['table_name']
  for k in x:
   if x[k]!=y[k]:
    differences[t+'.'+k]+=1
    if t=='vehicles' and k=='updated_at':continue
    if t=='bookings' and k=='quote_snapshot':
     xq=x[k].copy();yq=y[k].copy();xq.pop('quotedAt',None);yq.pop('quotedAt',None);assert xq==yq,'non-clock quote difference';continue
    raise AssertionError('Unexpected fresh-import difference '+t+'.'+k)
 assert differences=={'vehicles.updated_at':2262,'bookings.quote_snapshot':2262},str(differences)
 return {'observed_fresh_import_differences':dict(differences),'quote_snapshot_only_changed_field':'quotedAt','explanation':'Fresh imports calculate real SQL quote time/default vehicle timestamp. Same persisted batch replay remains byte/canonical identical. Initial X12 FAIL expectation reconciled by measured diff.'}
v.check('X24','Investigate initial reconstruction FAIL with measured row comparison','only two documented fresh-import clock fields differ',rebuild_diagnostic)

def fixture_cancel():
 owner=IDENTITIES[0]['id'];token=login(owner)
 cancelled=set(lab.sql("SELECT id FROM bookings WHERE user_id='"+owner+"' AND status='cancelled';").stdout.splitlines())
 s=next(s for f in D['facilities'] if f['occupancy_case'] and f['occupied']<f['capacity'] for s in f['spaces'] if s['occupied'] and s['booking_id'] not in cancelled)
 bid=s['booking_id'];c=v.rpc('pf_cancel_booking',{'p_booking_id':bid,'p_reason':'synthetic seeded cancellation replay test'},token);assert c['ok']
 before_replay=snapshot()
 replay=v.rpc('pf_cancel_booking',{'p_booking_id':bid,'p_reason':'synthetic seeded cancellation replay test'},token)
 assert replay.get('code')=='ALREADY_CANCELLED' and replay.get('ok') is False,'observed pre09 replay contract'
 assert snapshot()==before_replay,'repeat cancellation mutated history'
 before=snapshot();v.command('occupancy_seed_local.sql',label='seeded-cancel-replay');v.command('catalog_seed_local.sql',label='catalog-final-zero-mutation');assert snapshot()==before
 assert lab.sql("SELECT status FROM bookings WHERE id='"+bid+"';").stdout.strip()=='cancelled'
 r=lab.script('rollback_occupancy_local.sql',False);assert r.returncode and any(c in r.stderr for c in ['ROLLBACK_OWNED_ROW_CHANGED_OR_MISSING','ROLLBACK_POSTERIOR_AUDIT'])
 (E/'occupancy-inverse-after-cancellation.log').write_text(r.stdout+'\n'+r.stderr)
 return {'fixture_booking':bid,'state':'cancelled','payment':'cancelled','cancellation_rpc_replay':{'ok':False,'code':'ALREADY_CANCELLED','mutations':0},'seed_replay':'zero writes; no resurrection','inverse_after_legitimate_change':'rejected','reference_window_note':str(len(cancelled)+1)+' persisted fixture cancellations in this lab; clean 2262/10/40/10 measured in X14. No seed reset. Observed pre09 replay is ALREADY_CANCELLED, not post09 success.'}
v.check('X25','Persisted fixture cancellation, idempotence and guarded inverse','no resurrection; modified fixture blocks deletion',fixture_cancel)

def services():
 from subprocess import run
 s=json.loads((lab.ROOT/'datasets/caba_demo_60/services.json').read_text());assert len(s['facilityOfferings'])==15 and len(s['chargers'])==5
 assert sum(bool(p.get('ev_charging')) for f in D['facilities'] for p in f['spaces'])==5
 adapter=(lab.ROOT/'addons-module/addons-adapter.js').read_text();assert 'Boolean(opts.evPilotEnabled === true)' in adapter
 count=lab.sql("SELECT count(*) FROM parking_spaces WHERE ev_charging AND facility_id IN (SELECT id FROM parking_facilities WHERE data_provenance='synthetic_caba_demo_60_v1');").stdout.strip();assert count=='5'
 return {'simulated_service_facilities':15,'chargers':5,'ev_physical_bays':5,'capacity_extra_for_ev':0,'EV_default':'OFF','payment':'pay_at_garage test fixtures; no Mercado Pago external IDs; no provider calls','scope':'browser fixture and SQL bay correspondence, no commercial service persistence'}
v.check('X26','Service/EV academic boundaries','15 simulated service facilities; 5 EV bays included; EV OFF',services)

def negative_vehicle_overlap():
 token=login(IDENTITIES[1]['id']);fid=next(f['id'] for f in D['facilities'] if 'van' not in f['vehicles'])
 h=v.rpc('pf_get_facility_quote',dict(p_facility_slug_or_id=fid,p_starts_at=D['anchor'],p_ends_at=D['end'],p_vehicle_type='van',p_vehicle_height_m=3.5),token)
 # Eligibility is represented either by the top-level denial or evaluation.
 assert h.get('ok') and h.get('eligible') is False and h.get('reasonCode')=='VEHICLE_TYPE_NOT_ACCEPTED', str({k:v for k,v in h.items() if k!='quote'})
 confirmed=set(lab.sql("SELECT id FROM bookings WHERE status='confirmed';").stdout.splitlines())
 s=next(s for f in D['facilities'] for s in f['spaces'] if s['occupied'] and s['booking_id'] in confirmed)
 before=snapshot()
 text="BEGIN; INSERT INTO bookings SELECT (jsonb_populate_record(NULL::bookings,to_jsonb(b)||jsonb_build_object('id','"+str(uuid.uuid4())+"','booking_code','S02C2-OVERLAP-FAIL'))).* FROM bookings b WHERE b.id='"+s['booking_id']+"'; COMMIT;"
 r=lab.sql(text,False);assert r.returncode and 'bookings_no_overlapping_space' in r.stderr;assert before==snapshot();(E/'overlap-exclusion.log').write_text(r.stdout+'\n'+r.stderr)
 return {'incompatible_vehicle':'denied','direct_SQL_overlapping_booking':'GiST exclusion rejected','mutation':0}
v.check('X27','Vehicle and exclusion negative tests','incompatible vehicle and overlapping active interval denied',negative_vehicle_overlap)

# Refresh exact manifests and final counts after legitimate activity, retaining initial source expectations.
(lab.HERE/'manifests/inserted_records.json').write_text(lab.sql("SELECT jsonb_agg(to_jsonb(m) ORDER BY batch,table_name,row_key::text) FROM pf_consolidation.inserted_records m;").stdout)
(E/'final-counts.json').write_text(json.dumps(v.counts(),indent=2));(E/'final-fingerprints.json').write_text(json.dumps(snapshot(),indent=2))
print('EXTENDED_COMPLETE',flush=True)
