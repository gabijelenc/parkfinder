CREATE OR REPLACE FUNCTION public.pf_cancel_booking(p_booking_id uuid, p_reason text DEFAULT 'user_cancelled'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_b record;
  v_fac record;
  v_hours_until numeric;
  v_fee numeric(12,2) := 0;
  v_reason text := COALESCE(NULLIF(TRIM(p_reason), ''), 'user_cancelled');
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'AUTH_REQUIRED');
  END IF;

  SELECT * INTO v_b FROM public.bookings WHERE id = p_booking_id AND user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'BOOKING_NOT_FOUND');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_b.facility_id::text, 0));

  SELECT * INTO v_fac FROM public.parking_facilities WHERE id = v_b.facility_id FOR UPDATE;
  SELECT * INTO v_b FROM public.bookings WHERE id = p_booking_id AND user_id = v_uid FOR UPDATE;

  IF v_b.status = 'cancelled' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ALREADY_CANCELLED');
  END IF;

  IF v_b.status NOT IN ('pending_payment', 'confirmed') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'CANNOT_CANCEL_STATUS', 'currentStatus', v_b.status);
  END IF;

  -- Proposed demo cancellation fee policy (R06): >=2h before start = 0%, <2h = 20% (0% for unconfirmed holds)
  v_hours_until := EXTRACT(EPOCH FROM (v_b.starts_at - now())) / 3600.0;
  IF v_b.status = 'confirmed' AND v_hours_until < 2.0 THEN
    v_fee := ROUND(v_b.total_amount * 0.20, 0);
  ELSE
    v_fee := 0;
  END IF;

  UPDATE public.bookings
     SET status = 'cancelled',
         hold_expires_at = NULL,
         cancelled_at = now(),
         cancellation_reason = v_reason,
         cancellation_fee_amount = v_fee,
         updated_at = now()
   WHERE id = v_b.id;

  -- Revoke any active QR access tokens
  UPDATE public.booking_access_tokens
     SET revoked_at = now()
   WHERE booking_id = v_b.id
     AND revoked_at IS NULL;

  -- Cancel pending test payment record
  UPDATE public.payments
     SET status = 'cancelled',
         updated_at = now()
   WHERE booking_id = v_b.id
     AND status = 'pending';

  INSERT INTO public.booking_events (booking_id, actor_id, event_type, details)
  VALUES (
    v_b.id,
    v_uid,
    'cancelled',
    jsonb_build_object(
      'reason', v_reason,
      'previous_status', v_b.status,
      'cancellation_fee_ars', v_fee,
      'policy_note', 'Proposed R06 policy (0% >=2h prior, 20% <2h prior; demo only)'
    )
  );

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, details)
  VALUES (
    v_uid,
    'booking.cancelled',
    'booking',
    v_b.id,
    jsonb_build_object('booking_code', v_b.booking_code, 'fee_ars', v_fee, 'reason', v_reason)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'code', 'OK',
    'bookingId', v_b.id,
    'bookingCode', v_b.booking_code,
    'facilityName', v_fac.name,
    'status', 'cancelled',
    'cancelledAt', now(),
    'cancellationFeeArs', v_fee
  );
END;
$function$

