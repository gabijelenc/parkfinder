"""Capture reviewed local definitions as an inert future change-review annex, not a cloud migration."""
import sys,json,hashlib,base64
from pathlib import Path
H=Path(__file__).resolve().parents[1];ROOT=H.parents[1];sys.path.insert(0,str(ROOT/'consolidation/sprint_02c2'));import lab
assert lab.PREFIX.startswith('pf-s02c3-release-')
lab.sql(lab.session()+'SELECT pf_consolidation.assert_lab();')
signatures=['public.pf_get_catalog_availability(timestamptz,timestamptz,text,numeric,boolean)','public.pf_get_facility_quote(text,timestamptz,timestamptz,text,numeric,uuid)','public.pf_create_booking_hold(uuid,uuid,timestamptz,timestamptz,text,uuid)','pf_beta_private.live_session()','pf_beta_private.operator_action(text,uuid,text)','public.pf_operator_validate_qr(uuid,text)','public.pf_operator_check_in(uuid,text)','public.pf_operator_check_out(uuid,text)','public.pf_operator_context()','public.pf_operator_list_bookings(uuid)','public.pf_driver_issue_qr(uuid)','pf_beta_private.enforce_session()']
# Enumerate actual signatures by approved function names, avoiding guessed overload arguments.
names={s.split('(')[0].split('.')[-1] for s in signatures};quoted=','.join("'"+s+"'" for s in sorted(names))
rows=json.loads(lab.sql("SELECT jsonb_agg(jsonb_build_object('signature',p.oid::regprocedure::text,'schema',n.nspname,'name',p.proname,'definition',pg_get_functiondef(p.oid),'owner',pg_get_userbyid(p.proowner),'secdef',p.prosecdef,'config',p.proconfig,'ACL',p.proacl) ORDER BY p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('public','pf_beta_private') AND p.proname IN ("+quoted+");").stdout)
header="""-- REVIEW ONLY: exact tested local security definitions; no hosted execution is authorized.
-- Default action is STOP before DDL. Do not remove original LOCAL_ONLY seed guards.
-- Future target-bound execution requires REL02/04/05, effective-schema/ACL review,
-- supported hosted pre-request verification and a separately signed execution artifact.
BEGIN;
DO $review$ DECLARE existing_hook text; BEGIN
 IF current_setting('parkfinder.release.context',true) IS DISTINCT FROM 'LOCAL_REHEARSAL' THEN
  RAISE EXCEPTION 'REVIEW_ONLY_REMOTE_EXECUTION_NOT_AUTHORIZED';
 END IF;
 PERFORM pf_consolidation.assert_lab();
 SELECT substring(v FROM position('=' IN v)+1) INTO existing_hook
 FROM pg_db_role_setting s CROSS JOIN LATERAL unnest(s.setconfig) v
 WHERE s.setrole='authenticator'::regrole AND s.setdatabase IN (0,(SELECT oid FROM pg_database WHERE datname=current_database()))
 AND split_part(v,'=',1)='pgrst.db_pre_request' ORDER BY s.setdatabase DESC LIMIT 1;
 IF existing_hook IS NOT NULL AND existing_hook NOT IN ('','pf_beta_private.enforce_session') THEN
  RAISE EXCEPTION 'EXISTING_PRE_REQUEST_HOOK_REQUIRES_REVIEW_AND_COMPOSITION';
 END IF;
END $review$;
CREATE SCHEMA IF NOT EXISTS pf_beta_private;
REVOKE ALL ON SCHEMA pf_beta_private FROM PUBLIC;
GRANT USAGE ON SCHEMA pf_beta_private TO anon,authenticated;
"""
body=header
for x in rows:
 body+=x['definition']+';\nREVOKE ALL ON FUNCTION '+x['signature']+' FROM PUBLIC,anon,authenticated;\n'
 allowed=['authenticated']
 if x['name'] in ('pf_get_catalog_availability','pf_get_facility_quote','enforce_session'):allowed+=['anon']
 # Grants remain the tested API-specific scope. Internal helpers are not exposed through PostgREST schemas.
 body+='GRANT EXECUTE ON FUNCTION '+x['signature']+' TO '+','.join(allowed)+';\n'
body+="ALTER ROLE authenticator SET pgrst.db_pre_request='pf_beta_private.enforce_session';\nNOTIFY pgrst,'reload config';\nNOTIFY pgrst,'reload schema';\nROLLBACK; -- review rehearsal never commits\n"
(H/'sql/SECURITY_DELTA_REVIEW_ONLY.sql').write_text(body)
(H/'manifests/security-functions.json').write_text(json.dumps([{k:v for k,v in x.items() if k!='definition'}|{'definition_sha256':hashlib.sha256(x['definition'].encode()).hexdigest()} for x in rows],indent=2))
q=lab.sql(lab.session()+"SET parkfinder.release.context='LOCAL_REHEARSAL';\n"+body,False)
(H/'evidence/security-delta-local-review.log').write_text(q.stdout+'\n'+q.stderr);assert q.returncode==0,q.stderr[-200:]
print('Exact security review annex captured and transactionally rehearsed locally; remote default STOP; no cloud execution')
