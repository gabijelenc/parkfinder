"""New review envelope over unchanged data-only projection; original LOCAL_ONLY seeds untouched."""
from pathlib import Path
import hashlib,json,shutil
H=Path(__file__).resolve().parents[1];ROOT=H.parents[1]
projection=ROOT/'consolidation/sprint_02c2/sql/catalog_staging_local.sql';target=H/'sql/catalog_manifest_projection.sql';shutil.copyfile(projection,target)
T={'parking_facilities':(['id'],'p.id=e.id OR p.slug=e.slug'),'parking_amenities':(['facility_id','amenity'],'p.facility_id=e.facility_id AND p.amenity=e.amenity'),'operating_hours':(['id'],'p.id=e.id OR (p.facility_id=e.facility_id AND p.day_of_week=e.day_of_week)'),'facility_vehicle_types':(['facility_id','vehicle_type'],'p.facility_id=e.facility_id AND p.vehicle_type=e.vehicle_type'),'parking_spaces':(['id'],'p.id=e.id OR (p.facility_id=e.facility_id AND p.label=e.label)')}
guard="""-- REVIEW ONLY. No hosted execution authorized. This envelope cannot run in cloud.
-- A future target-bound, separately signed execution envelope requires REL02/04/05.
-- Original LOCAL_ONLY seeds and their physical/seal guards remain unchanged.
BEGIN;
DO $context$ BEGIN
 IF current_setting('parkfinder.release.context',true) IS DISTINCT FROM 'LOCAL_REHEARSAL' THEN RAISE EXCEPTION 'REVIEW_ONLY_REMOTE_EXECUTION_NOT_AUTHORIZED'; END IF;
 PERFORM pf_consolidation.assert_lab();
END $context$;
SET LOCAL lock_timeout='2s'; SET LOCAL statement_timeout='60s';
CREATE SCHEMA IF NOT EXISTS pf_release_private;
REVOKE ALL ON SCHEMA pf_release_private FROM PUBLIC,anon,authenticated;
CREATE TABLE IF NOT EXISTS pf_release_private.catalog_rows(batch text NOT NULL,table_name text NOT NULL,row_key jsonb NOT NULL,row_data jsonb NOT NULL,PRIMARY KEY(batch,table_name,row_key));
REVOKE ALL ON pf_release_private.catalog_rows FROM PUBLIC,anon,authenticated;
ALTER TABLE pf_release_private.catalog_rows ENABLE ROW LEVEL SECURITY;
LOCK TABLE public.parking_facilities,public.parking_spaces,public.operating_hours,public.parking_amenities,public.facility_vehicle_types,pf_release_private.catalog_rows IN SHARE ROW EXCLUSIVE MODE;
"""
checks='';load=''
for t,(keys,join) in T.items():
 key="jsonb_build_object("+','.join("'"+k+"',p."+k for k in keys)+")";match=' AND '.join('p.'+k+'=e.'+k for k in keys)
 keymatch=' AND '.join("p."+k+"=(m.row_key->>'"+k+"')::uuid" if k in ('id','facility_id') else "p."+k+"::text=m.row_key->>'"+k+"'" for k in keys)
 checks+=f"DO $$ BEGIN IF EXISTS(SELECT FROM public.{t} p JOIN _expected_{t} e ON ({join}) WHERE to_jsonb(p) IS DISTINCT FROM to_jsonb(e)) THEN RAISE EXCEPTION 'CATALOG_COLLISION:{t}'; END IF; IF EXISTS(SELECT FROM pf_release_private.catalog_rows m LEFT JOIN public.{t} p ON {keymatch} WHERE m.batch='PF-MBA-CATALOG-REVIEW-1' AND m.table_name='{t}' AND (p IS NULL OR to_jsonb(p) IS DISTINCT FROM m.row_data)) THEN RAISE EXCEPTION 'OWNED_ROW_DRIFT:{t}'; END IF; END $$;\n"
 load+=f"WITH added AS (INSERT INTO public.{t} SELECT e.* FROM _expected_{t} e WHERE NOT EXISTS(SELECT FROM public.{t} p WHERE {match}) RETURNING *) , owned AS(INSERT INTO pf_release_private.catalog_rows SELECT 'PF-MBA-CATALOG-REVIEW-1','{t}',{key},to_jsonb(p) FROM added p RETURNING *) SELECT jsonb_build_object('table','{t}','inserted',count(*)) FROM owned;\n"
