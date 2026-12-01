BEGIN;
SELECT pf_consolidation.assert_lab();
CREATE OR REPLACE FUNCTION public.pf_get_facility_quote(p_facility_slug_or_id text, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone, p_vehicle_type text DEFAULT 'car'::text, p_vehicle_height_m numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_fac record;
  v_max_hours integer := public.pf_get_setting_int('max_booking_hours', 72);
  v_dur_minutes integer;
  v_eff_height numeric;
  v_hours_check jsonb;
  v_veh_accepted boolean;
  v_total_spaces integer;
  v_peak integer;
  v_avail integer;
  v_free_space uuid;
  v_quote jsonb;
BEGIN
  IF p_starts_at IS NULL OR p_ends_at IS NULL OR p_ends_at <= p_starts_at THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NON_POSITIVE_DURATION');
  END IF;

  v_dur_minutes := ROUND(EXTRACT(EPOCH FROM (p_ends_at - p_starts_at)) / 60.0)::integer;
  IF v_dur_minutes > (v_max_hours * 60) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'EXCEEDS_MAX_DURATION', 'maxDurationHours', v_max_hours);
  END IF;

  IF p_vehicle_type NOT IN ('motorcycle', 'car', 'suv', 'van') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_VEHICLE_TYPE');
  END IF;

  SELECT *
    INTO v_fac
    FROM public.parking_facilities f
   WHERE f.is_active IS TRUE AND (f.is_qa IS FALSE OR session_user='postgres')
     AND (f.slug = p_facility_slug_or_id OR f.id::text = p_facility_slug_or_id)
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FACILITY_NOT_FOUND');
  END IF;

  v_eff_height := COALESCE(
    CASE WHEN p_vehicle_height_m IS NOT NULL AND p_vehicle_height_m > 0 THEN p_vehicle_height_m ELSE NULL END,
    public.pf_default_vehicle_height(p_vehicle_type)
  );

  SELECT GREATEST(
    COALESCE((SELECT COUNT(*)::integer FROM public.parking_spaces ps WHERE ps.facility_id = v_fac.id AND ps.is_active), 0),
    0
  ) INTO v_total_spaces;
  IF v_total_spaces = 0 THEN v_total_spaces := GREATEST(COALESCE(v_fac.total_spaces, 0), 0); END IF;

  v_hours_check := public.pf_check_operating_hours(v_fac.id, p_starts_at, p_ends_at);
  v_veh_accepted := EXISTS (
    SELECT 1 FROM public.facility_vehicle_types fvt
     WHERE fvt.facility_id = v_fac.id AND fvt.vehicle_type = p_vehicle_type
  );
  v_peak := public.pf_peak_concurrent_in_interval(v_fac.id, p_starts_at, p_ends_at, NULL);
  v_free_space := public.pf_find_available_space(v_fac.id, p_starts_at, p_ends_at, v_eff_height, NULL);
  v_avail := CASE WHEN v_free_space IS NULL THEN 0 ELSE GREATEST(0, v_total_spaces - v_peak) END;
  v_quote := public.pf_calculate_quote_internal(v_fac.id, p_starts_at, p_ends_at, p_vehicle_type, NULL);

  RETURN jsonb_build_object(
    'ok', true,
    'code', 'OK',
    'facilityId', v_fac.id,
    'slug', v_fac.slug,
    'eligible', (
      COALESCE((v_hours_check->>'compatible')::boolean, false)
      AND v_veh_accepted
      AND (v_fac.max_height_m IS NULL OR v_eff_height <= v_fac.max_height_m)
      AND v_avail > 0
    ),
    'reasonCode', CASE
      WHEN NOT COALESCE((v_hours_check->>'compatible')::boolean, false) THEN 'OUT_OF_HOURS'
      WHEN NOT v_veh_accepted THEN 'VEHICLE_TYPE_NOT_ACCEPTED'
      WHEN v_fac.max_height_m IS NOT NULL AND v_eff_height > v_fac.max_height_m THEN 'HEIGHT_EXCEEDS_CLEARANCE'
      WHEN v_avail <= 0 THEN 'NO_AVAILABILITY'
      ELSE 'OK'
    END,
    'availability', jsonb_build_object(
      'totalSpaces', v_total_spaces,
      'peakConcurrent', v_peak,
      'availableSpaces', v_avail,
      'occupancyRatio', CASE WHEN v_total_spaces > 0 THEN ROUND(LEAST(1.0, v_peak::numeric / v_total_spaces::numeric), 6) ELSE 1 END
    ),
    'quote', v_quote
  );
END;
$function$

