-- LOCAL ISOLATED SUPABASE/POSTGRESQL ONLY. Never run on shared/remote backend.
-- Requires baseline seed/QA catalog, migrations 05/06/08, and migration 09.
-- Run using psql -X -v ON_ERROR_STOP=1 against a verified local socket/localhost.
BEGIN;
CREATE TEMP TABLE fa_results(id text PRIMARY KEY, status text, detail text) ON COMMIT DROP;
DO $$
DECLARE
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid();
  fac uuid; va uuid; vb uuid; bid uuid; pay_id uuid;
  hold jsonb; res jsonb; q jsonb; analytics jsonb;
  start_full timestamptz := date_trunc('hour',now()) + interval '8 hours';
  start_partial timestamptz := now() + interval '45 minutes';
  start_quote timestamptz := date_trunc('hour',now()) + interval '12 hours';
  start_pending timestamptz := date_trunc('hour',now()) + interval '16 hours';
  start_legacy timestamptz := date_trunc('hour',now()) + interval '20 hours';
  start_external timestamptz := date_trunc('hour',now()) + interval '24 hours';
  orig numeric; fee numeric; full_amount numeric; partial_amount numeric;
  legacy_amount numeric; original_end timestamptz; p public.payments%ROWTYPE;
  cnt integer;
