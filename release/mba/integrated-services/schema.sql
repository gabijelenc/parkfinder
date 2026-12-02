-- Additive academic services integration. Original parking/payment/UUID functions are not replaced.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE SCHEMA pf_services_private;
REVOKE ALL ON SCHEMA pf_services_private FROM PUBLIC,anon,authenticated;
CREATE TABLE public.booking_service_catalog (
 facility_id uuid NOT NULL REFERENCES public.parking_facilities(id), code text NOT NULL,
 label text NOT NULL, amount numeric(12,2) NOT NULL CHECK(amount>=0),duration integer NOT NULL CHECK(duration>0),
 buffer integer NOT NULL CHECK(buffer>=0),capacity integer NOT NULL CHECK(capacity>0),resource text NOT NULL,
 meta jsonb NOT NULL,enabled boolean NOT NULL DEFAULT true,PRIMARY KEY(facility_id,code));
CREATE TABLE pf_services_private.vehicle_profiles(key text PRIMARY KEY,profile jsonb NOT NULL);
ALTER TABLE pf_services_private.vehicle_profiles ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.booking_service_quotes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),booking_id uuid NOT NULL REFERENCES public.bookings(id),
 user_id uuid NOT NULL REFERENCES auth.users(id), request jsonb NOT NULL,items jsonb NOT NULL,
 total numeric(12,2) NOT NULL CHECK(total>=0),expires_at timestamptz NOT NULL,confirmed_at timestamptz);
CREATE INDEX booking_service_quotes_owner ON public.booking_service_quotes(user_id,booking_id);
CREATE UNIQUE INDEX booking_service_quotes_one_confirmation ON public.booking_service_quotes(booking_id) WHERE confirmed_at IS NOT NULL;
CREATE TABLE public.booking_service_orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),booking_id uuid NOT NULL REFERENCES public.bookings(id),
 quote_id uuid NOT NULL REFERENCES public.booking_service_quotes(id),facility_id uuid NOT NULL REFERENCES public.parking_facilities(id),
 user_id uuid NOT NULL REFERENCES auth.users(id),code text NOT NULL,label text NOT NULL,
 resource text NOT NULL,starts_at timestamptz NOT NULL,ends_at timestamptz NOT NULL CHECK(ends_at>starts_at),
 amount numeric(12,2) NOT NULL CHECK(amount>=0),retained_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK(retained_amount>=0 AND retained_amount<=amount),
 reversed_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK(reversed_amount>=0 AND reversed_amount<=amount),
 payment_method text NOT NULL CHECK(payment_method IN('pay_at_garage','demo_simulated')),
 status text NOT NULL DEFAULT 'reserved' CHECK(status IN('reserved','in_progress','completed','interrupted','cancelled')),
 consent_access boolean NOT NULL,consent_movement boolean NOT NULL,snapshot jsonb NOT NULL,
 started_at timestamptz,updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(booking_id,code));
CREATE INDEX booking_service_orders_owner ON public.booking_service_orders(user_id,booking_id);
CREATE INDEX booking_service_resource_interval ON public.booking_service_orders(facility_id,resource,starts_at,ends_at);
ALTER TABLE public.booking_service_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_service_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_service_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.booking_service_catalog,public.booking_service_quotes,public.booking_service_orders FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.booking_service_catalog TO anon,authenticated;
CREATE POLICY public_enabled_service_catalog ON public.booking_service_catalog FOR SELECT TO anon,authenticated USING(enabled);
GRANT SELECT ON public.booking_service_quotes,public.booking_service_orders TO authenticated;
CREATE POLICY owner_service_quotes ON public.booking_service_quotes FOR SELECT TO authenticated USING(user_id=(select auth.uid()));
CREATE POLICY owner_or_assigned_service_orders ON public.booking_service_orders FOR SELECT TO authenticated USING(
 user_id=(select auth.uid()) OR (EXISTS(SELECT FROM public.user_roles WHERE user_id=(select auth.uid()) AND role='operator') AND EXISTS(SELECT FROM public.operator_assignments a WHERE a.user_id=(select auth.uid()) AND a.facility_id=booking_service_orders.facility_id)));

