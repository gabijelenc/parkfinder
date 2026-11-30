-- Generated envelope; original dataset and original seed guard remain unchanged.
BEGIN;
SELECT pf_consolidation.assert_lab();
SET LOCAL jit=off;
SELECT pg_advisory_xact_lock(hashtext('pf-s02c2-catalog-v1'));
LOCK TABLE public.parking_facilities,public.parking_spaces,public.operating_hours,public.parking_amenities,public.facility_vehicle_types IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE pf_consolidation.inserted_records IN SHARE ROW EXCLUSIVE MODE;
\ir catalog_staging_local.sql
DO $$ BEGIN
 IF EXISTS (SELECT FROM public.parking_facilities p JOIN _expected_parking_facilities e ON (p.id=e.id OR p.slug=e.slug) WHERE to_jsonb(p) IS DISTINCT FROM to_jsonb(e)) THEN
 RAISE EXCEPTION 'CATALOG_COLLISION:parking_facilities'; END IF;
 IF EXISTS (SELECT FROM pf_consolidation.inserted_records m LEFT JOIN public.parking_facilities p ON p.id=(m.row_key->>'id')::uuid
 WHERE m.batch='caba-catalog-v1' AND m.table_name='parking_facilities' AND (p IS NULL OR to_jsonb(p) IS DISTINCT FROM m.row_data)) THEN
 RAISE EXCEPTION 'OWNED_CATALOG_DRIFT:parking_facilities'; END IF;
END $$;
DO $$ BEGIN
 IF EXISTS (SELECT FROM public.parking_amenities p JOIN _expected_parking_amenities e ON (p.facility_id=e.facility_id AND p.amenity=e.amenity) WHERE to_jsonb(p) IS DISTINCT FROM to_jsonb(e)) THEN
 RAISE EXCEPTION 'CATALOG_COLLISION:parking_amenities'; END IF;
 IF EXISTS (SELECT FROM pf_consolidation.inserted_records m LEFT JOIN public.parking_amenities p ON p.facility_id=(m.row_key->>'facility_id')::uuid AND p.amenity=(m.row_key->>'amenity')
 WHERE m.batch='caba-catalog-v1' AND m.table_name='parking_amenities' AND (p IS NULL OR to_jsonb(p) IS DISTINCT FROM m.row_data)) THEN
 RAISE EXCEPTION 'OWNED_CATALOG_DRIFT:parking_amenities'; END IF;
END $$;
DO $$ BEGIN
 IF EXISTS (SELECT FROM public.operating_hours p JOIN _expected_operating_hours e ON (p.id=e.id OR (p.facility_id=e.facility_id AND p.day_of_week=e.day_of_week)) WHERE to_jsonb(p) IS DISTINCT FROM to_jsonb(e)) THEN
 RAISE EXCEPTION 'CATALOG_COLLISION:operating_hours'; END IF;
 IF EXISTS (SELECT FROM pf_consolidation.inserted_records m LEFT JOIN public.operating_hours p ON p.id=(m.row_key->>'id')::uuid
 WHERE m.batch='caba-catalog-v1' AND m.table_name='operating_hours' AND (p IS NULL OR to_jsonb(p) IS DISTINCT FROM m.row_data)) THEN
 RAISE EXCEPTION 'OWNED_CATALOG_DRIFT:operating_hours'; END IF;
END $$;
DO $$ BEGIN
 IF EXISTS (SELECT FROM public.facility_vehicle_types p JOIN _expected_facility_vehicle_types e ON (p.facility_id=e.facility_id AND p.vehicle_type=e.vehicle_type) WHERE to_jsonb(p) IS DISTINCT FROM to_jsonb(e)) THEN
 RAISE EXCEPTION 'CATALOG_COLLISION:facility_vehicle_types'; END IF;
 IF EXISTS (SELECT FROM pf_consolidation.inserted_records m LEFT JOIN public.facility_vehicle_types p ON p.facility_id=(m.row_key->>'facility_id')::uuid AND p.vehicle_type=(m.row_key->>'vehicle_type')
 WHERE m.batch='caba-catalog-v1' AND m.table_name='facility_vehicle_types' AND (p IS NULL OR to_jsonb(p) IS DISTINCT FROM m.row_data)) THEN
 RAISE EXCEPTION 'OWNED_CATALOG_DRIFT:facility_vehicle_types'; END IF;