BEGIN
  SELECT id INTO fac FROM public.parking_facilities WHERE slug='qa-cap1-24h';
  IF fac IS NULL THEN RAISE EXCEPTION 'Missing isolated QA fixture qa-cap1-24h'; END IF;
  INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
    (ua,'qa_fa_'||ua||'@example.invalid','{"full_name":"QA FA A"}'),
    (ub,'qa_fa_'||ub||'@example.invalid','{"full_name":"QA FA B"}');
  INSERT INTO public.vehicles(user_id,plate,make,model,color,vehicle_type,height_m,is_default)
    VALUES(ua,'QAF 100','QA','Test','Gray','car',1.45,true) RETURNING id INTO va;
  INSERT INTO public.vehicles(user_id,plate,make,model,color,vehicle_type,height_m,is_default)
    VALUES(ub,'QAF 200','QA','Test','Gray','car',1.45,true) RETURNING id INTO vb;
  PERFORM set_config('request.jwt.claims',json_build_object('sub',ua::text,'role','authenticated')::text,true);
  PERFORM set_config('request.jwt.claim.sub',ua::text,true);

  IF NOT has_function_privilege('authenticated','public.pf_extend_booking(uuid,timestamptz)','EXECUTE')
    OR has_function_privilege('anon','public.pf_extend_booking(uuid,timestamptz)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.pf_extend_booking(uuid,uuid)','EXECUTE')
    OR has_function_privilege('anon','public.pf_extend_booking(uuid,uuid)','EXECUTE')
    OR has_table_privilege('authenticated','public.payments','UPDATE') THEN
    RAISE EXCEPTION 'RPC grants or payment write privilege regression';
  END IF;
  INSERT INTO fa_results VALUES('FA-T01','PASS','Named overloads retain authenticated-only access; no direct payment update');

  hold:=public.pf_create_booking_hold(fac,va,start_quote,start_quote+interval '1 hour','pay_at_garage',gen_random_uuid());
  IF (hold->>'ok')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'Quote fixture hold: %',hold; END IF;
  bid:=(hold->'booking'->>'id')::uuid;
  res:=public.pf_confirm_booking_demo(bid,'pay_at_garage');
  IF (res->>'ok')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'Quote fixture confirmation: %',res; END IF;
  SELECT ends_at,total_amount INTO original_end,orig FROM public.bookings WHERE id=bid;
  res:=public.pf_extend_booking(bid,(start_quote+interval '2 hours')::timestamptz);
  IF res->>'code' IS DISTINCT FROM 'CLIENT_UPDATE_REQUIRED' OR (res->>'ok')::boolean IS DISTINCT FROM false
    OR (SELECT ends_at FROM public.bookings WHERE id=bid) IS DISTINCT FROM original_end
    OR (SELECT total_amount FROM public.bookings WHERE id=bid) IS DISTINCT FROM orig
    OR EXISTS(SELECT 1 FROM public.booking_events WHERE booking_id=bid AND event_type='extended') THEN
    RAISE EXCEPTION 'Legacy overload mutated booking: %',res;
  END IF;
  INSERT INTO fa_results VALUES('FA-T02','PASS','Legacy timestamp returns upgrade required and no booking mutation');
  q:=public.pf_preview_booking_extension(bid,start_quote+interval '2 hours');
  IF (q->>'ok')::boolean IS DISTINCT FROM true OR q->>'quoteId' IS NULL THEN RAISE EXCEPTION 'Quote fixture: %',q; END IF;
  res:=public.pf_extend_booking(bid,(q->>'quoteId')::uuid);
  IF (res->>'ok')::boolean IS DISTINCT FROM true OR (SELECT ends_at FROM public.bookings WHERE id=bid) IS DISTINCT FROM start_quote+interval '2 hours' THEN RAISE EXCEPTION 'Quote acceptance: %',res; END IF;
  res:=public.pf_extend_booking(bid,(q->>'quoteId')::uuid);
  IF (res->>'ok')::boolean IS DISTINCT FROM true OR (SELECT count(*) FROM public.booking_events WHERE booking_id=bid AND event_type='extended')<>1 THEN RAISE EXCEPTION 'Quote replay: %',res; END IF;
  INSERT INTO fa_results VALUES('FA-T03','PASS','Existing quote UUID path applies one extension and replay is idempotent');

  hold:=public.pf_create_booking_hold(fac,va,start_pending,start_pending+interval '1 hour','pay_at_garage',gen_random_uuid());
  IF (hold->>'ok')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'Pending fixture: %',hold; END IF;
  bid:=(hold->'booking'->>'id')::uuid;
  res:=public.pf_confirm_booking_demo(bid,'pay_at_garage');
  IF (res->>'ok')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'Pending confirmation: %',res; END IF;
  SELECT id INTO STRICT pay_id FROM public.payments WHERE booking_id=bid;
  res:=public.pf_cancel_booking(bid,'qa_pending');
  IF (res->>'ok')::boolean IS DISTINCT FROM true OR (SELECT status FROM public.payments WHERE id=pay_id) IS DISTINCT FROM 'cancelled'
    OR (SELECT status FROM public.bookings WHERE id=bid) IS DISTINCT FROM 'cancelled'
    OR (SELECT count(*) FROM public.payment_events WHERE payment_id=pay_id AND event_type='payment_cancelled')<>1
    OR (SELECT demo_reversed_amount FROM public.payments WHERE id=pay_id) IS NOT NULL THEN RAISE EXCEPTION 'Pending cancellation: %',res; END IF;
  -- Same isolated one-space interval can be held again after cancellation.
  hold:=public.pf_create_booking_hold(fac,va,start_pending,start_pending+interval '1 hour','pay_at_garage',gen_random_uuid());
  IF (hold->>'ok')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'Capacity not released: %',hold; END IF;
  res:=public.pf_cancel_booking((hold->'booking'->>'id')::uuid,'qa_release');
  IF (res->>'ok')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'Fixture cleanup: %',res; END IF;
  INSERT INTO fa_results VALUES('FA-T04','PASS','Pending payment cancelled, event recorded and single bay reusable');

  hold:=public.pf_create_booking_hold(fac,va,start_full,start_full+interval '1 hour','demo_simulated',gen_random_uuid());
  IF (hold->>'ok')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'Full demo fixture: %',hold; END IF;
  bid:=(hold->'booking'->>'id')::uuid; res:=public.pf_confirm_booking_demo(bid,'demo_simulated');
  IF (res->>'ok')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'Demo confirmation: %',res; END IF;
  SELECT amount INTO STRICT full_amount FROM public.payments WHERE booking_id=bid;
  res:=public.pf_cancel_booking(bid,'qa_full');
  SELECT * INTO STRICT p FROM public.payments WHERE booking_id=bid;
  IF (res->>'ok')::boolean IS DISTINCT FROM true OR p.status IS DISTINCT FROM 'refunded'
    OR p.amount IS DISTINCT FROM full_amount OR p.demo_reversed_amount IS DISTINCT FROM full_amount
    OR p.demo_retained_amount IS DISTINCT FROM 0::numeric OR p.is_test IS DISTINCT FROM true
    OR p.metadata->'demo_reversal'->>'real_payment' IS DISTINCT FROM 'false'
    OR (SELECT count(*) FROM public.payment_events WHERE payment_id=p.id AND event_type='demo_simulated_reversal' AND raw_status='refunded_simulated_full')<>1
    OR (SELECT count(*) FROM public.audit_logs WHERE entity_id=p.id AND action='payment.demo_reversed')<>1 THEN RAISE EXCEPTION 'Full reversal mismatch: %',res; END IF;
  INSERT INTO fa_results VALUES('FA-T05','PASS','Full simulated reversal retains original amount and audit evidence');
  res:=public.pf_cancel_booking(bid,'qa_retry');
  IF res->>'code' IS DISTINCT FROM 'ALREADY_CANCELLED'
    OR (SELECT count(*) FROM public.payment_events WHERE payment_id=p.id AND event_type='demo_simulated_reversal')<>1
    OR (SELECT count(*) FROM public.audit_logs WHERE entity_id=p.id AND action='payment.demo_reversed')<>1 THEN RAISE EXCEPTION 'Duplicate reversal: %',res; END IF;
  INSERT INTO fa_results VALUES('FA-T06','PASS','Repeated cancellation has no duplicate reversal/event/audit');

  hold:=public.pf_create_booking_hold(fac,va,start_partial,start_partial+interval '1 hour','demo_simulated',gen_random_uuid());
  IF (hold->>'ok')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'Partial fixture: %',hold; END IF;
  bid:=(hold->'booking'->>'id')::uuid; res:=public.pf_confirm_booking_demo(bid,'demo_simulated');
  IF (res->>'ok')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'Partial confirmation: %',res; END IF;
  SELECT amount INTO STRICT partial_amount FROM public.payments WHERE booking_id=bid;
  fee:=round(partial_amount*0.20,0);
  PERFORM set_config('request.jwt.claims',json_build_object('sub',ub::text,'role','authenticated')::text,true);
  PERFORM set_config('request.jwt.claim.sub',ub::text,true);
  res:=public.pf_cancel_booking(bid,'qa_other_user');
  IF res->>'code' IS DISTINCT FROM 'BOOKING_NOT_FOUND' OR (SELECT status FROM public.bookings WHERE id=bid) IS DISTINCT FROM 'confirmed' THEN RAISE EXCEPTION 'Cross-user cancellation: %',res; END IF;
  INSERT INTO fa_results VALUES('FA-T07','PASS','Other user cannot cancel or reverse the booking');
  PERFORM set_config('request.jwt.claims',json_build_object('sub',ua::text,'role','authenticated')::text,true);
  PERFORM set_config('request.jwt.claim.sub',ua::text,true);
  res:=public.pf_cancel_booking(bid,'qa_partial');
  SELECT * INTO STRICT p FROM public.payments WHERE booking_id=bid;
  IF (res->>'ok')::boolean IS DISTINCT FROM true OR p.status IS DISTINCT FROM 'refunded'
    OR p.amount IS DISTINCT FROM partial_amount OR p.demo_reversed_amount IS DISTINCT FROM partial_amount-fee
    OR p.demo_retained_amount IS DISTINCT FROM fee
    OR (SELECT cancellation_fee_amount FROM public.bookings WHERE id=bid) IS DISTINCT FROM fee
    OR (SELECT count(*) FROM public.payment_events WHERE payment_id=p.id AND event_type='demo_simulated_reversal' AND raw_status='refunded_simulated_partial')<>1 THEN RAISE EXCEPTION 'Partial reversal mismatch: %',res; END IF;
  INSERT INTO fa_results VALUES('FA-T08','PASS','Partial simulated reversal equals original minus existing demo fee');

  -- Synthetic reconstruction of historical unreconciled approved demo, not a data repair.
  hold:=public.pf_create_booking_hold(fac,va,start_legacy,start_legacy+interval '1 hour','demo_simulated',gen_random_uuid());
  IF (hold->>'ok')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'Historical fixture: %',hold; END IF;
  bid:=(hold->'booking'->>'id')::uuid; res:=public.pf_confirm_booking_demo(bid,'demo_simulated');
  IF (res->>'ok')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'Historical confirmation: %',res; END IF;
  UPDATE public.bookings SET status='cancelled',cancelled_at=now(),hold_expires_at=NULL WHERE id=bid;
  SELECT amount INTO STRICT legacy_amount FROM public.payments WHERE booking_id=bid;
  analytics:=public.pf_get_my_analytics();
  IF (analytics->'summary'->>'simulatedReversedArs')::numeric IS DISTINCT FROM full_amount+partial_amount-fee
    OR (analytics->'summary'->>'refundedArs')::numeric IS DISTINCT FROM full_amount+partial_amount-fee
    OR (analytics->'summary'->>'simulatedRetainedArs')::numeric IS DISTINCT FROM fee
    OR (analytics->'summary'->>'unreconciledDemoCancelledArs')::numeric IS DISTINCT FROM legacy_amount
    OR (analytics->'summary'->>'simulatedPaidArs')::numeric IS DISTINCT FROM 0::numeric
    OR (SELECT status FROM public.payments WHERE booking_id=bid) IS DISTINCT FROM 'approved' THEN RAISE EXCEPTION 'Analytics mismatch: %',analytics; END IF;
  INSERT INTO fa_results VALUES('FA-T09','PASS','Analytics use actual simulated reversal, separate fee and historical unresolved amount');

  -- Artificial external-approved fixture in local rollback only; no provider traffic.
  hold:=public.pf_create_booking_hold(fac,va,start_external,start_external+interval '1 hour','demo_simulated',gen_random_uuid());
  IF (hold->>'ok')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'External fixture: %',hold; END IF;
  bid:=(hold->'booking'->>'id')::uuid; res:=public.pf_confirm_booking_demo(bid,'demo_simulated');
  IF (res->>'ok')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'External fixture confirmation: %',res; END IF;
  UPDATE public.payments SET provider='mercado_pago' WHERE booking_id=bid;
  res:=public.pf_cancel_booking(bid,'qa_external');
  IF res->>'code' IS DISTINCT FROM 'PAYMENT_VERIFICATION_REQUIRED' OR (SELECT status FROM public.bookings WHERE id=bid) IS DISTINCT FROM 'confirmed'
    OR (SELECT status FROM public.payments WHERE booking_id=bid) IS DISTINCT FROM 'approved'
    OR (SELECT demo_reversed_amount FROM public.payments WHERE booking_id=bid) IS NOT NULL THEN RAISE EXCEPTION 'External payment changed: %',res; END IF;
  res:=public.pf_create_booking_hold(fac,va,start_external+interval '2 hours',start_external+interval '3 hours','mercado_pago',gen_random_uuid());
  IF res->>'code' IS DISTINCT FROM 'PAYMENT_METHOD_NOT_AVAILABLE' THEN RAISE EXCEPTION 'MP unexpectedly enabled: %',res; END IF;
  INSERT INTO fa_results VALUES('FA-T10','PASS','External-approved fixture not reversed; Mercado Pago remains disabled');
END $$;
SELECT * FROM fa_results ORDER BY id;
ROLLBACK;
