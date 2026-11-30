-- Synthetic fixed-date occupancy, separate from catalog. No INSERT/UPDATE on auth.users.
BEGIN;
SELECT pf_consolidation.assert_lab(); SET LOCAL jit=off;
SELECT pg_advisory_xact_lock(hashtext('pf-s02c2-occupancy-v1'));
LOCK TABLE public.vehicles,public.bookings,public.payments,public.booking_events,public.payment_events,public.audit_logs IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE pf_consolidation.inserted_records IN SHARE ROW EXCLUSIVE MODE;
SELECT EXISTS(SELECT FROM pf_consolidation.inserted_records WHERE batch='caba-occupancy-v1') AS occupancy_replay \gset
\if :occupancy_replay
DO $$ DECLARE t text; n bigint; BEGIN
 FOR t IN SELECT unnest(ARRAY['vehicles','bookings','payments','booking_events','payment_events','audit_logs']) LOOP
 SELECT count(*) INTO n FROM pf_consolidation.inserted_records WHERE batch='caba-occupancy-v1' AND table_name=t;
 IF n<>2262 THEN RAISE EXCEPTION 'OCCUPANCY_MANIFEST_INCOMPLETE:%',t; END IF;
 EXECUTE format('SELECT count(*) FROM pf_consolidation.inserted_records m LEFT JOIN public.%I p ON p.id=(m.row_key->>''id'')::uuid WHERE m.batch=''caba-occupancy-v1'' AND m.table_name=%L AND p.id IS NULL',t,t) INTO n;
 IF n<>0 THEN RAISE EXCEPTION 'OCCUPANCY_LEDGER_MISSING:%',t; END IF;
 END LOOP;
 IF EXISTS (SELECT FROM pf_consolidation.inserted_records m JOIN bookings b ON b.id=(m.row_key->>'id')::uuid WHERE m.batch='caba-occupancy-v1' AND m.table_name='bookings' AND (to_jsonb(b)->'user_id' IS DISTINCT FROM m.row_data->'user_id' OR to_jsonb(b)->'facility_id' IS DISTINCT FROM m.row_data->'facility_id' OR to_jsonb(b)->'space_id' IS DISTINCT FROM m.row_data->'space_id' OR to_jsonb(b)->'vehicle_id' IS DISTINCT FROM m.row_data->'vehicle_id' OR to_jsonb(b)->'starts_at' IS DISTINCT FROM m.row_data->'starts_at')) THEN RAISE EXCEPTION 'OCCUPANCY_IMMUTABLE_RELATIONSHIP_DRIFT'; END IF;
 IF EXISTS (SELECT FROM pf_consolidation.inserted_records m JOIN payments p ON p.id=(m.row_key->>'id')::uuid WHERE m.batch='caba-occupancy-v1' AND m.table_name='payments' AND (to_jsonb(p)->'booking_id' IS DISTINCT FROM m.row_data->'booking_id' OR p.provider_reference IS NOT NULL OR NOT p.is_test OR p.provider<>'pay_at_garage')) THEN RAISE EXCEPTION 'OCCUPANCY_PAYMENT_DRIFT'; END IF;
IF EXISTS (SELECT FROM pf_consolidation.inserted_records m JOIN payments p ON p.id=(m.row_key->>'id')::uuid JOIN bookings b ON b.id=p.booking_id WHERE m.batch='caba-occupancy-v1' AND m.table_name='payments' AND (p.amount<>b.total_amount OR p.currency<>b.currency)) THEN RAISE EXCEPTION 'OCCUPANCY_FINANCIAL_MISMATCH'; END IF;
END $$;
SELECT 'OCCUPANCY_REPLAY_ZERO_WRITES';
\else
\ir catalog_staging_local.sql
DO $$ BEGIN
 IF NOT EXISTS (SELECT FROM auth.users u JOIN profiles p ON p.id=u.id JOIN user_roles r ON r.user_id=p.id CROSS JOIN _caba_meta d WHERE u.id=(d.body->>'owner_id')::uuid AND u.email=d.body->>'owner_email' AND u.email_confirmed_at IS NOT NULL AND r.role='driver') THEN RAISE EXCEPTION 'SUPPORTED_AUTH_OWNER_REQUIRED'; END IF;
 IF EXISTS (SELECT FROM user_roles r CROSS JOIN _caba_meta d WHERE r.user_id=(d.body->>'owner_id')::uuid AND r.role<>'driver') THEN RAISE EXCEPTION 'OCCUPANCY_OWNER_ROLE_NOT_MINIMUM'; END IF;
