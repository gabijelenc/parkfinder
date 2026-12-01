-- Generated envelope; original dataset and original seed guard remain unchanged.
BEGIN;
SELECT pf_consolidation.assert_lab();
SET LOCAL jit=off;
SELECT pg_advisory_xact_lock(hashtext('pf-s02c2-catalog-v1'));
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='60s';
DO $locks$ DECLARE r record; BEGIN
 FOR r IN SELECT n.nspname,c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE c.relkind IN ('r','p') AND (n.nspname='public' OR c.oid IN (WITH RECURSIVE deps(id) AS (SELECT oid FROM pg_class WHERE relnamespace='public'::regnamespace UNION SELECT fk.conrelid FROM pg_constraint fk JOIN deps d ON d.id=fk.confrelid WHERE fk.contype='f') SELECT id FROM deps)) ORDER BY n.nspname,c.relname LOOP
 EXECUTE format('LOCK TABLE %I.%I IN ACCESS EXCLUSIVE MODE',r.nspname,r.relname);
 END LOOP;
 IF EXISTS(SELECT FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE c.relnamespace='public'::regnamespace AND NOT t.tgisinternal AND (t.tgtype & 8)<>0) THEN RAISE EXCEPTION 'UNREVIEWED_DELETE_TRIGGER'; END IF;
END $locks$;

LOCK TABLE pf_consolidation.inserted_records IN SHARE ROW EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS(SELECT FROM public.audit_logs a JOIN pf_consolidation.inserted_records m ON m.batch='caba-occupancy-v1' AND m.table_name IN ('bookings','parking_facilities') AND a.entity_id=(m.row_key->>'id')::uuid
 WHERE NOT EXISTS(SELECT FROM pf_consolidation.inserted_records own WHERE own.batch='caba-occupancy-v1' AND own.table_name='audit_logs' AND own.row_key=jsonb_build_object('id',a.id))) THEN RAISE EXCEPTION 'ROLLBACK_POSTERIOR_AUDIT'; END IF;
 END $$;
DO $guard$ DECLARE t text; n bigint; fk record; key_sql text; parent_key text; child_key text; BEGIN
 FOR t IN SELECT DISTINCT table_name FROM pf_consolidation.inserted_records WHERE batch='caba-occupancy-v1' ORDER BY table_name LOOP
 SELECT string_agg(format('p.%I=(m.row_key->>%L)::%s',a.attname,a.attname,format_type(a.atttypid,a.atttypmod)),' AND ' ORDER BY a.attnum) INTO key_sql
 FROM pg_index i JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=ANY(i.indkey) WHERE i.indrelid=format('public.%I',t)::regclass AND i.indisprimary;
 IF key_sql IS NULL THEN RAISE EXCEPTION 'MANIFEST_PRIMARY_KEY_REQUIRED:%',t; END IF;
 EXECUTE format('SELECT count(*) FROM pf_consolidation.inserted_records m LEFT JOIN public.%I p ON %s WHERE m.batch=''caba-occupancy-v1'' AND m.table_name=%L AND (p IS NULL OR to_jsonb(p) IS DISTINCT FROM m.row_data)',t,key_sql,t) INTO n;
 IF n<>0 THEN RAISE EXCEPTION 'ROLLBACK_OWNED_ROW_CHANGED_OR_MISSING:%',t; END IF;
 END LOOP;
 FOR fk IN SELECT c.oid,c.conname,c.conrelid::regclass AS child,c.confrelid::regclass AS parent,
 (SELECT string_agg(format('ch.%I=pa.%I',a.attname,b.attname),' AND ' ORDER BY k.ord) FROM unnest(c.conkey,c.confkey) WITH ORDINALITY k(ca,pa,ord) JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.ca JOIN pg_attribute b ON b.attrelid=c.confrelid AND b.attnum=k.pa) AS joins
 FROM pg_constraint c WHERE c.contype='f' AND c.confrelid IN (SELECT format('public.%I',table_name)::regclass FROM pf_consolidation.inserted_records WHERE batch='caba-occupancy-v1') ORDER BY c.conname LOOP
 SELECT 'jsonb_build_object('||string_agg(format('%L,pa.%I',a.attname,a.attname),',' ORDER BY a.attnum)||')' INTO parent_key FROM pg_index i JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=ANY(i.indkey) WHERE i.indrelid=fk.parent AND i.indisprimary;
 SELECT 'jsonb_build_object('||string_agg(format('%L,ch.%I',a.attname,a.attname),',' ORDER BY a.attnum)||')' INTO child_key FROM pg_index i JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=ANY(i.indkey) WHERE i.indrelid=fk.child AND i.indisprimary;
 child_key:=coalesce(child_key,'NULL::jsonb');
 EXECUTE format('SELECT count(*) FROM %s ch JOIN %s pa ON %s JOIN pf_consolidation.inserted_records m ON m.batch=''caba-occupancy-v1'' AND m.table_name=%L AND m.row_key=%s WHERE NOT EXISTS (SELECT FROM pf_consolidation.inserted_records own WHERE own.batch=''caba-occupancy-v1'' AND own.table_name=%L AND own.row_key=%s)',fk.child,fk.parent,fk.joins,replace(fk.parent::text,'public.',''),parent_key,replace(fk.child::text,'public.',''),child_key) INTO n;
 IF n<>0 THEN RAISE EXCEPTION 'ROLLBACK_DEPENDENCIES:%:%',fk.conname,n; END IF;
 END LOOP;
END $guard$;

DELETE FROM public.audit_logs p USING pf_consolidation.inserted_records m WHERE m.batch='caba-occupancy-v1' AND m.table_name='audit_logs' AND to_jsonb(p)=m.row_data;
DELETE FROM public.payment_events p USING pf_consolidation.inserted_records m WHERE m.batch='caba-occupancy-v1' AND m.table_name='payment_events' AND to_jsonb(p)=m.row_data;
DELETE FROM public.booking_events p USING pf_consolidation.inserted_records m WHERE m.batch='caba-occupancy-v1' AND m.table_name='booking_events' AND to_jsonb(p)=m.row_data;
DELETE FROM public.payments p USING pf_consolidation.inserted_records m WHERE m.batch='caba-occupancy-v1' AND m.table_name='payments' AND to_jsonb(p)=m.row_data;
DELETE FROM public.bookings p USING pf_consolidation.inserted_records m WHERE m.batch='caba-occupancy-v1' AND m.table_name='bookings' AND to_jsonb(p)=m.row_data;
DELETE FROM public.vehicles p USING pf_consolidation.inserted_records m WHERE m.batch='caba-occupancy-v1' AND m.table_name='vehicles' AND to_jsonb(p)=m.row_data;
DELETE FROM pf_consolidation.inserted_records WHERE batch='caba-occupancy-v1';
COMMIT;
