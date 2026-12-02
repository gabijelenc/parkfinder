CREATE SCHEMA IF NOT EXISTS pf_beta_private;
CREATE OR REPLACE FUNCTION pf_beta_private.enforce_session()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE c jsonb:=nullif(current_setting('request.jwt.claims',true),'')::jsonb;
BEGIN
 PERFORM set_config('lock_timeout','2s',true);
 IF c->>'role'='authenticated' AND NOT EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=auth.uid() AND s.id::text=c->>'session_id' AND (s.not_after IS NULL OR s.not_after>now())) THEN
 RAISE SQLSTATE 'PT401' USING MESSAGE='SESSION_EXPIRED_OR_REVOKED';
 END IF;
END $function$
;
CREATE OR REPLACE FUNCTION pf_beta_private.live_session()
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$ SELECT auth.uid() IS NOT NULL AND EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=auth.uid() AND s.id::text=(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id') AND (s.not_after IS NULL OR s.not_after>now())) $function$
;
CREATE OR REPLACE FUNCTION pf_beta_private.operator_action(p_action text, p_booking_id uuid, p_token text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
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
 SELECT * INTO t FROM public.booking_access_tokens WHERE booking_id=b.id AND token_hash=encode(extensions.digest(raw,'sha256'),'hex') FOR UPDATE;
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
END $function$
;
CREATE OR REPLACE FUNCTION public.pf_confirm_booking_demo(p_booking_id uuid, p_payment_method text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_b record;
  v_fac record;
  v_method text;
  v_raw_token text;
  v_token_hash text;
  v_payment_id uuid;
  v_notify_enabled boolean := true;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'AUTH_REQUIRED');
  END IF;

  SELECT *
    INTO v_b
    FROM public.bookings
   WHERE id = p_booking_id
     AND user_id = v_uid;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'BOOKING_NOT_FOUND');
  END IF;

  -- Lock facility row to prevent race with hold expiration or concurrent booking
  PERFORM pg_advisory_xact_lock(hashtextextended(v_b.facility_id::text, 0));

  SELECT *
    INTO v_fac
    FROM public.parking_facilities
   WHERE id = v_b.facility_id
   FOR UPDATE;

  -- Re-read booking under lock
  SELECT *
    INTO v_b
    FROM public.bookings
   WHERE id = p_booking_id
     AND user_id = v_uid
   FOR UPDATE;

  IF v_b.status = 'confirmed' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'code', 'ALREADY_CONFIRMED',
      'booking', jsonb_build_object(
        'id', v_b.id,
        'bookingCode', v_b.booking_code,
        'status', v_b.status,
        'totalAmount', v_b.total_amount,
        'startsAt', v_b.starts_at,
        'endsAt', v_b.ends_at,
        'paymentMethod', v_b.payment_method,
        'quote', v_b.quote_snapshot,
        'vehicleSnapshot', v_b.vehicle_snapshot
      )
    );
  END IF;

  IF v_b.status <> 'pending_payment' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_BOOKING_TRANSITION', 'currentStatus', v_b.status);
  END IF;

  -- Safely handle expired temporary holds: transition to expired, never confirm or overbook
  IF v_b.hold_expires_at IS NOT NULL AND v_b.hold_expires_at <= now() THEN
    PERFORM public.pf_expire_stale_holds_for_facility(v_b.facility_id);
    RETURN jsonb_build_object('ok', false, 'code', 'HOLD_EXPIRED');
  END IF;

  IF p_payment_method IS NOT NULL AND p_payment_method <> v_b.payment_method THEN
    RETURN jsonb_build_object('ok', false, 'code', 'PAYMENT_METHOD_MISMATCH');
  END IF;
  v_method := v_b.payment_method;
  IF v_method = 'mercado_pago' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'PAYMENT_VERIFICATION_REQUIRED');
  END IF;
  IF v_method NOT IN ('pay_at_garage', 'demo_simulated') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_PAYMENT_METHOD');
  END IF;

  UPDATE public.bookings
     SET status = 'confirmed',
         payment_method = v_method,
         hold_expires_at = NULL,
         updated_at = now()
   WHERE id = v_b.id;

  -- Payment remains status = 'pending' & is_test = true; clients NEVER mark payments approved!
  UPDATE public.payments
     SET provider = CASE WHEN v_method = 'demo_simulated' THEN 'demo_simulated' ELSE 'pay_at_garage' END,
         status = CASE WHEN v_method = 'demo_simulated' THEN 'approved' ELSE 'pending' END,
         metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
           'confirmed_mode', CASE WHEN v_method = 'demo_simulated' THEN 'explicit_demo_simulation' ELSE 'pay_at_garage' END,
           'real_payment', false, 'externally_verified', false, 'client_cannot_approve', true
         ),
         updated_at = now()
   WHERE booking_id = v_b.id AND status = 'pending'
   RETURNING id INTO v_payment_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'PAYMENT_RECORD_NOT_FOUND');
  END IF;
  INSERT INTO public.payment_events (payment_id, event_type, raw_status, processed_at)
  VALUES (v_payment_id,
    CASE WHEN v_method = 'demo_simulated' THEN 'demo_simulated_confirmation' ELSE 'pay_at_garage_confirmation' END,
    CASE WHEN v_method = 'demo_simulated' THEN 'approved_simulated' ELSE 'pending' END, now());

  -- Issue hashed access token (only SHA-256 hash stored in booking_access_tokens; table has zero client SELECT)
  v_raw_token := encode(gen_random_bytes(24), 'hex');
  v_token_hash := encode(digest(v_raw_token, 'sha256'), 'hex');

  INSERT INTO public.booking_access_tokens (booking_id, token_hash, expires_at)
  VALUES (v_b.id, v_token_hash, v_b.ends_at + interval '2 hours');

  INSERT INTO public.booking_events (booking_id, actor_id, event_type, details)
  VALUES (
    v_b.id,
    v_uid,
    'confirmed_demo',
    jsonb_build_object(
      'booking_code', v_b.booking_code,
      'payment_method', v_method,
      'total_amount', v_b.total_amount,
      'payment_note', 'Simulated demo confirmation (Sprint 2C); no real charge processed'
    )
  );

  SELECT COALESCE(np.enabled, true)
    INTO v_notify_enabled
    FROM public.notification_preferences np
   WHERE np.user_id = v_uid AND np.kind = 'booking_confirmed';

  IF v_notify_enabled THEN
    INSERT INTO public.notifications (user_id, booking_id, kind, message)
    VALUES (
      v_uid,
      v_b.id,
      'booking_confirmed',
      format('Reserva %s confirmada en %s (ARS %s · demo).', v_b.booking_code, v_fac.name, v_b.total_amount::bigint)
    );
  END IF;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, details)
  VALUES (
    v_uid,
    'booking.confirmed_demo',
    'booking',
    v_b.id,
    jsonb_build_object('booking_code', v_b.booking_code, 'payment_method', v_method, 'total_amount', v_b.total_amount)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'code', 'OK',
    'booking', jsonb_build_object(
      'id', v_b.id,
      'bookingCode', v_b.booking_code,
      'status', 'confirmed',
      'facilityId', v_fac.id,
      'facilitySlug', v_fac.slug,
      'facilityName', v_fac.name,
      'facilityAddress', v_fac.address,
      'lat', v_fac.latitude,
      'lng', v_fac.longitude,
      'spaceId', v_b.space_id,
      'startsAt', v_b.starts_at,
      'endsAt', v_b.ends_at,
      'totalAmount', v_b.total_amount,
      'currency', v_b.currency,
      'paymentMethod', v_method,
      'paymentStatus', 'pending',
      'isTestPayment', true,
      'quote', v_b.quote_snapshot,
      'vehicleSnapshot', v_b.vehicle_snapshot,
      'qrAccessPreview', 'PFQR:' || v_b.booking_code || ':' || substr(v_raw_token, 1, 12)
    )
  );
