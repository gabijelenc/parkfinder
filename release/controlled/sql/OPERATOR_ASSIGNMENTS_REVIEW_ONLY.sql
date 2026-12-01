-- REVIEW ONLY. Future hosted execution needs fresh preflight, owner authorization and private Admin journal proof.
BEGIN;
DO $scope$ BEGIN
 IF current_setting('parkfinder.release.context',true) IS DISTINCT FROM 'LOCAL_REHEARSAL' THEN RAISE EXCEPTION 'REVIEW_ONLY_REMOTE_EXECUTION_NOT_AUTHORIZED'; END IF;
 PERFORM pf_consolidation.assert_lab();
 IF nullif(current_setting('parkfinder.release.admin_batch_id',true),'') IS NULL THEN RAISE EXCEPTION 'OWNER_ADMIN_BATCH_PROOF_REQUIRED'; END IF;
END $scope$;
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM auth.users a JOIN profiles p ON p.id=a.id WHERE a.id='66f13bf7-895e-5d1c-970d-f110d7af9a7d' AND a.email='online-operator-1@example.invalid' AND a.raw_app_meta_data->>'pf_provision_batch'=current_setting('parkfinder.release.admin_batch_id',true)) THEN RAISE EXCEPTION 'SUPPORTED_ADMIN_IDENTITY_MAPPING_REQUIRED'; END IF;
 IF NOT EXISTS(SELECT FROM parking_facilities WHERE id='9277bbf9-ff44-55d9-90cd-d0f05e6c51ad' AND NOT is_qa AND is_active) THEN RAISE EXCEPTION 'ASSIGNED_PUBLIC_FACILITY_REQUIRED'; END IF;
 IF EXISTS(SELECT FROM bookings WHERE user_id='66f13bf7-895e-5d1c-970d-f110d7af9a7d') OR EXISTS(SELECT FROM user_roles WHERE user_id='66f13bf7-895e-5d1c-970d-f110d7af9a7d' AND role NOT IN ('driver','operator')) THEN RAISE EXCEPTION 'PREEXISTING_ACTIVITY_OR_ROLE_REQUIRES_OWNER_REVIEW'; END IF;
END $$;
INSERT INTO user_roles(user_id,role) VALUES('66f13bf7-895e-5d1c-970d-f110d7af9a7d','operator') ON CONFLICT DO NOTHING;
DELETE FROM user_roles WHERE user_id='66f13bf7-895e-5d1c-970d-f110d7af9a7d' AND role='driver'; -- exact new Admin-batch operator identity only
INSERT INTO operator_assignments(user_id,facility_id) VALUES('66f13bf7-895e-5d1c-970d-f110d7af9a7d','9277bbf9-ff44-55d9-90cd-d0f05e6c51ad') ON CONFLICT DO NOTHING;
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM auth.users a JOIN profiles p ON p.id=a.id WHERE a.id='67f400be-01bf-5835-9c94-d3e76be4b52f' AND a.email='online-operator-2@example.invalid' AND a.raw_app_meta_data->>'pf_provision_batch'=current_setting('parkfinder.release.admin_batch_id',true)) THEN RAISE EXCEPTION 'SUPPORTED_ADMIN_IDENTITY_MAPPING_REQUIRED'; END IF;
 IF NOT EXISTS(SELECT FROM parking_facilities WHERE id='b307cb52-3d67-5263-b54a-45f45d34d521' AND NOT is_qa AND is_active) THEN RAISE EXCEPTION 'ASSIGNED_PUBLIC_FACILITY_REQUIRED'; END IF;
 IF EXISTS(SELECT FROM bookings WHERE user_id='67f400be-01bf-5835-9c94-d3e76be4b52f') OR EXISTS(SELECT FROM user_roles WHERE user_id='67f400be-01bf-5835-9c94-d3e76be4b52f' AND role NOT IN ('driver','operator')) THEN RAISE EXCEPTION 'PREEXISTING_ACTIVITY_OR_ROLE_REQUIRES_OWNER_REVIEW'; END IF;
END $$;
INSERT INTO user_roles(user_id,role) VALUES('67f400be-01bf-5835-9c94-d3e76be4b52f','operator') ON CONFLICT DO NOTHING;
DELETE FROM user_roles WHERE user_id='67f400be-01bf-5835-9c94-d3e76be4b52f' AND role='driver'; -- exact new Admin-batch operator identity only
INSERT INTO operator_assignments(user_id,facility_id) VALUES('67f400be-01bf-5835-9c94-d3e76be4b52f','b307cb52-3d67-5263-b54a-45f45d34d521') ON CONFLICT DO NOTHING;
ROLLBACK; -- journal-backed role/assignment rehearsal only, never cloud execution