text=guard+'\\ir catalog_manifest_projection.sql\n'+checks+'-- BEGIN_IDEMPOTENT_LOAD\n'+load+'-- END_IDEMPOTENT_LOAD\nROLLBACK; -- no committed consolidation in this review file\n';(H/'sql/CATALOG_RELEASE_REVIEW_ONLY.sql').write_text(text)
(H/'manifests/catalog-release-plan.json').write_text(json.dumps({'source_catalog_sha256':hashlib.sha256((ROOT/'datasets/caba_demo_60/catalog.json').read_bytes()).hexdigest(),'projection_sha256':hashlib.sha256(projection.read_bytes()).hexdigest(),'projection_byte_identical':True,'new_envelope':'review-only LOCAL_REHEARSAL; no cloud execution path','scope':{'facilities':60,'spaces':3900,'hours':420,'amenities':360,'vehicle_associations':177},'ownership':'Only rows actually inserted by this exact batch are recorded; matching preexisting rows are not adopted','original_local_seed_guards_removed':False,'committed_remote_rows':0},indent=2));print('Catalog-specific review envelope and ownership/collision/idempotence plan prepared; no DB contacted')
# Inverse is maintenance-only and review-transactional, with the accepted deterministic FK-closure strategy.
inv=guard+"""DO $locks$ DECLARE r record; BEGIN
 FOR r IN WITH RECURSIVE all_rel(oid) AS(SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') UNION SELECT fk.conrelid FROM pg_constraint fk JOIN all_rel a ON a.oid=fk.confrelid WHERE fk.contype='f') SELECT oid::regclass t FROM all_rel ORDER BY oid LOOP EXECUTE format('LOCK TABLE %s IN ACCESS EXCLUSIVE MODE',r.t); END LOOP;
 IF EXISTS(SELECT FROM pg_trigger WHERE NOT tgisinternal AND (tgtype & 8)<>0 AND tgrelid IN(SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public')) THEN RAISE EXCEPTION 'DELETE_TRIGGER_REQUIRES_REVIEW'; END IF;
END $locks$;
"""
for t,(keys,_) in T.items():
 match=' AND '.join("p."+k+"=(m.row_key->>'"+k+"')::uuid" if k in ('id','facility_id') else "p."+k+"::text=m.row_key->>'"+k+"'" for k in keys)
 inv+=f"DO $$ BEGIN IF EXISTS(SELECT FROM pf_release_private.catalog_rows m LEFT JOIN public.{t} p ON {match} WHERE m.batch='PF-MBA-CATALOG-REVIEW-1' AND m.table_name='{t}' AND (p IS NULL OR to_jsonb(p) IS DISTINCT FROM m.row_data)) THEN RAISE EXCEPTION 'OWNED_ROW_DRIFT:{t}'; END IF; END $$;\n"
inv+="""DO $dependencies$ DECLARE fk record; n bigint; parent_name text; child_name text; BEGIN
 FOR fk IN SELECT c.conname,c.conrelid::regclass child,c.confrelid::regclass parent,(SELECT string_agg(format('ch.%I=pa.%I',a.attname,b.attname),' AND ' ORDER BY k.ord) FROM unnest(c.conkey,c.confkey) WITH ORDINALITY k(ca,pa,ord) JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.ca JOIN pg_attribute b ON b.attrelid=c.confrelid AND b.attnum=k.pa) joins FROM pg_constraint c WHERE c.contype='f' AND c.confrelid IN(SELECT format('public.%I',table_name)::regclass FROM pf_release_private.catalog_rows WHERE batch='PF-MBA-CATALOG-REVIEW-1') LOOP
  parent_name:=replace(fk.parent::text,'public.',''); child_name:=replace(fk.child::text,'public.','');
  EXECUTE format('SELECT count(*) FROM %s ch JOIN %s pa ON %s JOIN pf_release_private.catalog_rows m ON m.batch=''PF-MBA-CATALOG-REVIEW-1'' AND m.table_name=%L AND m.row_data=to_jsonb(pa) WHERE NOT EXISTS(SELECT FROM pf_release_private.catalog_rows own WHERE own.batch=''PF-MBA-CATALOG-REVIEW-1'' AND own.table_name=%L AND own.row_data=to_jsonb(ch))',fk.child,fk.parent,fk.joins,parent_name,child_name) INTO n;
  IF n>0 THEN RAISE EXCEPTION 'POSTERIOR_DEPENDENCY:%:%',fk.conname,n; END IF;
 END LOOP;
 IF EXISTS(SELECT FROM public.audit_logs a JOIN pf_release_private.catalog_rows m ON m.row_key->>'id'=a.entity_id::text WHERE m.batch='PF-MBA-CATALOG-REVIEW-1') THEN RAISE EXCEPTION 'POSTERIOR_AUDIT_REQUIRES_REPAIR_FORWARD'; END IF;
END $dependencies$;
"""
for t in ['parking_spaces','facility_vehicle_types','operating_hours','parking_amenities','parking_facilities']:
 keys=T[t][0];match=' AND '.join("p."+k+"=(m.row_key->>'"+k+"')::uuid" if k in ('id','facility_id') else "p."+k+"::text=m.row_key->>'"+k+"'" for k in keys)
 inv+=f"DELETE FROM public.{t} p USING pf_release_private.catalog_rows m WHERE m.batch='PF-MBA-CATALOG-REVIEW-1' AND m.table_name='{t}' AND {match} AND to_jsonb(p)=m.row_data;\n"
inv+="DELETE FROM pf_release_private.catalog_rows WHERE batch='PF-MBA-CATALOG-REVIEW-1';\nROLLBACK; -- local review never commits by default\n"
(H/'sql/CATALOG_INVERSE_REVIEW_ONLY.sql').write_text(inv)
