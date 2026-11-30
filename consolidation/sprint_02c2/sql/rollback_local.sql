-- Generated envelope; original dataset and original seed guard remain unchanged.
BEGIN;
SELECT pf_consolidation.assert_lab();
SET LOCAL jit=off;
SELECT pg_advisory_xact_lock(hashtext('pf-s02c2-catalog-v1'));
LOCK TABLE public.parking_facilities,public.parking_spaces,public.operating_hours,public.parking_amenities,public.facility_vehicle_types IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE pf_consolidation.inserted_records IN SHARE ROW EXCLUSIVE MODE;
DO $guard$ DECLARE t text; n bigint; fk record; join_sql text; BEGIN
 FOR t IN SELECT DISTINCT table_name FROM pf_consolidation.inserted_records WHERE batch='caba-catalog-v1' LOOP
 EXECUTE format('SELECT count(*) FROM pf_consolidation.inserted_records m LEFT JOIN public.%I p ON to_jsonb(p)=m.row_data WHERE m.batch=''caba-catalog-v1'' AND m.table_name=%L AND p IS NULL',t,t) INTO n;
 IF n<>0 THEN RAISE EXCEPTION 'ROLLBACK_OWNED_ROW_CHANGED_OR_MISSING:%',t; END IF;
 END LOOP;
 FOR fk IN SELECT c.oid,c.conname,c.conrelid::regclass AS child,c.confrelid::regclass AS parent,
 (SELECT string_agg(format('ch.%I=pa.%I',a.attname,b.attname),' AND ' ORDER BY k.ord) FROM unnest(c.conkey,c.confkey) WITH ORDINALITY k(ca,pa,ord) JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.ca JOIN pg_attribute b ON b.attrelid=c.confrelid AND b.attnum=k.pa) AS joins
 FROM pg_constraint c WHERE c.contype='f' AND c.confrelid IN (SELECT format('public.%I',table_name)::regclass FROM pf_consolidation.inserted_records WHERE batch='caba-catalog-v1') LOOP
 EXECUTE format('SELECT count(*) FROM %s ch JOIN %s pa ON %s JOIN pf_consolidation.inserted_records m ON m.batch=''caba-catalog-v1'' AND m.table_name=%L AND m.row_data=to_jsonb(pa) WHERE NOT EXISTS (SELECT FROM pf_consolidation.inserted_records own WHERE own.batch=''caba-catalog-v1'' AND own.table_name=%L AND md5(own.row_data::text)=md5(to_jsonb(ch)::text) AND own.row_data=to_jsonb(ch))',fk.child,fk.parent,fk.joins,replace(fk.parent::text,'public.',''),replace(fk.child::text,'public.','')) INTO n;
 IF n<>0 THEN RAISE EXCEPTION 'ROLLBACK_DEPENDENCIES:%:%',fk.conname,n; END IF;
 END LOOP;
 END $guard$;
DELETE FROM public.parking_spaces p USING pf_consolidation.inserted_records m WHERE m.batch='caba-catalog-v1' AND m.table_name='parking_spaces' AND to_jsonb(p)=m.row_data;
DELETE FROM public.facility_vehicle_types p USING pf_consolidation.inserted_records m WHERE m.batch='caba-catalog-v1' AND m.table_name='facility_vehicle_types' AND to_jsonb(p)=m.row_data;
DELETE FROM public.operating_hours p USING pf_consolidation.inserted_records m WHERE m.batch='caba-catalog-v1' AND m.table_name='operating_hours' AND to_jsonb(p)=m.row_data;
DELETE FROM public.parking_amenities p USING pf_consolidation.inserted_records m WHERE m.batch='caba-catalog-v1' AND m.table_name='parking_amenities' AND to_jsonb(p)=m.row_data;
DELETE FROM public.parking_facilities p USING pf_consolidation.inserted_records m WHERE m.batch='caba-catalog-v1' AND m.table_name='parking_facilities' AND to_jsonb(p)=m.row_data;
DELETE FROM pf_consolidation.inserted_records WHERE batch='caba-catalog-v1';
COMMIT;