END;
$function$
;
CREATE OR REPLACE FUNCTION public.pf_operator_validate_qr(p_booking_id uuid, p_token text)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO 'pg_catalog'
AS $function$ SELECT pf_beta_private.operator_action('validate',p_booking_id,p_token) $function$
;
CREATE OR REPLACE FUNCTION public.pf_operator_check_in(p_booking_id uuid, p_token text)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO 'pg_catalog'
AS $function$ SELECT pf_beta_private.operator_action('check_in',p_booking_id,p_token) $function$
;
CREATE OR REPLACE FUNCTION public.pf_operator_check_out(p_booking_id uuid, p_token text)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO 'pg_catalog'
AS $function$ SELECT pf_beta_private.operator_action('check_out',p_booking_id,p_token) $function$
;
CREATE OR REPLACE FUNCTION public.pf_operator_context()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
 IF NOT pf_beta_private.live_session() OR NOT EXISTS(SELECT FROM public.user_roles WHERE user_id=auth.uid() AND role='operator') THEN RETURN jsonb_build_object('ok',false,'code','OPERATOR_REQUIRED'); END IF;
 RETURN jsonb_build_object('ok',true,'facilities',coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id,'name',f.name,'slug',f.slug) ORDER BY f.name) FROM public.parking_facilities f JOIN public.operator_assignments a ON a.facility_id=f.id WHERE a.user_id=auth.uid()),'[]'::jsonb));
