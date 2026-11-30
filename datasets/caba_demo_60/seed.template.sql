-- Synthetic CABA dataset v1. DATA ONLY; no DDL in persistent schemas, grants or functions.
-- Run only with the supplied local-only lab.py. Never paste into a remote SQL editor.
BEGIN;
DO $$ BEGIN
 IF current_database() <> 'parkfinder_caba_demo'
 OR current_setting('parkfinder.synthetic_lab',true) IS DISTINCT FROM 'caba-demo-60-v1' THEN
   RAISE EXCEPTION 'LOCAL_SYNTHETIC_LAB_REQUIRED';
 END IF;
END $$;
-- Bound planning overhead for this bulk fixture import only. No persistent setting changes.
SET LOCAL jit=off;
SELECT pg_advisory_xact_lock(hashtext('caba-demo-60-v1'));
CREATE TEMP TABLE _caba_doc ON COMMIT DROP AS
 SELECT $catalog$/*CATALOG_JSON*/$catalog$::jsonb AS body;
CREATE TEMP TABLE _caba_meta ON COMMIT DROP AS
 SELECT body - 'facilities' - 'operating_hours' AS body FROM _caba_doc;
CREATE TEMP TABLE _caba_f ON COMMIT DROP AS
 SELECT f.* FROM _caba_doc d, jsonb_to_recordset(d.body->'facilities') AS f(
 id uuid, slug text, name text, address text, barrio text, comuna integer,
 latitude double precision, longitude double precision, profile text, capacity integer,
 occupied integer, available integer, occupancy_case text, rate numeric, max_height numeric,
 hours text, covered boolean, cctv boolean, accessible boolean, ev_charging boolean, vehicles jsonb, spaces jsonb);
CREATE TEMP TABLE _caba_s ON COMMIT DROP AS
 SELECT f.id AS facility_id, s.* FROM _caba_f f, jsonb_to_recordset(f.spaces) AS s(
 id uuid, label text, occupied boolean, accessible boolean, ev_charging boolean, vehicle_id uuid, booking_id uuid,
 payment_id uuid, booking_event_id uuid, payment_event_id uuid, audit_id uuid, plate text, booking_code text);
ANALYZE _caba_meta;
ANALYZE _caba_f;
ANALYZE _caba_s;
DO $$ BEGIN
 IF EXISTS (SELECT FROM public.parking_facilities p JOIN _caba_f f ON p.id=f.id OR p.slug=f.slug
    WHERE p.id<>f.id OR p.slug<>f.slug OR p.data_provenance<>'synthetic_caba_demo_60_v1'
       OR p.total_capacity<>f.capacity OR p.total_spaces<>f.capacity) THEN
   RAISE EXCEPTION 'DATASET_IDENTITY_OR_CAPACITY_CONFLICT';
 END IF;
 IF EXISTS (SELECT FROM public.bookings b JOIN _caba_s s ON b.id=s.booking_id CROSS JOIN _caba_meta d
    WHERE b.facility_id<>s.facility_id OR b.space_id<>s.id
       OR b.starts_at<>(d.body->>'anchor')::timestamptz OR b.ends_at<>(d.body->>'end')::timestamptz) THEN
   RAISE EXCEPTION 'IMMUTABLE_OCCUPANCY_FIXTURE_CONFLICT';
 END IF;
 IF EXISTS (SELECT FROM auth.users u CROSS JOIN _caba_meta d
    WHERE (u.id=(d.body->>'owner_id')::uuid OR u.email=d.body->>'owner_email')
      AND (u.id<>(d.body->>'owner_id')::uuid OR u.email<>d.body->>'owner_email')) THEN
   RAISE EXCEPTION 'SYNTHETIC_OWNER_IDENTITY_CONFLICT';
 END IF;
END $$;
INSERT INTO public.parking_facilities(
 id,slug,name,address,city,latitude,longitude,base_hourly_rate,currency,max_height_m,
 total_spaces,total_capacity,is_active,is_demo,is_qa,data_provenance,rating_score,review_count,
 main_image,gallery_json,created_at,updated_at)
SELECT f.id,f.slug,f.name,f.address,'Buenos Aires',f.latitude,f.longitude,f.rate,'ARS',f.max_height,
 f.capacity,f.capacity,true,true,false,'synthetic_caba_demo_60_v1',NULL,0,
 CASE WHEN f.covered THEN 'assets/garages/colegiales-main.svg' ELSE 'assets/garages/chacarita-main.svg' END,
 jsonb_build_array(jsonb_build_object('src',CASE WHEN f.covered THEN 'assets/garages/colegiales-main.svg' ELSE 'assets/garages/chacarita-main.svg' END,
 'captionEs','Ilustración sintética; no representa esta ubicación','captionEn','Synthetic illustration; does not depict this location','provenance','illustrative_svg_demo')),
 (d.body->>'created_at')::timestamptz,(d.body->>'created_at')::timestamptz
FROM _caba_f f CROSS JOIN _caba_meta d ON CONFLICT DO NOTHING;
INSERT INTO public.parking_amenities(facility_id,amenity,available)
SELECT f.id,a.amenity,a.available FROM _caba_f f CROSS JOIN LATERAL (VALUES
 ('covered',f.covered),('security_cctv',f.cctv),('accessible',f.accessible),
 ('open_24h',f.hours='24h'),('ev_charging',f.ev_charging),('valet',false)) a(amenity,available)