CREATE FUNCTION public.pf_services_catalog(p_facility_id uuid DEFAULT NULL) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT jsonb_build_object('ok',true,'offers',coalesce((SELECT jsonb_agg(to_jsonb(c)) FROM public.booking_service_catalog c WHERE c.enabled AND (p_facility_id IS NULL OR c.facility_id=p_facility_id)),'[]'::jsonb),'profiles',(SELECT jsonb_object_agg(key,profile) FROM pf_services_private.vehicle_profiles));
$$;

CREATE FUNCTION pf_services_private.calculate(p_booking_id uuid,p_codes text[],p_profile text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE b record;c record;v record;pr jsonb;items jsonb:='[]';i jsonb;n integer;st timestamptz;en timestamptz;total numeric:=0;price numeric;factor numeric;mins numeric;kwh numeric;power numeric;needed numeric;vt text;access_c boolean:=false;move_c boolean:=false;
BEGIN
 SELECT * INTO b FROM public.bookings WHERE id=p_booking_id AND user_id=auth.uid();
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'code','BOOKING_NOT_FOUND');END IF;
 IF b.status<>'pending_payment' OR b.hold_expires_at<=now() THEN RETURN jsonb_build_object('ok',false,'code','HOLD_EXPIRED');END IF;
 IF cardinality(p_codes)>2 OR (SELECT count(*) FROM unnest(p_codes))<>(SELECT count(DISTINCT x) FROM unnest(p_codes) x) OR (SELECT count(*) FROM unnest(p_codes) x WHERE x NOT LIKE 'ev:%')>1 OR (SELECT count(*) FROM unnest(p_codes) x WHERE x LIKE 'ev:%')>1 THEN RETURN jsonb_build_object('ok',false,'code','INCOMPATIBLE_SERVICES');END IF;
 SELECT * INTO v FROM public.vehicles WHERE id=b.vehicle_id AND user_id=b.user_id;
 vt:=v.vehicle_type;st:=b.starts_at;
 FOR c IN SELECT cat.* FROM unnest(p_codes) x JOIN public.booking_service_catalog cat ON cat.facility_id=b.facility_id AND cat.code=x ORDER BY (cat.code LIKE 'ev:%'),cat.code LOOP
  IF NOT c.enabled THEN RETURN jsonb_build_object('ok',false,'code','SERVICE_UNAVAILABLE');END IF;
  IF c.code LIKE 'ev:%' THEN
   SELECT profile INTO pr FROM pf_services_private.vehicle_profiles WHERE key=p_profile;
   IF pr IS NULL OR pr->>'powertrain' NOT IN('bev','phev') OR pr->>'vehicleType'<>vt OR NOT (c.meta->'supportedVehicleTypes' ? vt) OR v.height_m>(c.meta->>'maxHeightM')::numeric OR NOT ((pr->>'connectorType')=(c.meta->>'connectorType') OR (pr->>'connectorType'='ccs2' AND c.meta->>'connectorType'='type2')) THEN RETURN jsonb_build_object('ok',false,'code','EV_VEHICLE_INCOMPATIBLE');END IF;
   mins:=extract(epoch FROM (b.ends_at-st))/60;
   IF mins<30 THEN RETURN jsonb_build_object('ok',false,'code','SERVICE_DURATION_EXCEEDS_STAY');END IF;
   power:=round(least((c.meta->>'nominalKw')::numeric,CASE WHEN c.meta->>'currentType'='DC' THEN (pr->>'maxDcKw')::numeric ELSE (pr->>'maxAcKw')::numeric END)*0.90,2);
   IF power<=0 THEN RETURN jsonb_build_object('ok',false,'code','EV_VEHICLE_INCOMPATIBLE');END IF;
   needed:=greatest(0,((pr->>'targetSocPct')::numeric-(pr->>'currentSocPct')::numeric)/100*(pr->>'batteryKwh')::numeric);
   kwh:=round(least(needed,power*(mins-5)/60),1);
   price:=round(kwh*(c.meta->>'pricePerKwhArs')::numeric+(c.meta->>'sessionFeeArs')::numeric,0);en:=b.ends_at;move_c:=true;
  ELSE
   IF NOT (c.meta->'supportedVehicles' ? vt) THEN RETURN jsonb_build_object('ok',false,'code','SERVICE_VEHICLE_INCOMPATIBLE');END IF;
   factor:=(c.meta->'vehiclePriceFactors'->>vt)::numeric;price:=round(c.amount*factor,0);
   en:=st+make_interval(mins=>c.duration+c.buffer);
   IF en>b.ends_at THEN RETURN jsonb_build_object('ok',false,'code','SERVICE_DURATION_EXCEEDS_STAY');END IF;
   access_c:=access_c OR (c.meta->>'requiresVehicleAccessConsent')::boolean;move_c:=move_c OR (c.meta->>'requiresVehicleMovementConsent')::boolean;
  END IF;
  -- Capacity is independent of the physical parking inventory. Half-open intervals; facility lock at confirmation serializes allocation.
  SELECT count(*) INTO n FROM public.booking_service_orders o WHERE o.facility_id=b.facility_id AND o.resource=c.resource AND o.status IN('reserved','in_progress') AND o.starts_at<en AND o.ends_at>st;
  IF n>=(SELECT min(capacity) FROM public.booking_service_catalog WHERE facility_id=b.facility_id AND resource=c.resource AND enabled) THEN RETURN jsonb_build_object('ok',false,'code','SERVICE_RESOURCE_FULL');END IF;
  i:=jsonb_build_object('code',c.code,'label',c.label,'resource',c.resource,'startsAt',st,'endsAt',en,'amount',price,'estimatedKwh',CASE WHEN c.code LIKE 'ev:%' THEN kwh ELSE NULL END,'profile',CASE WHEN c.code LIKE 'ev:%' THEN p_profile ELSE NULL END,'simulated',true);
  items:=items||jsonb_build_array(i);total:=total+price;st:=en;
 END LOOP;
 IF jsonb_array_length(items)<>coalesce(cardinality(p_codes),0) THEN RETURN jsonb_build_object('ok',false,'code','SERVICE_NOT_OFFERED');END IF;
 RETURN jsonb_build_object('ok',true,'items',items,'servicesTotal',total,'parkingTotal',b.total_amount,'grandTotal',b.total_amount+total,'requiresAccessConsent',access_c,'requiresMovementConsent',move_c);
