-- Six-account administrative assignment stage; run only after genuine Auth Admin provisioning.
-- Existing business history is untouched. Public driver registration cannot invoke this privileged stage.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TEMP TABLE _mba_team ON COMMIT DROP AS SELECT * FROM jsonb_to_recordset($team$[{"email":"mba-driver-01@parkfinder.example.invalid","role":"driver","username":"conductor01"},{"email":"mba-driver-02@parkfinder.example.invalid","role":"driver","username":"conductor02"},{"email":"mba-operator-01@parkfinder.example.invalid","role":"operator","username":"operador01","facility_ids":["9277bbf9-ff44-55d9-90cd-d0f05e6c51ad"]},{"email":"mba-operator-02@parkfinder.example.invalid","role":"operator","username":"operador02","facility_ids":["b307cb52-3d67-5263-b54a-45f45d34d521"]},{"email":"profesor_conductor@parkfinder.example.invalid","role":"driver","username":"profesor_conductor"},{"email":"profesor_operador@parkfinder.example.invalid","role":"operator","username":"profesor_operador","facility_ids":["9277bbf9-ff44-55d9-90cd-d0f05e6c51ad","b307cb52-3d67-5263-b54a-45f45d34d521","8f6c763b-66c8-46f7-83e8-184bb71c9441"]}]$team$) AS x(email text,role text,username text,facility_ids jsonb);
DO $check$ BEGIN
 IF (SELECT count(*) FROM _mba_team t JOIN auth.users u ON u.email=t.email WHERE u.email_confirmed_at IS NOT NULL AND u.raw_app_meta_data->>'pf_release_batch'='PF-MBA-20261202-a084ef8')<>6 THEN RAISE EXCEPTION 'SIX_CONFIRMED_OWNER_ADMIN_BATCH_USERS_REQUIRED'; END IF;
 IF EXISTS(SELECT FROM _mba_team t JOIN auth.users u ON u.email=t.email JOIN user_roles r ON r.user_id=u.id WHERE r.role NOT IN ('driver','operator')) THEN RAISE EXCEPTION 'UNEXPECTED_EXISTING_ROLE'; END IF;
 IF EXISTS(SELECT FROM _mba_team t JOIN auth.users u ON u.email=t.email JOIN bookings b ON b.user_id=u.id WHERE t.role='operator') THEN RAISE EXCEPTION 'OPERATOR_CONVERSION_HAS_BOOKING_HISTORY'; END IF;
END $check$;
INSERT INTO public.user_roles(user_id,role) SELECT u.id,t.role FROM _mba_team t JOIN auth.users u ON u.email=t.email ON CONFLICT DO NOTHING;
DELETE FROM public.user_roles r USING _mba_team t,auth.users u WHERE u.email=t.email AND r.user_id=u.id AND t.role='operator' AND r.role='driver';
INSERT INTO public.operator_assignments(user_id,facility_id) SELECT u.id,f.id::uuid FROM _mba_team t JOIN auth.users u ON u.email=t.email CROSS JOIN LATERAL jsonb_array_elements_text(t.facility_ids) f(id) WHERE t.role='operator' ON CONFLICT DO NOTHING;
INSERT INTO public.vehicles(user_id,plate,make,model,vehicle_type,height_m,is_default) SELECT u.id,CASE t.username WHEN 'conductor01' THEN 'MBA001' WHEN 'conductor02' THEN 'MBA002' ELSE 'MBA003' END,'Synthetic','MBA academic demo','car',1.45,true FROM _mba_team t JOIN auth.users u ON u.email=t.email WHERE t.role='driver' AND NOT EXISTS(SELECT FROM vehicles v WHERE v.user_id=u.id);
INSERT INTO audit_logs(action,entity_type,details) VALUES('mba.demo_team.provisioned','synthetic_batch','{"users":6,"drivers":3,"operators":3,"operator_assignments":5,"no_real_payments":true}'::jsonb);
COMMIT;
