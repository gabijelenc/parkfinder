-- REVIEW ONLY: exact tested local security definitions; no hosted execution is authorized.
-- Default action is STOP before DDL. Do not remove original LOCAL_ONLY seed guards.
-- Future target-bound execution requires REL02/04/05, effective-schema/ACL review,
-- supported hosted pre-request verification and a separately signed execution artifact.
BEGIN;
DO $review$ DECLARE existing_hook text; BEGIN
 IF current_setting('parkfinder.release.context',true) IS DISTINCT FROM 'LOCAL_REHEARSAL' THEN
  RAISE EXCEPTION 'REVIEW_ONLY_REMOTE_EXECUTION_NOT_AUTHORIZED';
 END IF;
 PERFORM pf_consolidation.assert_lab();
 SELECT substring(v FROM position('=' IN v)+1) INTO existing_hook
 FROM pg_db_role_setting s CROSS JOIN LATERAL unnest(s.setconfig) v
 WHERE s.setrole='authenticator'::regrole AND s.setdatabase IN (0,(SELECT oid FROM pg_database WHERE datname=current_database()))
 AND split_part(v,'=',1)='pgrst.db_pre_request' ORDER BY s.setdatabase DESC LIMIT 1;
 IF existing_hook IS NOT NULL AND existing_hook NOT IN ('','pf_beta_private.enforce_session') THEN
  RAISE EXCEPTION 'EXISTING_PRE_REQUEST_HOOK_REQUIRES_REVIEW_AND_COMPOSITION';
 END IF;
