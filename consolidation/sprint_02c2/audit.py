import hashlib,json,subprocess
from pathlib import Path
import lab
E=lab.HERE/'evidence'
r=lab.sql((lab.HERE/'sql/preflight_read_only.sql').read_text())
(E/'schema-preflight.jsonl').write_text(r.stdout)
(E/'schema-preflight.stderr.log').write_text(r.stderr)
rows=[json.loads(l) for l in r.stdout.splitlines() if l.startswith('{')]
(E/'schema-preflight.json').write_text(json.dumps(rows,indent=2,ensure_ascii=False))
expected={'pf_calculate_quote_internal':'c3d38b1b2fcae4a00bd905b69469496b','pf_get_catalog_availability':'5e8da26f2d2caad588afca21be889af5','pf_cancel_booking':'a9e67195de106ebb485e5ce313010d76'}
functions=[]
for row in rows:
 if 'signature' not in row:continue
 name=row['signature'].split('(')[0]
 if name in expected:
  d=row['definition'];functions.append({k:v for k,v in row.items() if k!='definition'}|{'expected_observed_md5':expected[name],'matches':row['md5_raw']==expected[name],'sha256_raw':hashlib.sha256(d.encode()).hexdigest(),'sha256_lf':hashlib.sha256(d.replace('\r\n','\n').encode()).hexdigest()})
(E/'function-fingerprints.json').write_text(json.dumps(functions,indent=2))
count=lab.sql("SELECT jsonb_build_object('facilities', (SELECT count(*) FROM parking_facilities),'public',(SELECT count(*) FROM parking_facilities WHERE NOT is_qa),'qa',(SELECT count(*) FROM parking_facilities WHERE is_qa),'spaces',(SELECT count(*) FROM parking_spaces),'bookings',(SELECT count(*) FROM bookings),'payments',(SELECT count(*) FROM payments),'rules',(SELECT count(*) FROM pricing_rules),'operators',(SELECT count(*) FROM operator_assignments),'public_tables',(SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r'),'rls_tables',(SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r' AND relrowsecurity),'academic_operator_rpc',to_regprocedure('public.pf_academic_operator_transition(uuid,text,text)'));" )
(E/'baseline-counts.json').write_text(count.stdout)
print(count.stdout.strip());print(json.dumps(functions,indent=2))