;
CREATE OR REPLACE FUNCTION public.pf_create_booking_hold(p_facility_id uuid, p_vehicle_id uuid, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone, p_payment_method text DEFAULT 'pay_at_garage'::text, p_idempotency_key uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_hold_minutes integer := public.pf_get_setting_int('booking_hold_minutes', 10);
  v_max_hours integer := public.pf_get_setting_int('max_booking_hours', 72);
  v_dur_minutes integer;
  v_fac record;
  v_veh record;
  v_existing_payment record;
  v_existing_booking record;
  v_eff_height numeric;
  v_hours_check jsonb;
  v_veh_accepted boolean;
  v_space_id uuid;
  v_quote jsonb;
  v_total_amount numeric(12,2);
  v_booking_code text;
  v_hold_expires_at timestamptz;
  v_booking_id uuid;
  v_payment_id uuid;
  v_idem_key uuid := COALESCE(p_idempotency_key, gen_random_uuid());
  v_veh_snapshot jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'AUTH_REQUIRED');
  END IF;

  IF p_payment_method = 'mercado_pago' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'PAYMENT_METHOD_NOT_AVAILABLE', 'paymentMethod', 'mercado_pago');
  END IF;
  IF p_payment_method NOT IN ('pay_at_garage', 'demo_simulated') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_PAYMENT_METHOD');
  END IF;

  IF p_starts_at IS NULL OR p_ends_at IS NULL OR p_ends_at <= p_starts_at THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NON_POSITIVE_DURATION');
  END IF;

  -- Require future start time (small 2-minute clock skew allowance)
  IF p_starts_at < (now() - interval '2 minutes') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'PAST_START_TIME');
  END IF;

  v_dur_minutes := ROUND(EXTRACT(EPOCH FROM (p_ends_at - p_starts_at)) / 60.0)::integer;
  IF v_dur_minutes <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NON_POSITIVE_DURATION');
  END IF;
  IF v_dur_minutes > (v_max_hours * 60) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'EXCEEDS_MAX_DURATION', 'maxDurationHours', v_max_hours);
  END IF;

  -- Idempotency check: if caller retries same p_idempotency_key, return existing hold/booking
  IF p_idempotency_key IS NOT NULL THEN
    SELECT p.*, b.id AS b_id, b.user_id AS b_user_id, b.booking_code, b.status AS b_status,
           b.total_amount, b.quote_snapshot, b.vehicle_snapshot, b.hold_expires_at, b.starts_at, b.ends_at, b.space_id
      INTO v_existing_payment
      FROM public.payments p
      JOIN public.bookings b ON b.id = p.booking_id
     WHERE p.idempotency_key = p_idempotency_key
       AND b.user_id = v_uid
     LIMIT 1;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'ok', true,
        'code', 'OK',
        'idempotentReplay', true,
        'booking', jsonb_build_object(
          'id', v_existing_payment.b_id,
          'bookingCode', v_existing_payment.booking_code,
          'status', v_existing_payment.b_status,
          'startsAt', v_existing_payment.starts_at,
          'endsAt', v_existing_payment.ends_at,
          'totalAmount', v_existing_payment.total_amount,
          'holdExpiresAt', v_existing_payment.hold_expires_at,
          'spaceId', v_existing_payment.space_id,
          'quote', v_existing_payment.quote_snapshot,
          'vehicleSnapshot', v_existing_payment.vehicle_snapshot
        )
      );
    END IF;
  END IF;

  -- Verify vehicle belongs strictly to auth.uid()
  SELECT *
    INTO v_veh
    FROM public.vehicles v
   WHERE v.id = p_vehicle_id
     AND v.user_id = v_uid;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'VEHICLE_NOT_FOUND');
  END IF;

  -- CRITICAL: Serialize all capacity-affecting operations for this facility
  PERFORM pg_advisory_xact_lock(hashtextextended(p_facility_id::text, 0));

  SELECT *
    INTO v_fac
    FROM public.parking_facilities f
   WHERE f.id = p_facility_id AND (f.is_qa IS FALSE OR session_user='postgres')
     AND f.is_active IS TRUE
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'FACILITY_NOT_FOUND');
  END IF;

  -- Expire any overdue holds for this facility BEFORE checking capacity
  PERFORM public.pf_expire_stale_holds_for_facility(v_fac.id);

  -- Operating hours validation (BA local time, day-by-day)
  v_hours_check := public.pf_check_operating_hours(v_fac.id, p_starts_at, p_ends_at);
  IF NOT COALESCE((v_hours_check->>'compatible')::boolean, false) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'OUT_OF_HOURS', 'details', v_hours_check);
  END IF;

  -- Vehicle type compatibility
  v_veh_accepted := EXISTS (
    SELECT 1 FROM public.facility_vehicle_types fvt
     WHERE fvt.facility_id = v_fac.id
       AND fvt.vehicle_type = v_veh.vehicle_type
  );
  IF NOT v_veh_accepted THEN
    RETURN jsonb_build_object('ok', false, 'code', 'VEHICLE_TYPE_NOT_ACCEPTED', 'vehicleType', v_veh.vehicle_type);
  END IF;

  -- Vehicle height validation
  v_eff_height := COALESCE(v_veh.height_m, public.pf_default_vehicle_height(v_veh.vehicle_type));
  IF v_fac.max_height_m IS NOT NULL AND v_eff_height > v_fac.max_height_m THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'HEIGHT_EXCEEDS_CLEARANCE',
      'vehicleHeightM', v_eff_height,
      'maxHeightM', v_fac.max_height_m
    );
  END IF;

  -- Allocate a concrete free physical space (also enforced by bookings_no_overlapping_space exclusion constraint)
  v_space_id := public.pf_find_available_space(v_fac.id, p_starts_at, p_ends_at, v_eff_height, NULL);
  IF v_space_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NO_AVAILABILITY');
  END IF;

  -- Authoritative server-side dynamic quote (client prices are never accepted)
  v_quote := public.pf_calculate_quote_internal(v_fac.id, p_starts_at, p_ends_at, v_veh.vehicle_type, NULL);
  v_total_amount := (v_quote->>'totalArs')::numeric(12,2);
  v_booking_code := public.pf_generate_booking_code();
  v_hold_expires_at := now() + make_interval(mins => v_hold_minutes);

  v_veh_snapshot := jsonb_build_object(
    'vehicle_id', v_veh.id,
    'plate', upper(trim(v_veh.plate)),
    'make', v_veh.make,
    'model', v_veh.model,
    'color', v_veh.color,
    'vehicle_type', v_veh.vehicle_type,
    'height_m', v_eff_height
  );

  INSERT INTO public.bookings (
    user_id, facility_id, space_id, vehicle_id, vehicle_snapshot,
    starts_at, ends_at, status, total_amount, currency,
    quote_snapshot, hold_expires_at, booking_code, payment_method
  )
  VALUES (
    v_uid, v_fac.id, v_space_id, v_veh.id, v_veh_snapshot,
    p_starts_at, p_ends_at, 'pending_payment', v_total_amount, COALESCE(v_fac.currency, 'ARS'),
    v_quote, v_hold_expires_at, v_booking_code, p_payment_method
  )
  RETURNING id INTO v_booking_id;

  -- Create initial test payment record (always is_test = true; client can NEVER mark approved)
  INSERT INTO public.payments (
    booking_id, provider, external_reference, idempotency_key,
    amount, currency, status, is_test, metadata
  )
  VALUES (
    v_booking_id,
    p_payment_method,
    v_booking_code,
    v_idem_key,
    v_total_amount,
    COALESCE(v_fac.currency, 'ARS'),
    'pending',
    true,
    jsonb_build_object(
      'sprint', '2C',
      'mode', 'simulated_demo_only',
      'real_payment', false
    )
  )
  RETURNING id INTO v_payment_id;

  INSERT INTO public.booking_events (booking_id, actor_id, event_type, details)
  VALUES (
    v_booking_id,
    v_uid,
    'hold_created',
    jsonb_build_object(
      'booking_code', v_booking_code,
      'space_id', v_space_id,
      'hold_expires_at', v_hold_expires_at,
      'total_amount', v_total_amount,
      'payment_method', p_payment_method
    )
  );

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, details)
  VALUES (
    v_uid,
    'booking.hold_created',
    'booking',
    v_booking_id,
    jsonb_build_object('facility_id', v_fac.id, 'booking_code', v_booking_code, 'total_amount', v_total_amount)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'code', 'OK',
    'holdMinutes', v_hold_minutes,
    'booking', jsonb_build_object(
      'id', v_booking_id,
      'bookingCode', v_booking_code,
      'status', 'pending_payment',
      'facilityId', v_fac.id,
      'facilitySlug', v_fac.slug,
      'facilityName', v_fac.name,
      'facilityAddress', v_fac.address,
      'lat', v_fac.latitude,
      'lng', v_fac.longitude,
      'spaceId', v_space_id,
      'startsAt', p_starts_at,
      'endsAt', p_ends_at,
      'totalAmount', v_total_amount,
      'currency', COALESCE(v_fac.currency, 'ARS'),
      'paymentMethod', p_payment_method,
      'holdExpiresAt', v_hold_expires_at,
      'quote', v_quote,
      'vehicleSnapshot', v_veh_snapshot
    ),
    'payment', jsonb_build_object(
      'id', v_payment_id,
      'provider', p_payment_method,
      'externalReference', v_booking_code,
      'status', 'pending',
      'isTest', true
    )
  );
EXCEPTION
  WHEN exclusion_violation THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NO_AVAILABILITY');
END;
$function$

;
NOTIFY pgrst,'reload schema';
COMMIT;