END $review$;
CREATE SCHEMA IF NOT EXISTS pf_beta_private;
REVOKE ALL ON SCHEMA pf_beta_private FROM PUBLIC;
GRANT USAGE ON SCHEMA pf_beta_private TO anon,authenticated;
CREATE OR REPLACE FUNCTION public.pf_get_catalog_availability(p_starts_at timestamp with time zone, p_ends_at timestamp with time zone, p_vehicle_type text DEFAULT 'car'::text, p_vehicle_height_m numeric DEFAULT NULL::numeric, p_include_qa boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_max_hours integer := public.pf_get_setting_int('max_booking_hours', 72);
  v_dur_minutes integer;
  v_eff_height numeric;
  v_fac record;
  v_hours_check jsonb;
  v_veh_accepted boolean;
  v_total_spaces integer;
  v_peak integer;
  v_free_spaces integer;
  v_free_compat_space uuid;
  v_avail_spaces integer;
  v_occ_ratio numeric;
  v_quote jsonb;
  v_eligible boolean;
  v_reason text;
  v_amenities jsonb;
  v_veh_types jsonb;
  v_op_hours jsonb;
  v_reviews jsonb;
  v_items jsonb := '[]'::jsonb;
BEGIN
  IF p_starts_at IS NULL OR p_ends_at IS NULL OR p_ends_at <= p_starts_at THEN
    RETURN jsonb_build_object('ok', false, 'code', 'NON_POSITIVE_DURATION', 'facilities', '[]'::jsonb);
  END IF;

  v_dur_minutes := ROUND(EXTRACT(EPOCH FROM (p_ends_at - p_starts_at)) / 60.0)::integer;
  IF v_dur_minutes > (v_max_hours * 60) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'EXCEEDS_MAX_DURATION', 'maxDurationHours', v_max_hours, 'facilities', '[]'::jsonb);
  END IF;

  IF p_vehicle_type NOT IN ('motorcycle', 'car', 'suv', 'van') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'INVALID_VEHICLE_TYPE', 'facilities', '[]'::jsonb);
  END IF;

  v_eff_height := COALESCE(
    CASE WHEN p_vehicle_height_m IS NOT NULL AND p_vehicle_height_m > 0 THEN p_vehicle_height_m ELSE NULL END,
    public.pf_default_vehicle_height(p_vehicle_type)
  );

  FOR v_fac IN
    SELECT f.*
      FROM public.parking_facilities f
     WHERE f.is_active IS TRUE
       AND f.is_qa IS FALSE
     ORDER BY f.is_qa ASC, f.name ASC
  LOOP
    -- Expire stale holds lazily if this caller is authenticated/non-read-only;
    -- peak calculation also ignores expired holds even in read-only transactions.
    SELECT GREATEST(
      COALESCE((SELECT COUNT(*)::integer FROM public.parking_spaces ps WHERE ps.facility_id = v_fac.id AND ps.is_active), 0),
      0
    ) INTO v_total_spaces;
    IF v_total_spaces = 0 THEN
      v_total_spaces := GREATEST(COALESCE(v_fac.total_spaces, 0), 0);
    END IF;

    v_hours_check := public.pf_check_operating_hours(v_fac.id, p_starts_at, p_ends_at);
    v_veh_accepted := EXISTS (
      SELECT 1 FROM public.facility_vehicle_types fvt
       WHERE fvt.facility_id = v_fac.id AND fvt.vehicle_type = p_vehicle_type
    );

    v_peak := public.pf_peak_concurrent_in_interval(v_fac.id, p_starts_at, p_ends_at, NULL);
    v_free_spaces := GREATEST(0, v_total_spaces - v_peak);
    v_free_compat_space := public.pf_find_available_space(v_fac.id, p_starts_at, p_ends_at, v_eff_height, NULL);
    v_avail_spaces := CASE WHEN v_free_compat_space IS NULL THEN 0 ELSE v_free_spaces END;
    v_occ_ratio := CASE WHEN v_total_spaces > 0 THEN LEAST(1.0, v_peak::numeric / v_total_spaces::numeric) ELSE 1.0 END;

    v_quote := public.pf_calculate_quote_internal(v_fac.id, p_starts_at, p_ends_at, p_vehicle_type, NULL);

    v_eligible := true;
    v_reason := 'OK';
    IF NOT COALESCE((v_hours_check->>'compatible')::boolean, false) THEN
      v_eligible := false;
      v_reason := 'OUT_OF_HOURS';
    ELSIF NOT v_veh_accepted THEN
      v_eligible := false;
      v_reason := 'VEHICLE_TYPE_NOT_ACCEPTED';
    ELSIF v_fac.max_height_m IS NOT NULL AND v_eff_height > v_fac.max_height_m THEN
      v_eligible := false;
      v_reason := 'HEIGHT_EXCEEDS_CLEARANCE';
    ELSIF v_avail_spaces <= 0 THEN
      v_eligible := false;
      v_reason := 'NO_AVAILABILITY';
    END IF;

    SELECT COALESCE(jsonb_object_agg(pa.amenity, pa.available), '{}'::jsonb)
      INTO v_amenities
      FROM public.parking_amenities pa
     WHERE pa.facility_id = v_fac.id;

    SELECT COALESCE(jsonb_agg(fvt.vehicle_type ORDER BY array_position(ARRAY['motorcycle','car','suv','van'], fvt.vehicle_type)), '[]'::jsonb)
      INTO v_veh_types
      FROM public.facility_vehicle_types fvt
     WHERE fvt.facility_id = v_fac.id;

    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'dayOfWeek', oh.day_of_week,
        'open', CASE WHEN oh.is_24_hours THEN '00:00' WHEN oh.opening_time IS NOT NULL THEN to_char(oh.opening_time, 'HH24:MI') ELSE NULL END,
        'close', CASE WHEN oh.is_24_hours THEN '24:00' WHEN oh.closing_time IS NOT NULL THEN to_char(oh.closing_time, 'HH24:MI') ELSE NULL END,
        'is24Hours', oh.is_24_hours,
        'isClosed', oh.is_closed
      ) ORDER BY oh.day_of_week
    ), '[]'::jsonb)
      INTO v_op_hours
      FROM public.operating_hours oh
     WHERE oh.facility_id = v_fac.id;

    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', r.id,
        'author', COALESCE(r.author_label, 'Conductor Demo'),
        'date', COALESCE(to_char(r.review_date, 'YYYY-MM-DD'), to_char(r.created_at, 'YYYY-MM-DD')),
        'rating', r.rating,
        'textEs', r.comment,
        'textEn', COALESCE(r.comment_en, r.comment),
        'provenance', 'synthetic_demo'
      ) ORDER BY r.review_date DESC NULLS LAST, r.created_at DESC
    ), '[]'::jsonb)
      INTO v_reviews
      FROM public.reviews r
     WHERE r.facility_id = v_fac.id
       AND r.is_demo IS TRUE
       AND r.is_published IS TRUE;

    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'uuid', v_fac.id,
      'id', v_fac.slug,
      'slug', v_fac.slug,
      'name', v_fac.name,
      'address', v_fac.address,
      'city', v_fac.city,
      'lat', v_fac.latitude,
      'lng', v_fac.longitude,
      'ratePerHour', v_fac.base_hourly_rate,
      'currency', v_fac.currency,
      'totalSpaces', v_total_spaces,
      'maxHeightM', v_fac.max_height_m,
      'isActive', v_fac.is_active,
      'isDemo', v_fac.is_demo,
      'isQa', v_fac.is_qa,
      'dataProvenance', v_fac.data_provenance,
      'mainImage', v_fac.main_image,
      'gallery', v_fac.gallery_json,
      'acceptedVehicleTypes', v_veh_types,
      'operatingHoursByDay', v_op_hours,
      'open24', COALESCE((SELECT bool_and(oh.is_24_hours) FROM public.operating_hours oh WHERE oh.facility_id = v_fac.id), false),
      'amenitiesDb', v_amenities,
      'rating', jsonb_build_object(
        'score', v_fac.rating_score,
        'reviewCount', v_fac.review_count,
        'provenance', v_fac.data_provenance
      ),
      'demoReviews', v_reviews,
      'evaluation', jsonb_build_object(
        'eligible', v_eligible,
        'reasonCode', v_reason,
        'hoursCheck', v_hours_check,
        'vehicleCheck', jsonb_build_object(
          'compatible', (v_veh_accepted AND (v_fac.max_height_m IS NULL OR v_eff_height <= v_fac.max_height_m)),
          'code', CASE
            WHEN NOT v_veh_accepted THEN 'VEHICLE_TYPE_NOT_ACCEPTED'
            WHEN v_fac.max_height_m IS NOT NULL AND v_eff_height > v_fac.max_height_m THEN 'HEIGHT_EXCEEDS_CLEARANCE'
            ELSE 'OK'
          END,
          'vehicleType', p_vehicle_type,
          'vehicleHeightM', v_eff_height,
          'maxHeightM', v_fac.max_height_m
        ),
        'availability', jsonb_build_object(
          'totalSpaces', v_total_spaces,
          'peakConcurrent', v_peak,
          'availableSpaces', v_avail_spaces,
          'occupancyRatio', ROUND(v_occ_ratio, 6)
        ),
        'quote', v_quote
      )
    ));
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'code', 'OK',
    'serverTime', now(),
    'holdMinutes', public.pf_get_setting_int('booking_hold_minutes', 10),
    'facilities', v_items
  );