END $$;

CREATE FUNCTION public.pf_quote_booking_services(p_booking_id uuid,p_codes text[] DEFAULT '{}',p_ev_profile text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE r jsonb;q uuid;
BEGIN
 IF auth.uid() IS NULL THEN RETURN jsonb_build_object('ok',false,'code','AUTH_REQUIRED');END IF;
 r:=pf_services_private.calculate(p_booking_id,coalesce(p_codes,'{}'),p_ev_profile);IF NOT (r->>'ok')::boolean THEN RETURN r;END IF;
 INSERT INTO public.booking_service_quotes(booking_id,user_id,request,items,total,expires_at) SELECT p_booking_id,auth.uid(),jsonb_build_object('codes',coalesce(p_codes,'{}'),'profile',p_ev_profile),r->'items',(r->>'servicesTotal')::numeric,least(now()+interval '5 minutes',hold_expires_at) FROM public.bookings WHERE id=p_booking_id RETURNING id INTO q;
 RETURN r||jsonb_build_object('quoteId',q,'expiresAt',(SELECT expires_at FROM public.booking_service_quotes WHERE id=q));
END $$;

CREATE FUNCTION public.pf_my_booking_services(p_facility_id uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE rows jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RETURN jsonb_build_object('ok',false,'code','AUTH_REQUIRED');END IF;
 IF p_facility_id IS NOT NULL AND (NOT EXISTS(SELECT FROM public.user_roles WHERE user_id=auth.uid() AND role='operator') OR NOT EXISTS(SELECT FROM public.operator_assignments WHERE user_id=auth.uid() AND facility_id=p_facility_id)) THEN RETURN jsonb_build_object('ok',false,'code','FOREIGN_FACILITY');END IF;
 SELECT coalesce(jsonb_agg(x),'[]') INTO rows FROM (SELECT o.booking_id AS "bookingId",sum(o.amount) AS "servicesTotal",sum(o.retained_amount) AS "retainedAmount",sum(o.reversed_amount) AS "reversedAmount",jsonb_agg(jsonb_build_object('id',o.id,'code',o.code,'label',o.label,'amount',o.amount,'status',o.status,'retainedAmount',o.retained_amount,'reversedAmount',o.reversed_amount,'startsAt',o.starts_at,'endsAt',o.ends_at,'estimatedKwh',o.snapshot->'estimatedKwh') ORDER BY o.starts_at,o.code) AS items FROM public.booking_service_orders o WHERE (p_facility_id IS NULL AND o.user_id=auth.uid()) OR (p_facility_id IS NOT NULL AND o.facility_id=p_facility_id) GROUP BY o.booking_id) x;
 RETURN jsonb_build_object('ok',true,'packages',rows);
END $$;

CREATE FUNCTION public.pf_confirm_booking_with_services(p_booking_id uuid,p_quote_id uuid,p_payment_method text DEFAULT NULL,p_consent_access boolean DEFAULT false,p_consent_movement boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE b record;q record;r jsonb;original jsonb;i jsonb;
BEGIN
 SELECT * INTO b FROM public.bookings WHERE id=p_booking_id AND user_id=auth.uid();IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'code','BOOKING_NOT_FOUND');END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(b.facility_id::text,0));PERFORM 1 FROM public.parking_facilities WHERE id=b.facility_id FOR UPDATE;
 SELECT * INTO b FROM public.bookings WHERE id=p_booking_id AND user_id=auth.uid() FOR UPDATE;
 SELECT * INTO q FROM public.booking_service_quotes WHERE id=p_quote_id AND booking_id=p_booking_id AND user_id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'code','SERVICE_QUOTE_REQUIRED');END IF;
 IF q.confirmed_at IS NOT NULL AND b.status='confirmed' THEN RETURN public.pf_confirm_booking_demo(p_booking_id,p_payment_method)||jsonb_build_object('services',q.items,'servicesTotal',q.total,'grandTotal',b.total_amount+q.total);END IF;
 IF q.expires_at<=now() THEN RETURN jsonb_build_object('ok',false,'code','SERVICE_QUOTE_EXPIRED');END IF;
 IF b.status<>'pending_payment' THEN RETURN jsonb_build_object('ok',false,'code','INVALID_BOOKING_TRANSITION');END IF;
 r:=pf_services_private.calculate(p_booking_id,ARRAY(SELECT jsonb_array_elements_text(q.request->'codes')),q.request->>'profile');IF NOT (r->>'ok')::boolean THEN RETURN r;END IF;
 IF r->'items' IS DISTINCT FROM q.items THEN RETURN jsonb_build_object('ok',false,'code','SERVICE_QUOTE_CHANGED');END IF;
 IF ((r->>'requiresAccessConsent')::boolean AND NOT p_consent_access) OR ((r->>'requiresMovementConsent')::boolean AND NOT p_consent_movement) THEN RETURN jsonb_build_object('ok',false,'code','SERVICE_CONSENT_REQUIRED');END IF;
 original:=public.pf_confirm_booking_demo(p_booking_id,p_payment_method);IF NOT (original->>'ok')::boolean THEN RETURN original;END IF;
 FOR i IN SELECT jsonb_array_elements(q.items) LOOP
  INSERT INTO public.booking_service_orders(booking_id,quote_id,facility_id,user_id,code,label,resource,starts_at,ends_at,amount,payment_method,consent_access,consent_movement,snapshot) VALUES(b.id,q.id,b.facility_id,b.user_id,i->>'code',i->>'label',i->>'resource',(i->>'startsAt')::timestamptz,(i->>'endsAt')::timestamptz,(i->>'amount')::numeric,b.payment_method,p_consent_access,p_consent_movement,i);
 END LOOP;
 UPDATE public.booking_service_quotes SET confirmed_at=now() WHERE id=q.id;
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details) VALUES(auth.uid(),'booking.services.confirmed','booking',b.id,jsonb_build_object('quoteId',q.id,'servicesTotal',q.total,'simulated',true,'items',q.items));
 RETURN original||jsonb_build_object('services',q.items,'servicesTotal',q.total,'grandTotal',b.total_amount+q.total,'booking',(original->'booking')||jsonb_build_object('services',q.items,'servicesTotal',q.total));