END $$;
DO $$ BEGIN
 IF EXISTS (SELECT FROM public.parking_spaces p JOIN _expected_parking_spaces e ON (p.id=e.id OR (p.facility_id=e.facility_id AND p.label=e.label)) WHERE to_jsonb(p) IS DISTINCT FROM to_jsonb(e)) THEN
 RAISE EXCEPTION 'CATALOG_COLLISION:parking_spaces'; END IF;
 IF EXISTS (SELECT FROM pf_consolidation.inserted_records m LEFT JOIN public.parking_spaces p ON p.id=(m.row_key->>'id')::uuid
 WHERE m.batch='caba-catalog-v1' AND m.table_name='parking_spaces' AND (p IS NULL OR to_jsonb(p) IS DISTINCT FROM m.row_data)) THEN
 RAISE EXCEPTION 'OWNED_CATALOG_DRIFT:parking_spaces'; END IF;
END $$;
WITH added AS (INSERT INTO public.parking_facilities SELECT e.* FROM _expected_parking_facilities e WHERE NOT EXISTS (SELECT FROM public.parking_facilities p WHERE p.id=e.id) RETURNING *), recorded AS (
 INSERT INTO pf_consolidation.inserted_records SELECT 'caba-catalog-v1','parking_facilities',jsonb_build_object('id',p.id),to_jsonb(p) FROM added p RETURNING *) SELECT jsonb_build_object('table','parking_facilities','inserted',count(*)) FROM recorded;
WITH added AS (INSERT INTO public.parking_amenities SELECT e.* FROM _expected_parking_amenities e WHERE NOT EXISTS (SELECT FROM public.parking_amenities p WHERE p.facility_id=e.facility_id AND p.amenity=e.amenity) RETURNING *), recorded AS (
 INSERT INTO pf_consolidation.inserted_records SELECT 'caba-catalog-v1','parking_amenities',jsonb_build_object('facility_id',p.facility_id,'amenity',p.amenity),to_jsonb(p) FROM added p RETURNING *) SELECT jsonb_build_object('table','parking_amenities','inserted',count(*)) FROM recorded;
WITH added AS (INSERT INTO public.operating_hours SELECT e.* FROM _expected_operating_hours e WHERE NOT EXISTS (SELECT FROM public.operating_hours p WHERE p.id=e.id) RETURNING *), recorded AS (
 INSERT INTO pf_consolidation.inserted_records SELECT 'caba-catalog-v1','operating_hours',jsonb_build_object('id',p.id),to_jsonb(p) FROM added p RETURNING *) SELECT jsonb_build_object('table','operating_hours','inserted',count(*)) FROM recorded;
WITH added AS (INSERT INTO public.facility_vehicle_types SELECT e.* FROM _expected_facility_vehicle_types e WHERE NOT EXISTS (SELECT FROM public.facility_vehicle_types p WHERE p.facility_id=e.facility_id AND p.vehicle_type=e.vehicle_type) RETURNING *), recorded AS (
 INSERT INTO pf_consolidation.inserted_records SELECT 'caba-catalog-v1','facility_vehicle_types',jsonb_build_object('facility_id',p.facility_id,'vehicle_type',p.vehicle_type),to_jsonb(p) FROM added p RETURNING *) SELECT jsonb_build_object('table','facility_vehicle_types','inserted',count(*)) FROM recorded;
WITH added AS (INSERT INTO public.parking_spaces SELECT e.* FROM _expected_parking_spaces e WHERE NOT EXISTS (SELECT FROM public.parking_spaces p WHERE p.id=e.id) RETURNING *), recorded AS (
 INSERT INTO pf_consolidation.inserted_records SELECT 'caba-catalog-v1','parking_spaces',jsonb_build_object('id',p.id),to_jsonb(p) FROM added p RETURNING *) SELECT jsonb_build_object('table','parking_spaces','inserted',count(*)) FROM recorded;
SELECT jsonb_build_object('public_inserts',coalesce(sum(n_tup_ins),0),'public_updates',coalesce(sum(n_tup_upd),0),'public_deletes',coalesce(sum(n_tup_del),0)) FROM pg_stat_xact_user_tables WHERE schemaname='public';
COMMIT;