END;
$function$
;
REVOKE ALL ON FUNCTION pf_get_catalog_availability(timestamp with time zone,timestamp with time zone,text,numeric,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION pf_get_catalog_availability(timestamp with time zone,timestamp with time zone,text,numeric,boolean) TO authenticated,anon;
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
REVOKE ALL ON FUNCTION pf_get_facility_quote(text,timestamp with time zone,timestamp with time zone,text,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION pf_get_facility_quote(text,timestamp with time zone,timestamp with time zone,text,numeric) TO authenticated,anon;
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
REVOKE ALL ON FUNCTION pf_create_booking_hold(uuid,uuid,timestamp with time zone,timestamp with time zone,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION pf_create_booking_hold(uuid,uuid,timestamp with time zone,timestamp with time zone,text,uuid) TO authenticated;
CREATE OR REPLACE FUNCTION pf_beta_private.live_session()
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$ SELECT auth.uid() IS NOT NULL AND EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=auth.uid() AND s.id::text=(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'session_id') AND (s.not_after IS NULL OR s.not_after>now())) $function$
;
REVOKE ALL ON FUNCTION pf_beta_private.live_session() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION pf_beta_private.live_session() TO authenticated;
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
END $function$
;
REVOKE ALL ON FUNCTION pf_beta_private.operator_action(text,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION pf_beta_private.operator_action(text,uuid,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.pf_operator_validate_qr(p_booking_id uuid, p_token text)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO 'pg_catalog'
AS $function$ SELECT pf_beta_private.operator_action('validate',p_booking_id,p_token) $function$
;
REVOKE ALL ON FUNCTION pf_operator_validate_qr(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION pf_operator_validate_qr(uuid,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.pf_operator_check_in(p_booking_id uuid, p_token text)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO 'pg_catalog'
AS $function$ SELECT pf_beta_private.operator_action('check_in',p_booking_id,p_token) $function$
;
REVOKE ALL ON FUNCTION pf_operator_check_in(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION pf_operator_check_in(uuid,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.pf_operator_check_out(p_booking_id uuid, p_token text)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO 'pg_catalog'
AS $function$ SELECT pf_beta_private.operator_action('check_out',p_booking_id,p_token) $function$
;
REVOKE ALL ON FUNCTION pf_operator_check_out(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION pf_operator_check_out(uuid,text) TO authenticated;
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
REVOKE ALL ON FUNCTION pf_operator_context() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION pf_operator_context() TO authenticated;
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
REVOKE ALL ON FUNCTION pf_operator_list_bookings(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION pf_operator_list_bookings(uuid) TO authenticated;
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
 raw:=encode(public.gen_random_bytes(24),'hex');
 UPDATE public.booking_access_tokens SET revoked_at=now() WHERE booking_id=b.id AND revoked_at IS NULL;
 INSERT INTO public.booking_access_tokens(booking_id,token_hash,expires_at) VALUES(b.id,encode(public.digest(raw,'sha256'),'hex'),b.ends_at+interval '2 hours');
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details) VALUES(auth.uid(),'beta.qr.issue','booking',b.id,'{"opaque_token":true,"token_not_logged":true}'::jsonb);
 RETURN jsonb_build_object('ok',true,'code','OK','token','PFQR:'||b.booking_code||':'||raw,'expiresAt',b.ends_at+interval '2 hours');
END $function$
;
REVOKE ALL ON FUNCTION pf_driver_issue_qr(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION pf_driver_issue_qr(uuid) TO authenticated;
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
REVOKE ALL ON FUNCTION pf_beta_private.enforce_session() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION pf_beta_private.enforce_session() TO authenticated,anon;
ALTER ROLE authenticator SET pgrst.db_pre_request='pf_beta_private.enforce_session';
NOTIFY pgrst,'reload config';
NOTIFY pgrst,'reload schema';
ROLLBACK; -- review rehearsal never commits
