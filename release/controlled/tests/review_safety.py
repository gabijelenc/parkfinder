"""Verify inert SQL review envelopes and unknown-hook STOP in sealed local lab."""
import sys,json
from pathlib import Path
H=Path(__file__).resolve().parents[1];R=H.parents[1];sys.path.insert(0,str(R/'consolidation/sprint_02c2'));import lab
assert lab.PREFIX.startswith('pf-s02c3-release-');lab.sql(lab.session()+'SELECT pf_consolidation.assert_lab();')
def state():return lab.sql("SELECT md5(coalesce(string_agg(s,E'\\n' ORDER BY s),'')) FROM (SELECT 'f'||id::text||to_jsonb(f)::text s FROM parking_facilities f UNION ALL SELECT 'b'||id::text||to_jsonb(b)::text FROM bookings b UNION ALL SELECT 'p'||id::text||to_jsonb(p)::text FROM payments p UNION ALL SELECT setrole::text||setdatabase::text||setconfig::text FROM pg_db_role_setting) x;").stdout.strip()
rows=[]
for name in ['SECURITY_DELTA_REVIEW_ONLY.sql','CATALOG_RELEASE_REVIEW_ONLY.sql','CATALOG_INVERSE_REVIEW_ONLY.sql','OPERATOR_ASSIGNMENTS_REVIEW_ONLY.sql']:
 p=H/'sql'/name
 if not p.exists():
  if name=='CATALOG_INVERSE_REVIEW_ONLY.sql':p=H/'sql/CATALOG_ROLLBACK_REVIEW_ONLY.sql'
 before=state();result=lab.sql(p.read_text(),False);assert result.returncode!=0 and 'REVIEW_ONLY_REMOTE_EXECUTION_NOT_AUTHORIZED' in result.stderr,(p.name,result.stderr[-250:]);assert state()==before
 rows.append({'id':'REL-REVIEW-DEFAULT-STOP-'+p.stem,'result':'PASS','observed':{'without_explicit_local_context':'STOP','state_and_role_settings_unchanged':True,'remote_execution':False}})
text=(H/'sql/SECURITY_DELTA_REVIEW_ONLY.sql').read_text();guard=text[text.index('DO $review$'):text.index('CREATE SCHEMA')]
before=state();r=lab.sql(lab.session()+"BEGIN;SET LOCAL parkfinder.release.context='LOCAL_REHEARSAL';ALTER ROLE authenticator SET pgrst.db_pre_request='unknown_existing.security_hook';\n"+guard,False)
assert r.returncode!=0 and 'EXISTING_PRE_REQUEST_HOOK_REQUIRES_REVIEW_AND_COMPOSITION' in r.stderr;assert state()==before
rows.append({'id':'REL-REVIEW-UNKNOWN-HOOK-STOP','result':'PASS','observed':{'unknown_effective_hook':'STOP before replacement','transaction_aborted':True,'original_role_setting_unchanged':True}})
(H/'evidence/review-safety.json').write_text(json.dumps(rows,indent=2));print('Review-only default STOP and unknown-hook safety PASS',len(rows))