END $$;
CREATE TEMP TABLE _expected_vehicles (LIKE public.vehicles INCLUDING DEFAULTS INCLUDING INDEXES) ON COMMIT DROP;
CREATE TEMP TABLE _expected_bookings (LIKE public.bookings INCLUDING DEFAULTS INCLUDING INDEXES) ON COMMIT DROP;
CREATE TEMP TABLE _expected_payments (LIKE public.payments INCLUDING DEFAULTS INCLUDING INDEXES) ON COMMIT DROP;
CREATE TEMP TABLE _expected_booking_events (LIKE public.booking_events INCLUDING DEFAULTS INCLUDING INDEXES) ON COMMIT DROP;
CREATE TEMP TABLE _expected_payment_events (LIKE public.payment_events INCLUDING DEFAULTS INCLUDING INDEXES) ON COMMIT DROP;
CREATE TEMP TABLE _expected_audit_logs (LIKE public.audit_logs INCLUDING DEFAULTS INCLUDING INDEXES) ON COMMIT DROP;
INSERT INTO _expected_vehicles(id,user_id,plate,make,model,vehicle_type,height_m,is_default,created_at)
SELECT s.vehicle_id,(d.body->>'owner_id')::uuid,s.plate,'Synthetic','Occupancy fixture','car',1.45,false,(d.body->>'created_at')::timestamptz
FROM _caba_s s CROSS JOIN _caba_meta d WHERE s.occupied;
-- Quotes at the actual insertion time use existing SQL pricing. Freeze them once; reruns never update history.
CREATE TEMP TABLE _caba_quotes ON COMMIT DROP AS
SELECT f.id, public.pf_calculate_quote_internal(f.id,(d.body->>'anchor')::timestamptz,(d.body->>'end')::timestamptz,'car',NULL)
 || jsonb_build_object('seedProvenance','synthetic_caba_demo_60_v1','fixtureImport',true) AS quote
FROM _caba_f f CROSS JOIN _caba_meta d;
ANALYZE _caba_quotes;
INSERT INTO _expected_bookings(id,user_id,facility_id,space_id,vehicle_id,vehicle_snapshot,starts_at,ends_at,status,
 total_amount,currency,quote_snapshot,hold_expires_at,booking_code,payment_method,created_at,updated_at)
SELECT s.booking_id,(d.body->>'owner_id')::uuid,s.facility_id,s.id,s.vehicle_id,
 jsonb_build_object('plate',s.plate,'make','Synthetic','model','Occupancy fixture','vehicle_type','car','height_m',1.45),
 (d.body->>'anchor')::timestamptz,(d.body->>'end')::timestamptz,'confirmed',(q.quote->>'totalArs')::numeric,'ARS',q.quote,NULL,
 s.booking_code,'pay_at_garage',(d.body->>'created_at')::timestamptz,(d.body->>'created_at')::timestamptz
FROM _caba_s s JOIN _caba_quotes q ON q.id=s.facility_id CROSS JOIN _caba_meta d WHERE s.occupied;
INSERT INTO _expected_payments(id,booking_id,provider,idempotency_key,amount,currency,status,is_test,metadata,created_at,updated_at)
SELECT s.payment_id,b.id,'pay_at_garage',s.payment_id,b.total_amount,'ARS','pending',true,
 '{"synthetic":true,"dataset":"caba-demo-60-v1","fixtureImport":true}'::jsonb,
 (d.body->>'created_at')::timestamptz,(d.body->>'created_at')::timestamptz
FROM _caba_s s JOIN _expected_bookings b ON b.id=s.booking_id CROSS JOIN _caba_meta d WHERE s.occupied;
INSERT INTO _expected_booking_events(id,booking_id,actor_id,event_type,details,created_at)
SELECT s.booking_event_id,s.booking_id,NULL,'synthetic_fixture_import',
 '{"dataset":"caba-demo-60-v1","synthetic":true,"notRpcConfirmation":true}'::jsonb,(d.body->>'created_at')::timestamptz
FROM _caba_s s CROSS JOIN _caba_meta d WHERE s.occupied;
INSERT INTO _expected_payment_events(id,payment_id,event_type,created_at)
SELECT s.payment_event_id,s.payment_id,'synthetic_fixture_import',(d.body->>'created_at')::timestamptz
FROM _caba_s s CROSS JOIN _caba_meta d WHERE s.occupied;
INSERT INTO _expected_audit_logs(id,actor_id,action,entity_type,entity_id,details,created_at)
SELECT s.audit_id,NULL,'dataset.synthetic_fixture_import','booking',s.booking_id,
 '{"dataset":"caba-demo-60-v1","synthetic":true,"externalPayment":false}'::jsonb,(d.body->>'created_at')::timestamptz
