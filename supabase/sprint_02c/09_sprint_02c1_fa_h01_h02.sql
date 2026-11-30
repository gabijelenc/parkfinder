-- ParkFinder Sprint 2C.1 / FA-H01, FA-H02. Review-only migration.
-- Apply only to an isolated local database after 01, 04, 05, 06 and 08.
-- No historical data repair, provider calls, or changes to quote acceptance.
BEGIN;

-- Legacy clients send a timestamp, not an accepted quote identifier.
-- Preserve a recognizable response, never infer consent or write a booking.
CREATE OR REPLACE FUNCTION public.pf_extend_booking(
  p_booking_id uuid, p_new_ends_at timestamptz
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('ok',false,'code','AUTH_REQUIRED');
  END IF;
  RETURN jsonb_build_object('ok',false,'code','CLIENT_UPDATE_REQUIRED',
    'message','Actualiza ParkFinder y acepta una nueva cotizacion. / Refresh ParkFinder and accept a new quote.');
END;
$$;
REVOKE ALL ON FUNCTION public.pf_extend_booking(uuid,timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pf_extend_booking(uuid,timestamptz) TO authenticated;
-- The existing (uuid,uuid) overload remains byte-for-byte unchanged.

-- Explicit demo-only reversal breakdown. NULL means no verified breakdown,
-- including historical records. Keep original payment.amount unchanged.
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS demo_reversed_amount numeric(12,2),
  ADD COLUMN IF NOT EXISTS demo_retained_amount numeric(12,2);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
    WHERE conrelid='public.payments'::regclass AND conname='payments_demo_reversal_check') THEN
    ALTER TABLE public.payments ADD CONSTRAINT payments_demo_reversal_check CHECK (
      (demo_reversed_amount IS NULL AND demo_retained_amount IS NULL) OR
      (demo_reversed_amount IS NOT NULL AND demo_retained_amount IS NOT NULL
       AND provider='demo_simulated' AND is_test AND status='refunded'
       AND demo_reversed_amount >= 0 AND demo_retained_amount >= 0
       AND demo_reversed_amount + demo_retained_amount = amount
       AND mp_payment_id IS NULL AND mp_preference_id IS NULL)
    );
  END IF;
END;
$$;

-- Preserve the existing booking/facility locks, authorization and demo fee rule.
-- A refunded demo payment is terminal; the two explicit amounts distinguish
-- full from partial reversal. No real or provider-verified refund is asserted.
CREATE OR REPLACE FUNCTION public.pf_cancel_booking(
  p_booking_id uuid,
  p_reason text DEFAULT 'user_cancelled'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_b record;
  v_fac record;
  v_hours_until numeric;
  v_fee numeric(12,2) := 0;
  v_reason text := COALESCE(NULLIF(TRIM(p_reason), ''), 'user_cancelled');
  v_approved_count integer;
  v_payment record;
  v_demo_reversal jsonb := NULL;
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
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'BOOKING_NOT_FOUND');
  END IF;

  IF v_b.status = 'cancelled' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'ALREADY_CANCELLED');
  END IF;
  IF v_b.status NOT IN ('pending_payment', 'confirmed') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'CANNOT_CANCEL_STATUS', 'currentStatus', v_b.status);
  END IF;

  -- Existing proposed demo policy R06: >=2h before start = 0%, <2h = 20%.
  v_hours_until := EXTRACT(EPOCH FROM (v_b.starts_at - now())) / 3600.0;
  IF v_b.status = 'confirmed' AND v_hours_until < 2.0 THEN
    v_fee := ROUND(v_b.total_amount * 0.20, 0);
  END IF;

  -- Validate the financial state before any writes. A single approved demo
  -- payment must match the booking; never distribute a fee over ambiguous rows.
  PERFORM 1 FROM public.payments p WHERE p.booking_id = v_b.id ORDER BY p.id FOR UPDATE;
  SELECT COUNT(*) INTO v_approved_count FROM public.payments p
    WHERE p.booking_id = v_b.id AND p.status = 'approved';
  IF v_approved_count > 1 OR (v_b.status='confirmed' AND v_b.payment_method='demo_simulated' AND v_approved_count<>1) THEN
    RETURN jsonb_build_object('ok',false,'code','PAYMENT_LEDGER_INCONSISTENT');
  END IF;
  IF v_approved_count = 1 THEN
    SELECT * INTO STRICT v_payment FROM public.payments p
      WHERE p.booking_id = v_b.id AND p.status = 'approved';
    IF v_payment.provider <> 'demo_simulated' OR NOT v_payment.is_test
      OR v_payment.mp_payment_id IS NOT NULL OR v_payment.mp_preference_id IS NOT NULL THEN
      RETURN jsonb_build_object('ok',false,'code','PAYMENT_VERIFICATION_REQUIRED');
    END IF;
    IF v_b.status <> 'confirmed' OR v_b.payment_method <> 'demo_simulated'
      OR v_payment.amount IS DISTINCT FROM v_b.total_amount
      OR v_payment.currency IS DISTINCT FROM v_b.currency
      OR v_fee < 0 OR v_fee > v_payment.amount
      OR EXISTS (SELECT 1 FROM public.payments p WHERE p.booking_id=v_b.id AND p.status='pending') THEN
      RETURN jsonb_build_object('ok',false,'code','PAYMENT_LEDGER_INCONSISTENT');
    END IF;
    v_demo_reversal := jsonb_build_object(
      'original_amount',v_payment.amount,'reversed_amount',v_payment.amount-v_fee,
      'retained_amount',v_fee,'currency',v_payment.currency,
      'is_test',true,'real_payment',false,'externally_verified',false);
  END IF;

  UPDATE public.bookings SET status='cancelled',hold_expires_at=NULL,
    cancelled_at=now(),cancellation_reason=v_reason,cancellation_fee_amount=v_fee,updated_at=now()
    WHERE id=v_b.id;
  UPDATE public.booking_access_tokens SET revoked_at=now()
    WHERE booking_id=v_b.id AND revoked_at IS NULL;

  -- Record exactly one event per pending payment transition, not per retry.
  WITH changed AS (
    UPDATE public.payments SET status='cancelled',updated_at=now()
      WHERE booking_id=v_b.id AND status='pending' RETURNING id
  )
  INSERT INTO public.payment_events(payment_id,event_type,raw_status,processed_at)
    SELECT id,'payment_cancelled','cancelled',now() FROM changed;

  IF v_demo_reversal IS NOT NULL THEN
    UPDATE public.payments SET status='refunded',
      demo_reversed_amount=v_payment.amount-v_fee,demo_retained_amount=v_fee,
      metadata=COALESCE(metadata,'{}'::jsonb)||jsonb_build_object('demo_reversal',v_demo_reversal),
      updated_at=now() WHERE id=v_payment.id AND status='approved';
    IF NOT FOUND THEN RAISE EXCEPTION 'Demo reversal lost locked payment'; END IF;
    INSERT INTO public.payment_events(payment_id,event_type,raw_status,processed_at)
      VALUES(v_payment.id,'demo_simulated_reversal',
        CASE WHEN v_fee=0 THEN 'refunded_simulated_full' ELSE 'refunded_simulated_partial' END,now());
    INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details)
      VALUES(v_uid,'payment.demo_reversed','payment',v_payment.id,
        v_demo_reversal||jsonb_build_object('booking_id',v_b.id));
  END IF;

  INSERT INTO public.booking_events(booking_id,actor_id,event_type,details)
    VALUES(v_b.id,v_uid,'cancelled',jsonb_build_object(
      'reason',v_reason,'previous_status',v_b.status,'cancellation_fee_ars',v_fee,
      'policy_note','Proposed R06 policy (0% >=2h prior, 20% <2h prior; demo only)',
      'demo_reversal',v_demo_reversal));
  INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details)
    VALUES(v_uid,'booking.cancelled','booking',v_b.id,
      jsonb_build_object('booking_code',v_b.booking_code,'fee_ars',v_fee,'reason',v_reason,
        'demo_reversal',v_demo_reversal));
  RETURN jsonb_build_object('ok',true,'code','OK','bookingId',v_b.id,
    'bookingCode',v_b.booking_code,'facilityName',v_fac.name,'status','cancelled',
    'cancelledAt',now(),'cancellationFeeArs',v_fee,'demoReversal',v_demo_reversal);
