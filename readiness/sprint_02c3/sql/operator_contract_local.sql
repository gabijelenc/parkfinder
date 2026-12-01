-- LOCAL REVIEWED DELTA. Not migration 09; no hosted execution or broad table grants.
BEGIN;
SELECT pf_consolidation.assert_lab();
CREATE SCHEMA IF NOT EXISTS pf_beta_private;
REVOKE ALL ON SCHEMA pf_beta_private FROM PUBLIC,anon;
-- anon needs schema lookup only for the narrow pre-request session hook; no operator-helper EXECUTE.
GRANT USAGE ON SCHEMA pf_beta_private TO anon,authenticated;
CREATE OR REPLACE FUNCTION pf_beta_private.live_session() RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$ SELECT auth.uid() IS NOT NULL AND EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=auth.uid() AND s.id::text=(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id') AND (s.not_after IS NULL OR s.not_after>now())) $$;
REVOKE ALL ON FUNCTION pf_beta_private.live_session() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION pf_beta_private.live_session() TO authenticated;
CREATE OR REPLACE FUNCTION pf_beta_private.operator_action(p_action text,p_booking_id uuid,p_token text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE u uuid:=auth.uid(); b public.bookings; t public.booking_access_tokens; raw text; sid text;
BEGIN
 IF p_action IS NULL OR p_action NOT IN ('validate','check_in','check_out') THEN RETURN jsonb_build_object('ok',false,'code','INVALID_TRANSITION'); END IF;
 IF u IS NULL THEN RETURN jsonb_build_object('ok',false,'code','AUTH_REQUIRED'); END IF;
 sid:=nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id';
 IF sid IS NULL OR NOT EXISTS(SELECT FROM auth.sessions s WHERE s.id::text=sid AND s.user_id=u AND (s.not_after IS NULL OR s.not_after>now())) THEN RETURN jsonb_build_object('ok',false,'code','SESSION_REQUIRED'); END IF;
 IF NOT EXISTS(SELECT FROM public.user_roles WHERE user_id=u AND role='operator') THEN RETURN jsonb_build_object('ok',false,'code','OPERATOR_REQUIRED'); END IF;
 SELECT * INTO b FROM public.bookings WHERE id=p_booking_id;
 IF b.id IS NULL THEN RETURN jsonb_build_object('ok',false,'code','BOOKING_NOT_FOUND'); END IF;
 IF NOT EXISTS(SELECT FROM public.operator_assignments WHERE user_id=u AND facility_id=b.facility_id) THEN RETURN jsonb_build_object('ok',false,'code','FOREIGN_FACILITY'); END IF;
 -- Same lock order as booking/extension/cancellation: facility advisory, facility row, booking row.
 PERFORM pg_advisory_xact_lock(hashtextextended(b.facility_id::text,0));
 PERFORM 1 FROM public.parking_facilities WHERE id=b.facility_id FOR UPDATE;
 SELECT * INTO b FROM public.bookings WHERE id=p_booking_id FOR UPDATE;
 IF NOT EXISTS(SELECT FROM public.user_roles WHERE user_id=u AND role='operator') OR NOT EXISTS(SELECT FROM public.operator_assignments WHERE user_id=u AND facility_id=b.facility_id) THEN RETURN jsonb_build_object('ok',false,'code','FOREIGN_FACILITY'); END IF;
 IF p_token IS NULL OR length(p_token)>256 OR split_part(p_token,':',1)<>'PFQR' OR split_part(p_token,':',2)<>b.booking_code THEN RETURN jsonb_build_object('ok',false,'code','INVALID_QR'); END IF;
 raw:=split_part(p_token,':',3);
 IF length(raw)<>48 OR raw !~ '^[0-9a-f]{48}$' THEN RETURN jsonb_build_object('ok',false,'code','INVALID_QR'); END IF;
 SELECT * INTO t FROM public.booking_access_tokens WHERE booking_id=b.id AND token_hash=encode(public.digest(raw,'sha256'),'hex') FOR UPDATE;
 IF t.id IS NULL THEN RETURN jsonb_build_object('ok',false,'code','INVALID_QR'); END IF;
 IF p_action='check_out' AND b.status='completed' AND EXISTS(SELECT FROM public.booking_events e WHERE e.booking_id=b.id AND e.event_type='beta_operator_completed' AND e.details->>'token_record_id'=t.id::text) THEN RETURN jsonb_build_object('ok',true,'code','IDEMPOTENT_REPLAY','status',b.status); END IF;
 IF t.revoked_at IS NOT NULL THEN RETURN jsonb_build_object('ok',false,'code','QR_REVOKED'); END IF;
 IF t.expires_at<=now() THEN RETURN jsonb_build_object('ok',false,'code','QR_EXPIRED'); END IF;
 IF b.status NOT IN ('confirmed','checked_in') THEN RETURN jsonb_build_object('ok',false,'code','INVALID_BOOKING_STATE'); END IF;
 IF p_action='validate' THEN RETURN jsonb_build_object('ok',true,'code','QR_VALID','bookingId',b.id,'bookingCode',b.booking_code,'status',b.status,'totalAmount',b.total_amount,'currency',b.currency); END IF;
 IF p_action='check_in' AND b.status='checked_in' THEN RETURN jsonb_build_object('ok',true,'code','IDEMPOTENT_REPLAY','status',b.status); END IF;
 IF (p_action='check_in' AND b.status<>'confirmed') OR (p_action='check_out' AND b.status<>'checked_in') OR p_action NOT IN ('check_in','check_out') THEN RETURN jsonb_build_object('ok',false,'code','INVALID_TRANSITION'); END IF;
 UPDATE public.bookings SET status=CASE WHEN p_action='check_in' THEN 'checked_in' ELSE 'completed' END,updated_at=now() WHERE id=b.id RETURNING * INTO b;
 IF p_action='check_out' THEN UPDATE public.booking_access_tokens SET revoked_at=now() WHERE booking_id=b.id AND revoked_at IS NULL; END IF;
 INSERT INTO public.booking_events(booking_id,actor_id,event_type,details) VALUES(b.id,u,'beta_operator_'||b.status,jsonb_build_object('token_record_id',t.id,'academic_beta',true,'no_external_payment',true));
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details) VALUES(u,'beta.operator.'||b.status,'booking',b.id,jsonb_build_object('token_record_id',t.id,'financial_amount_preserved',b.total_amount,'academic_beta',true));
 RETURN jsonb_build_object('ok',true,'code','OK','bookingId',b.id,'status',b.status,'totalAmount',b.total_amount,'currency',b.currency,'externalPaymentCollected',false);
END $$;
REVOKE ALL ON FUNCTION pf_beta_private.operator_action(text,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION pf_beta_private.operator_action(text,uuid,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.pf_operator_validate_qr(p_booking_id uuid,p_token text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT pf_beta_private.operator_action('validate',p_booking_id,p_token) $$;
CREATE OR REPLACE FUNCTION public.pf_operator_check_in(p_booking_id uuid,p_token text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT pf_beta_private.operator_action('check_in',p_booking_id,p_token) $$;
CREATE OR REPLACE FUNCTION public.pf_operator_check_out(p_booking_id uuid,p_token text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$ SELECT pf_beta_private.operator_action('check_out',p_booking_id,p_token) $$;
REVOKE ALL ON FUNCTION public.pf_operator_validate_qr(uuid,text), public.pf_operator_check_in(uuid,text),public.pf_operator_check_out(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pf_operator_validate_qr(uuid,text), public.pf_operator_check_in(uuid,text),public.pf_operator_check_out(uuid,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.pf_operator_context() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF NOT pf_beta_private.live_session() OR NOT EXISTS(SELECT FROM public.user_roles WHERE user_id=auth.uid() AND role='operator') THEN RETURN jsonb_build_object('ok',false,'code','OPERATOR_REQUIRED'); END IF;
 RETURN jsonb_build_object('ok',true,'facilities',coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'slug',f.slug) ORDER BY f.name) FROM public.parking_facilities f JOIN public.operator_assignments a ON a.facility_id=f.id WHERE a.user_id=auth.uid()),'[]'::jsonb));
END $$;
CREATE OR REPLACE FUNCTION public.pf_operator_list_bookings(p_facility_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF NOT pf_beta_private.live_session() OR NOT EXISTS(SELECT FROM public.user_roles WHERE user_id=auth.uid() AND role='operator') THEN RETURN jsonb_build_object('ok',false,'code','OPERATOR_REQUIRED'); END IF;
 IF NOT EXISTS(SELECT FROM public.operator_assignments WHERE user_id=auth.uid() AND facility_id=p_facility_id) THEN RETURN jsonb_build_object('ok',false,'code','FOREIGN_FACILITY'); END IF;
 RETURN jsonb_build_object('ok',true,'bookings',coalesce((SELECT jsonb_agg(jsonb_build_object('id',b.id,'bookingCode',b.booking_code,'status',b.status,'startsAt',b.starts_at,'endsAt',b.ends_at,'totalAmount',b.total_amount,'currency',b.currency,'plate',b.vehicle_snapshot->>'plate','paymentMethod',b.payment_method) ORDER BY b.starts_at,b.id) FROM public.bookings b WHERE b.facility_id=p_facility_id),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.pf_operator_context(),public.pf_operator_list_bookings(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pf_operator_context(),public.pf_operator_list_bookings(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.pf_driver_issue_qr(p_booking_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE b public.bookings; raw text;
BEGIN
 IF NOT pf_beta_private.live_session() THEN RETURN jsonb_build_object('ok',false,'code','SESSION_REQUIRED'); END IF;
 SELECT * INTO b FROM public.bookings WHERE id=p_booking_id AND user_id=auth.uid();
 IF b.id IS NULL THEN RETURN jsonb_build_object('ok',false,'code','BOOKING_NOT_FOUND'); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(b.facility_id::text,0));
 PERFORM 1 FROM public.parking_facilities WHERE id=b.facility_id FOR UPDATE;
 SELECT * INTO b FROM public.bookings WHERE id=p_booking_id AND user_id=auth.uid() FOR UPDATE;
 IF b.status NOT IN ('confirmed','checked_in') THEN RETURN jsonb_build_object('ok',false,'code','QR_REISSUE_NOT_ALLOWED'); END IF;
 raw:=encode(public.gen_random_bytes(24),'hex');
 UPDATE public.booking_access_tokens SET revoked_at=now() WHERE booking_id=b.id AND revoked_at IS NULL;
 INSERT INTO public.booking_access_tokens(booking_id,token_hash,expires_at) VALUES(b.id,encode(public.digest(raw,'sha256'),'hex'),b.ends_at+interval '2 hours');
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details) VALUES(auth.uid(),'beta.qr.issue','booking',b.id,'{"opaque_token":true,"token_not_logged":true}'::jsonb);
 RETURN jsonb_build_object('ok',true,'code','OK','token','PFQR:'||b.booking_code||':'||raw,'expiresAt',b.ends_at+interval '2 hours');
END $$;
REVOKE ALL ON FUNCTION public.pf_driver_issue_qr(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pf_driver_issue_qr(uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