FROM _caba_s s CROSS JOIN _caba_meta d WHERE s.occupied;
DO $$ BEGIN IF EXISTS(SELECT FROM public.vehicles p JOIN _expected_vehicles e ON (p.id=e.id OR (p.user_id=e.user_id AND p.plate=e.plate))) THEN RAISE EXCEPTION 'OCCUPANCY_KEY_COLLISION:vehicles'; END IF; END $$;
DO $$ BEGIN IF EXISTS(SELECT FROM public.bookings p JOIN _expected_bookings e ON (p.id=e.id OR p.booking_code=e.booking_code)) THEN RAISE EXCEPTION 'OCCUPANCY_KEY_COLLISION:bookings'; END IF; END $$;
DO $$ BEGIN IF EXISTS(SELECT FROM public.payments p JOIN _expected_payments e ON (p.id=e.id OR p.idempotency_key=e.idempotency_key)) THEN RAISE EXCEPTION 'OCCUPANCY_KEY_COLLISION:payments'; END IF; END $$;
DO $$ BEGIN IF EXISTS(SELECT FROM public.booking_events p JOIN _expected_booking_events e ON (p.id=e.id)) THEN RAISE EXCEPTION 'OCCUPANCY_KEY_COLLISION:booking_events'; END IF; END $$;
DO $$ BEGIN IF EXISTS(SELECT FROM public.payment_events p JOIN _expected_payment_events e ON (p.id=e.id)) THEN RAISE EXCEPTION 'OCCUPANCY_KEY_COLLISION:payment_events'; END IF; END $$;
DO $$ BEGIN IF EXISTS(SELECT FROM public.audit_logs p JOIN _expected_audit_logs e ON (p.id=e.id)) THEN RAISE EXCEPTION 'OCCUPANCY_KEY_COLLISION:audit_logs'; END IF; END $$;
WITH added AS (INSERT INTO public.vehicles SELECT * FROM _expected_vehicles RETURNING *), recorded AS (INSERT INTO pf_consolidation.inserted_records SELECT 'caba-occupancy-v1','vehicles',jsonb_build_object('id',p.id),to_jsonb(p) FROM added p RETURNING *) SELECT jsonb_build_object('table','vehicles','inserted',count(*)) FROM recorded;
WITH added AS (INSERT INTO public.bookings SELECT * FROM _expected_bookings RETURNING *), recorded AS (INSERT INTO pf_consolidation.inserted_records SELECT 'caba-occupancy-v1','bookings',jsonb_build_object('id',p.id),to_jsonb(p) FROM added p RETURNING *) SELECT jsonb_build_object('table','bookings','inserted',count(*)) FROM recorded;
WITH added AS (INSERT INTO public.payments SELECT * FROM _expected_payments RETURNING *), recorded AS (INSERT INTO pf_consolidation.inserted_records SELECT 'caba-occupancy-v1','payments',jsonb_build_object('id',p.id),to_jsonb(p) FROM added p RETURNING *) SELECT jsonb_build_object('table','payments','inserted',count(*)) FROM recorded;
WITH added AS (INSERT INTO public.booking_events SELECT * FROM _expected_booking_events RETURNING *), recorded AS (INSERT INTO pf_consolidation.inserted_records SELECT 'caba-occupancy-v1','booking_events',jsonb_build_object('id',p.id),to_jsonb(p) FROM added p RETURNING *) SELECT jsonb_build_object('table','booking_events','inserted',count(*)) FROM recorded;
WITH added AS (INSERT INTO public.payment_events SELECT * FROM _expected_payment_events RETURNING *), recorded AS (INSERT INTO pf_consolidation.inserted_records SELECT 'caba-occupancy-v1','payment_events',jsonb_build_object('id',p.id),to_jsonb(p) FROM added p RETURNING *) SELECT jsonb_build_object('table','payment_events','inserted',count(*)) FROM recorded;
WITH added AS (INSERT INTO public.audit_logs SELECT * FROM _expected_audit_logs RETURNING *), recorded AS (INSERT INTO pf_consolidation.inserted_records SELECT 'caba-occupancy-v1','audit_logs',jsonb_build_object('id',p.id),to_jsonb(p) FROM added p RETURNING *) SELECT jsonb_build_object('table','audit_logs','inserted',count(*)) FROM recorded;
\endif
SELECT jsonb_build_object('public_inserts',coalesce(sum(n_tup_ins),0),'public_updates',coalesce(sum(n_tup_upd),0),'public_deletes',coalesce(sum(n_tup_del),0)) FROM pg_stat_xact_user_tables WHERE schemaname='public';
COMMIT;