END $$;

CREATE FUNCTION public.pf_operator_service_transition(p_order_id uuid,p_status text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE o record;b record;retained numeric;
BEGIN
 SELECT * INTO o FROM public.booking_service_orders WHERE id=p_order_id;
 IF NOT FOUND OR NOT EXISTS(SELECT FROM public.user_roles WHERE user_id=auth.uid() AND role='operator') OR NOT EXISTS(SELECT FROM public.operator_assignments WHERE user_id=auth.uid() AND facility_id=o.facility_id) THEN RETURN jsonb_build_object('ok',false,'code','FOREIGN_FACILITY');END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(o.facility_id::text,0));PERFORM 1 FROM public.parking_facilities WHERE id=o.facility_id FOR UPDATE;
 SELECT * INTO b FROM public.bookings WHERE id=o.booking_id FOR UPDATE;
 SELECT * INTO o FROM public.booking_service_orders WHERE id=p_order_id FOR UPDATE;
 IF o.status=p_status THEN RETURN jsonb_build_object('ok',true,'code','ALREADY_APPLIED');END IF;
 IF b.status NOT IN('confirmed','checked_in') THEN RETURN jsonb_build_object('ok',false,'code','BOOKING_NOT_ACTIVE');END IF;
 IF NOT ((o.status='reserved' AND p_status IN('in_progress','cancelled')) OR (o.status='in_progress' AND p_status IN('completed','interrupted'))) THEN RETURN jsonb_build_object('ok',false,'code','INVALID_SERVICE_TRANSITION');END IF;
 IF p_status='in_progress' AND (now()<o.starts_at-interval '15 minutes' OR now()>o.ends_at) THEN RETURN jsonb_build_object('ok',false,'code','SERVICE_OUTSIDE_INTERVAL');END IF;
 retained:=CASE WHEN p_status='completed' THEN o.amount WHEN p_status='interrupted' THEN round(o.amount*least(1,greatest(0,extract(epoch from(now()-o.started_at))/nullif(extract(epoch from(o.ends_at-o.starts_at)),0))),0) ELSE 0 END;
 UPDATE public.booking_service_orders SET status=p_status,started_at=CASE WHEN p_status='in_progress' THEN now() ELSE started_at END,retained_amount=retained,reversed_amount=CASE WHEN p_status IN('cancelled','interrupted') AND payment_method='demo_simulated' THEN amount-retained ELSE 0 END,updated_at=now() WHERE id=o.id;
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details) VALUES(auth.uid(),'booking.service.'||p_status,'booking_service_order',o.id,jsonb_build_object('bookingId',o.booking_id,'retainedAmount',retained,'simulated',true));
 RETURN jsonb_build_object('ok',true,'status',p_status);
