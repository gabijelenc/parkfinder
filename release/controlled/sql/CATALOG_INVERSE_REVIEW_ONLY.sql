-- REVIEW ONLY. No hosted execution authorized. This envelope cannot run in cloud.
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
DO $locks$ DECLARE r record; BEGIN
 FOR r IN WITH RECURSIVE all_rel(oid) AS(SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') UNION SELECT fk.conrelid FROM pg_constraint fk JOIN all_rel a ON a.oid=fk.confrelid WHERE fk.contype='f') SELECT oid::regclass t FROM all_rel ORDER BY oid LOOP EXECUTE format('LOCK TABLE %s IN ACCESS EXCLUSIVE MODE',r.t); END LOOP;
 IF EXISTS(SELECT FROM pg_trigger WHERE NOT tgisinternal AND (tgtype & 8)<>0 AND tgrelid IN(SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public')) THEN RAISE EXCEPTION 'DELETE_TRIGGER_REQUIRES_REVIEW'; END IF;
END $locks$;
DO $$ BEGIN IF EXISTS(SELECT FROM pf_release_private.catalog_rows m LEFT JOIN public.parking_facilities p ON p.id=(m.row_key->>'id')::uuid WHERE m.batch='PF-MBA-CATALOG-REVIEW-1' AND m.table_name='parking_facilities' AND (p IS NULL OR to_jsonb(p) IS DISTINCT FROM m.row_data)) THEN RAISE EXCEPTION 'OWNED_ROW_DRIFT:parking_facilities'; END IF; END $$;
DO $$ BEGIN IF EXISTS(SELECT FROM pf_release_private.catalog_rows m LEFT JOIN public.parking_amenities p ON p.facility_id=(m.row_key->>'facility_id')::uuid AND p.amenity::text=m.row_key->>'amenity' WHERE m.batch='PF-MBA-CATALOG-REVIEW-1' AND m.table_name='parking_amenities' AND (p IS NULL OR to_jsonb(p) IS DISTINCT FROM m.row_data)) THEN RAISE EXCEPTION 'OWNED_ROW_DRIFT:parking_amenities'; END IF; END $$;
DO $$ BEGIN IF EXISTS(SELECT FROM pf_release_private.catalog_rows m LEFT JOIN public.operating_hours p ON p.id=(m.row_key->>'id')::uuid WHERE m.batch='PF-MBA-CATALOG-REVIEW-1' AND m.table_name='operating_hours' AND (p IS NULL OR to_jsonb(p) IS DISTINCT FROM m.row_data)) THEN RAISE EXCEPTION 'OWNED_ROW_DRIFT:operating_hours'; END IF; END $$;
DO $$ BEGIN IF EXISTS(SELECT FROM pf_release_private.catalog_rows m LEFT JOIN public.facility_vehicle_types p ON p.facility_id=(m.row_key->>'facility_id')::uuid AND p.vehicle_type::text=m.row_key->>'vehicle_type' WHERE m.batch='PF-MBA-CATALOG-REVIEW-1' AND m.table_name='facility_vehicle_types' AND (p IS NULL OR to_jsonb(p) IS DISTINCT FROM m.row_data)) THEN RAISE EXCEPTION 'OWNED_ROW_DRIFT:facility_vehicle_types'; END IF; END $$;
DO $$ BEGIN IF EXISTS(SELECT FROM pf_release_private.catalog_rows m LEFT JOIN public.parking_spaces p ON p.id=(m.row_key->>'id')::uuid WHERE m.batch='PF-MBA-CATALOG-REVIEW-1' AND m.table_name='parking_spaces' AND (p IS NULL OR to_jsonb(p) IS DISTINCT FROM m.row_data)) THEN RAISE EXCEPTION 'OWNED_ROW_DRIFT:parking_spaces'; END IF; END $$;
DO $dependencies$ DECLARE fk record; n bigint; parent_name text; child_name text; BEGIN
 FOR fk IN SELECT c.conname,c.conrelid::regclass child,c.confrelid::regclass parent,(SELECT string_agg(format('ch.%I=pa.%I',a.attname,b.attname),' AND ' ORDER BY k.ord) FROM unnest(c.conkey,c.confkey) WITH ORDINALITY k(ca,pa,ord) JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.ca JOIN pg_attribute b ON b.attrelid=c.confrelid AND b.attnum=k.pa) joins FROM pg_constraint c WHERE c.contype='f' AND c.confrelid IN(SELECT format('public.%I',table_name)::regclass FROM pf_release_private.catalog_rows WHERE batch='PF-MBA-CATALOG-REVIEW-1') LOOP
  parent_name:=replace(fk.parent::text,'public.',''); child_name:=replace(fk.child::text,'public.','');
  EXECUTE format('SELECT count(*) FROM %s ch JOIN %s pa ON %s JOIN pf_release_private.catalog_rows m ON m.batch=''PF-MBA-CATALOG-REVIEW-1'' AND m.table_name=%L AND m.row_data=to_jsonb(pa) WHERE NOT EXISTS(SELECT FROM pf_release_private.catalog_rows own WHERE own.batch=''PF-MBA-CATALOG-REVIEW-1'' AND own.table_name=%L AND own.row_data=to_jsonb(ch))',fk.child,fk.parent,fk.joins,parent_name,child_name) INTO n;
  IF n>0 THEN RAISE EXCEPTION 'POSTERIOR_DEPENDENCY:%:%',fk.conname,n; END IF;
 END LOOP;
 IF EXISTS(SELECT FROM public.audit_logs a JOIN pf_release_private.catalog_rows m ON m.row_key->>'id'=a.entity_id::text WHERE m.batch='PF-MBA-CATALOG-REVIEW-1') THEN RAISE EXCEPTION 'POSTERIOR_AUDIT_REQUIRES_REPAIR_FORWARD'; END IF;
END $dependencies$;
DELETE FROM public.parking_spaces p USING pf_release_private.catalog_rows m WHERE m.batch='PF-MBA-CATALOG-REVIEW-1' AND m.table_name='parking_spaces' AND p.id=(m.row_key->>'id')::uuid AND to_jsonb(p)=m.row_data;
DELETE FROM public.facility_vehicle_types p USING pf_release_private.catalog_rows m WHERE m.batch='PF-MBA-CATALOG-REVIEW-1' AND m.table_name='facility_vehicle_types' AND p.facility_id=(m.row_key->>'facility_id')::uuid AND p.vehicle_type::text=m.row_key->>'vehicle_type' AND to_jsonb(p)=m.row_data;
DELETE FROM public.operating_hours p USING pf_release_private.catalog_rows m WHERE m.batch='PF-MBA-CATALOG-REVIEW-1' AND m.table_name='operating_hours' AND p.id=(m.row_key->>'id')::uuid AND to_jsonb(p)=m.row_data;
DELETE FROM public.parking_amenities p USING pf_release_private.catalog_rows m WHERE m.batch='PF-MBA-CATALOG-REVIEW-1' AND m.table_name='parking_amenities' AND p.facility_id=(m.row_key->>'facility_id')::uuid AND p.amenity::text=m.row_key->>'amenity' AND to_jsonb(p)=m.row_data;
DELETE FROM public.parking_facilities p USING pf_release_private.catalog_rows m WHERE m.batch='PF-MBA-CATALOG-REVIEW-1' AND m.table_name='parking_facilities' AND p.id=(m.row_key->>'id')::uuid AND to_jsonb(p)=m.row_data;
DELETE FROM pf_release_private.catalog_rows WHERE batch='PF-MBA-CATALOG-REVIEW-1';
ROLLBACK; -- local review never commits by default
