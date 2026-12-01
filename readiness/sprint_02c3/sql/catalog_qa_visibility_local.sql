-- Explicit semantic delta: public catalog never exposes QA, regardless of caller flag.
BEGIN;
SELECT pf_consolidation.assert_lab();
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
COMMIT;