END $$;

CREATE FUNCTION pf_services_private.booking_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN('cancelled','completed','no_show') AND EXISTS(SELECT FROM public.booking_service_orders WHERE booking_id=NEW.id AND status='in_progress') THEN RAISE EXCEPTION 'ACTIVE_SERVICE_IN_PROGRESS';END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER booking_services_guard BEFORE UPDATE OF status ON public.bookings FOR EACH ROW EXECUTE FUNCTION pf_services_private.booking_guard();
CREATE FUNCTION pf_services_private.booking_terminal() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE n integer;
BEGIN
 IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN('cancelled','completed','no_show') THEN
  UPDATE public.booking_service_orders SET status='cancelled',retained_amount=0,reversed_amount=CASE WHEN payment_method='demo_simulated' THEN amount ELSE 0 END,updated_at=now() WHERE booking_id=NEW.id AND status='reserved';GET DIAGNOSTICS n=ROW_COUNT;
  IF n>0 THEN INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details) VALUES(auth.uid(),'booking.services.reversed_simulated','booking',NEW.id,jsonb_build_object('cancelledOrders',n,'bookingStatus',NEW.status,'realPayment',false));END IF;
 END IF;RETURN NEW;
END $$;
CREATE TRIGGER booking_services_terminal AFTER UPDATE OF status ON public.bookings FOR EACH ROW EXECUTE FUNCTION pf_services_private.booking_terminal();
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA pf_services_private FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.pf_services_catalog(uuid),public.pf_quote_booking_services(uuid,text[],text),public.pf_my_booking_services(uuid),public.pf_confirm_booking_with_services(uuid,uuid,text,boolean,boolean),public.pf_operator_service_transition(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pf_services_catalog(uuid) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pf_quote_booking_services(uuid,text[],text),public.pf_my_booking_services(uuid),public.pf_confirm_booking_with_services(uuid,uuid,text,boolean,boolean),public.pf_operator_service_transition(uuid,text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