ON CONFLICT DO NOTHING;
INSERT INTO public.operating_hours(id,facility_id,day_of_week,opening_time,closing_time,is_closed,is_24_hours)
SELECT (s.id)::uuid,s.facility_id,s.day_of_week,s.opening_time::time,s.closing_time::time,false,s.is_24_hours
FROM _caba_doc d, jsonb_to_recordset(d.body->'operating_hours') AS s(id text,facility_id uuid,day_of_week smallint,opening_time text,closing_time text,is_24_hours boolean)
ON CONFLICT DO NOTHING;
INSERT INTO public.facility_vehicle_types(facility_id,vehicle_type)
SELECT f.id,v.value FROM _caba_f f CROSS JOIN LATERAL jsonb_array_elements_text(f.vehicles) v ON CONFLICT DO NOTHING;
INSERT INTO public.parking_spaces(id,facility_id,label,max_height_m,accessible,ev_charging,is_active)
SELECT s.id,s.facility_id,s.label,f.max_height,s.accessible,COALESCE(s.ev_charging,false),true FROM _caba_s s JOIN _caba_f f ON f.id=s.facility_id
ON CONFLICT DO NOTHING;
-- One synthetic fleet owner; one vehicle per occupied bay. Identity is simulated by the local platform.
INSERT INTO auth.users(id,email,raw_user_meta_data)
SELECT (body->>'owner_id')::uuid,body->>'owner_email','{"full_name":"Synthetic CABA occupancy fixtures"}'::jsonb
FROM _caba_meta ON CONFLICT DO NOTHING;
INSERT INTO public.vehicles(id,user_id,plate,make,model,vehicle_type,height_m,is_default,created_at)
SELECT s.vehicle_id,(d.body->>'owner_id')::uuid,s.plate,'Synthetic','Occupancy fixture','car',1.45,false,(d.body->>'created_at')::timestamptz
FROM _caba_s s CROSS JOIN _caba_meta d WHERE s.occupied ON CONFLICT DO NOTHING;
-- Quotes at the actual insertion time use existing SQL pricing. Freeze them once; reruns never update history.
CREATE TEMP TABLE _caba_quotes ON COMMIT DROP AS
SELECT f.id, public.pf_calculate_quote_internal(f.id,(d.body->>'anchor')::timestamptz,(d.body->>'end')::timestamptz,'car',NULL)
 || jsonb_build_object('seedProvenance','synthetic_caba_demo_60_v1','fixtureImport',true) AS quote
FROM _caba_f f CROSS JOIN _caba_meta d;
ANALYZE _caba_quotes;
INSERT INTO public.bookings(id,user_id,facility_id,space_id,vehicle_id,vehicle_snapshot,starts_at,ends_at,status,
 total_amount,currency,quote_snapshot,hold_expires_at,booking_code,payment_method,created_at,updated_at)
SELECT s.booking_id,(d.body->>'owner_id')::uuid,s.facility_id,s.id,s.vehicle_id,
 jsonb_build_object('plate',s.plate,'make','Synthetic','model','Occupancy fixture','vehicle_type','car','height_m',1.45),
 (d.body->>'anchor')::timestamptz,(d.body->>'end')::timestamptz,'confirmed',(q.quote->>'totalArs')::numeric,'ARS',q.quote,NULL,
 s.booking_code,'pay_at_garage',(d.body->>'created_at')::timestamptz,(d.body->>'created_at')::timestamptz
FROM _caba_s s JOIN _caba_quotes q ON q.id=s.facility_id CROSS JOIN _caba_meta d WHERE s.occupied ON CONFLICT DO NOTHING;
INSERT INTO public.payments(id,booking_id,provider,idempotency_key,amount,currency,status,is_test,metadata,created_at,updated_at)
SELECT s.payment_id,b.id,'pay_at_garage',s.payment_id,b.total_amount,'ARS','pending',true,
 '{"synthetic":true,"dataset":"caba-demo-60-v1","fixtureImport":true}'::jsonb,
 (d.body->>'created_at')::timestamptz,(d.body->>'created_at')::timestamptz
FROM _caba_s s JOIN public.bookings b ON b.id=s.booking_id CROSS JOIN _caba_meta d WHERE s.occupied ON CONFLICT DO NOTHING;
INSERT INTO public.booking_events(id,booking_id,actor_id,event_type,details,created_at)
SELECT s.booking_event_id,s.booking_id,NULL,'synthetic_fixture_import',
 '{"dataset":"caba-demo-60-v1","synthetic":true,"notRpcConfirmation":true}'::jsonb,(d.body->>'created_at')::timestamptz
FROM _caba_s s CROSS JOIN _caba_meta d WHERE s.occupied ON CONFLICT DO NOTHING;
INSERT INTO public.payment_events(id,payment_id,event_type,created_at)
SELECT s.payment_event_id,s.payment_id,'synthetic_fixture_import',(d.body->>'created_at')::timestamptz
FROM _caba_s s CROSS JOIN _caba_meta d WHERE s.occupied ON CONFLICT DO NOTHING;
INSERT INTO public.audit_logs(id,actor_id,action,entity_type,entity_id,details,created_at)
SELECT s.audit_id,NULL,'dataset.synthetic_fixture_import','booking',s.booking_id,
 '{"dataset":"caba-demo-60-v1","synthetic":true,"externalPayment":false}'::jsonb,(d.body->>'created_at')::timestamptz
FROM _caba_s s CROSS JOIN _caba_meta d WHERE s.occupied ON CONFLICT DO NOTHING;
COMMIT;