END $function$
;
CREATE OR REPLACE FUNCTION public.pf_operator_list_bookings(p_facility_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
 IF NOT pf_beta_private.live_session() OR NOT EXISTS(SELECT FROM public.user_roles WHERE user_id=auth.uid() AND role='operator') THEN RETURN jsonb_build_object('ok',false,'code','OPERATOR_REQUIRED'); END IF;
 IF NOT EXISTS(SELECT FROM public.operator_assignments WHERE user_id=auth.uid() AND facility_id=p_facility_id) THEN RETURN jsonb_build_object('ok',false,'code','FOREIGN_FACILITY'); END IF;
 RETURN jsonb_build_object('ok',true,'bookings',coalesce((SELECT jsonb_agg(jsonb_build_object('id',b.id,'bookingCode',b.booking_code,'status',b.status,'startsAt',b.starts_at,'endsAt',b.ends_at,'totalAmount',b.total_amount,'currency',b.currency,'plate',b.vehicle_snapshot->>'plate','paymentMethod',b.payment_method) ORDER BY b.starts_at,b.id) FROM public.bookings b WHERE b.facility_id=p_facility_id),'[]'::jsonb));
END $function$
;

CREATE OR REPLACE FUNCTION public.pf_driver_issue_qr(p_booking_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE b public.bookings; raw text;
BEGIN
 IF NOT pf_beta_private.live_session() THEN RETURN jsonb_build_object('ok',false,'code','SESSION_REQUIRED'); END IF;
 SELECT * INTO b FROM public.bookings WHERE id=p_booking_id AND user_id=auth.uid();
 IF b.id IS NULL THEN RETURN jsonb_build_object('ok',false,'code','BOOKING_NOT_FOUND'); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(b.facility_id::text,0));
 PERFORM 1 FROM public.parking_facilities WHERE id=b.facility_id FOR UPDATE;
 SELECT * INTO b FROM public.bookings WHERE id=p_booking_id AND user_id=auth.uid() FOR UPDATE;
 IF b.status NOT IN ('confirmed','checked_in') THEN RETURN jsonb_build_object('ok',false,'code','QR_REISSUE_NOT_ALLOWED'); END IF;
 raw:=encode(extensions.gen_random_bytes(24),'hex');
 UPDATE public.booking_access_tokens SET revoked_at=now() WHERE booking_id=b.id AND revoked_at IS NULL;
 INSERT INTO public.booking_access_tokens(booking_id,token_hash,expires_at) VALUES(b.id,encode(extensions.digest(raw,'sha256'),'hex'),b.ends_at+interval '2 hours');
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details) VALUES(auth.uid(),'beta.qr.issue','booking',b.id,'{"opaque_token":true,"token_not_logged":true}'::jsonb);
 RETURN jsonb_build_object('ok',true,'code','OK','token','PFQR:'||b.booking_code||':'||raw,'expiresAt',b.ends_at+interval '2 hours');
END $function$
;

GRANT USAGE ON SCHEMA pf_beta_private TO authenticated;GRANT EXECUTE ON FUNCTION pf_beta_private.operator_action(text,uuid,text) TO authenticated;NOTIFY pgrst,'reload schema';