END;
$$;

-- Preserve analytics keys and monthly/frequent grouping fixed in migration 06.
-- Do not infer amounts for historical cancelled-approved or refunded rows.
CREATE OR REPLACE FUNCTION public.pf_get_my_analytics()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_summary jsonb;
  v_monthly jsonb;
  v_frequent jsonb;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('ok',false,'code','AUTH_REQUIRED'); END IF;
  SELECT jsonb_build_object(
    'totalBookings',COUNT(*),
    'activeOrConfirmedCount',COUNT(*) FILTER (WHERE b.status IN ('confirmed','checked_in')),
    'completedOperationalCount',COUNT(*) FILTER (WHERE b.status='completed'),
    'cancelledCount',COUNT(*) FILTER (WHERE b.status IN ('cancelled','expired','no_show')),
    'bookedEstimatedArs',COALESCE(SUM(b.total_amount) FILTER (WHERE b.status IN ('pending_payment','confirmed','checked_in','completed')),0),
    'amountPendingArs',COALESCE((SELECT SUM(p.amount) FROM public.payments p JOIN public.bookings bp ON bp.id=p.booking_id
      WHERE bp.user_id=v_uid AND p.status='pending'),0),
    'simulatedPaidArs',COALESCE((SELECT SUM(p.amount) FROM public.payments p JOIN public.bookings bp ON bp.id=p.booking_id
      WHERE bp.user_id=v_uid AND p.provider='demo_simulated' AND p.is_test AND p.status='approved'
      AND bp.status NOT IN ('cancelled','expired','no_show')),0),
    'externallyApprovedArs',COALESCE((SELECT SUM(p.amount) FROM public.payments p JOIN public.bookings bp ON bp.id=p.booking_id
      WHERE bp.user_id=v_uid AND p.provider='mercado_pago' AND NOT p.is_test AND p.status='approved'),0),
    'refundedArs',COALESCE((SELECT SUM(p.demo_reversed_amount) FROM public.payments p JOIN public.bookings bp ON bp.id=p.booking_id
      WHERE bp.user_id=v_uid AND p.provider='demo_simulated' AND p.is_test AND p.status='refunded'),0),
    'simulatedReversedArs',COALESCE((SELECT SUM(p.demo_reversed_amount) FROM public.payments p JOIN public.bookings bp ON bp.id=p.booking_id
      WHERE bp.user_id=v_uid AND p.provider='demo_simulated' AND p.is_test AND p.status='refunded'),0),
    'simulatedRetainedArs',COALESCE((SELECT SUM(p.demo_retained_amount) FROM public.payments p JOIN public.bookings bp ON bp.id=p.booking_id
      WHERE bp.user_id=v_uid AND p.provider='demo_simulated' AND p.is_test AND p.status='refunded'),0),
    'unreconciledDemoCancelledArs',COALESCE((SELECT SUM(p.amount) FROM public.payments p JOIN public.bookings bp ON bp.id=p.booking_id
      WHERE bp.user_id=v_uid AND p.provider='demo_simulated' AND p.is_test
      AND ((p.status='approved' AND bp.status IN ('cancelled','expired','no_show')) OR (p.status='refunded' AND p.demo_reversed_amount IS NULL))),0),
    'actualParkedHours',NULL,
    'actualParkedHoursAvailable',false,
    'bookedEstimatedHours',COALESCE(ROUND(SUM(EXTRACT(EPOCH FROM (b.ends_at-b.starts_at))/3600.0)
      FILTER (WHERE b.status IN ('confirmed','checked_in','completed'))::numeric,2),0)
  ) INTO v_summary FROM public.bookings b WHERE b.user_id=v_uid;

  SELECT COALESCE(jsonb_agg(m ORDER BY m->>'month' DESC),'[]'::jsonb) INTO v_monthly
  FROM (
    SELECT jsonb_build_object('month',to_char(starts_at AT TIME ZONE 'America/Argentina/Buenos_Aires','YYYY-MM'),
      'bookingCount',COUNT(*),'bookedEstimatedArs',COALESCE(SUM(total_amount),0),
      'bookedHours',COALESCE(ROUND(SUM(EXTRACT(EPOCH FROM (ends_at-starts_at))/3600.0)::numeric,2),0)) AS m
    FROM public.bookings WHERE user_id=v_uid AND status IN ('confirmed','checked_in','completed')
    GROUP BY to_char(starts_at AT TIME ZONE 'America/Argentina/Buenos_Aires','YYYY-MM')
  ) sub;
  SELECT COALESCE(jsonb_agg(x ORDER BY (x->>'visits')::int DESC),'[]'::jsonb) INTO v_frequent
  FROM (
    SELECT jsonb_build_object('facilitySlug',f.slug,'facilityName',f.name,'visits',COUNT(*),
      'totalArs',COALESCE(SUM(b.total_amount),0)) AS x
    FROM public.bookings b JOIN public.parking_facilities f ON f.id=b.facility_id
    WHERE b.user_id=v_uid AND b.status IN ('confirmed','checked_in','completed')
    GROUP BY f.slug,f.name ORDER BY COUNT(*) DESC LIMIT 5
  ) sub;
  RETURN jsonb_build_object('ok',true,'code','OK',
    'provenanceNote','Booked and pending amounts are estimates. Demo paid, reversed and retained amounts are internal simulations, not real charges or external refunds. Historical unresolved amounts are not counted as reversed. refundedArs is a legacy alias for known demo reversals. Effective parking duration is unavailable until Sprint 3.',
    'summary',v_summary,'monthly',v_monthly,'frequentGarages',v_frequent);
END;
$function$;

-- Existing ownership/role restrictions are maintained on replaced RPCs.
-- No direct table grants are added; no RLS policies are changed.
NOTIFY pgrst, 'reload schema';
COMMIT;
