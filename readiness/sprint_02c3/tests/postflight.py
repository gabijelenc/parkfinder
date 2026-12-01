import sys,json,hashlib,re
from pathlib import Path
H=Path(__file__).resolve().parents[1];ROOT=H.parents[1];sys.path.insert(0,str(ROOT/'consolidation/sprint_02c2'));import lab
from snapshot import snapshot
q="""SELECT jsonb_build_object('version',version(),'system_identifier',(SELECT system_identifier::text FROM pg_control_system()),'counts',jsonb_build_object('facilities',(SELECT count(*) FROM parking_facilities),'public',(SELECT count(*) FROM parking_facilities WHERE NOT is_qa),'qa',(SELECT count(*) FROM parking_facilities WHERE is_qa),'spaces',(SELECT count(*) FROM parking_spaces),'hours',(SELECT count(*) FROM operating_hours),'amenities',(SELECT count(*) FROM parking_amenities),'vehicle_associations',(SELECT count(*) FROM facility_vehicle_types),'bookings',(SELECT count(*) FROM bookings),'payments',(SELECT count(*) FROM payments)),'capacity_mismatches',(SELECT count(*) FROM parking_facilities f WHERE f.total_capacity<>(SELECT count(*) FROM parking_spaces s WHERE s.facility_id=f.id) OR f.total_spaces<>f.total_capacity),'RLS', (SELECT jsonb_agg(jsonb_build_object('table',relname,'enabled',relrowsecurity)) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND relkind='r'),'unvalidated_constraints',(SELECT count(*) FROM pg_constraint WHERE NOT convalidated),'migration09',position('CLIENT_UPDATE_REQUIRED' in pg_get_functiondef('public.pf_extend_booking(uuid,uuid)'::regprocedure))>0,'cancel_definition_md5',md5(pg_get_functiondef('public.pf_cancel_booking(uuid,text)'::regprocedure)));"""
b=json.loads(lab.sql(q).stdout);assert b['counts']['facilities']==71 and b['counts']['spaces']==4629 and b['counts']['hours']==497 and b['counts']['amenities']==426 and b['counts']['vehicle_associations']==211
assert b['capacity_mismatches']==0 and b['unvalidated_constraints']==0
# The exact pre09 cancellation body is independently compared, rather than inferring from another function.
ref=(ROOT/'consolidation/sprint_02c2/sql/observed_cancel_reference.sql').read_bytes().replace(b'\r\n',b'\n').strip()
actual=lab.sql("SELECT pg_get_functiondef('public.pf_cancel_booking(uuid,text)'::regprocedure);").stdout.encode().replace(b'\r\n',b'\n').strip()
assert actual==ref,(hashlib.md5(actual).hexdigest(),hashlib.md5(ref).hexdigest())
b['main_cancel_pre09_exact']=True
(H/'evidence/final-database.json').write_text(json.dumps(b,indent=2))
s=snapshot();orig=json.loads((ROOT/'consolidation/sprint_02c2/manifests/baseline_fingerprints.json').read_text());historical={}
# Exact baseline hashes must remain present, while expected subsequent QA activity may add or alter Auth session rows.
for t in ['public.bookings','public.payments','public.parking_facilities','public.parking_spaces','public.tariff_rules']:
 if t in orig:
  historical[t]={'original_rows':orig[t]['count'],'original_hashes_preserved':set(orig[t]['row_hashes']).issubset(s[t]['row_hashes'])}
  assert historical[t]['original_hashes_preserved'],t
(H/'evidence/history-final.json').write_text(json.dumps(historical,indent=2))
# Dependencies: pg_depend plus lexical function references, because PL/pgSQL bodies are not exhaustively tracked by pg_depend.
functions=json.loads(lab.sql("SELECT json_agg(json_build_object('signature',p.oid::regprocedure::text,'name',p.proname,'schema',n.nspname,'owner',pg_get_userbyid(p.proowner),'secdef',p.prosecdef,'config',p.proconfig,'acl',p.proacl,'definition',pg_get_functiondef(p.oid))) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('public','pf_beta_private') AND p.prokind='f';").stdout)
byname={x['name']:x for x in functions};roots=['pf_calculate_quote_internal','pf_get_catalog_availability'];seen=set();todo=roots[:];inventory=[]
while todo:
 name=todo.pop()
 if name in seen:continue
 seen.add(name);f=byname[name];body=f.pop('definition');calls=sorted(set(re.findall(r'\b(pf_[a-zA-Z0-9_]+)\s*\(',body))-{name});todo.extend(n for n in calls if n in byname);f.update(definition_sha256=hashlib.sha256(body.encode()).hexdigest(),lexical_pf_calls=calls);inventory.append(f)
(H/'evidence/C04-dependencies.json').write_text(json.dumps({'method':'catalog owner/ACL/config + lexical PLpgSQL calls + functional X/QA tests; dynamic SQL and extension internals require human review','functions':inventory,'tracked_dependencies':lab.sql("SELECT classid::regclass,objid,refclassid::regclass,refobjid,deptype FROM pg_depend WHERE classid='pg_proc'::regclass AND objid IN ('pf_calculate_quote_internal(uuid,timestamptz,timestamptz,text,uuid)'::regprocedure,'pf_get_catalog_availability(timestamptz,timestamptz,text,numeric,boolean)'::regprocedure) ORDER BY 1,2,3,4;").stdout},indent=2))
(H/'evidence/final-fingerprints.json').write_text(json.dumps(s,indent=2));print('Postflight counts/history/capacity/dependencies PASS; main exact pre09 cancellation unchanged')
