-- Academic local-only operation transition. Never applied to remote Supabase.
BEGIN;
CREATE OR REPLACE FUNCTION public.pf_academic_operator_transition(p_booking_id uuid, p_status text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE b public.bookings;
BEGIN
 SELECT * INTO b FROM public.bookings WHERE id=p_booking_id FOR UPDATE;
 IF b.id IS NULL THEN RETURN jsonb_build_object('ok',false,'code','BOOKING_NOT_FOUND'); END IF;
 IF NOT EXISTS(SELECT FROM public.user_roles WHERE user_id=auth.uid() AND role='operator') OR NOT EXISTS(SELECT FROM public.operator_assignments WHERE user_id=auth.uid() AND facility_id=b.facility_id)
 THEN RETURN jsonb_build_object('ok',false,'code','FOREIGN_FACILITY'); END IF;
 IF p_status NOT IN ('checked_in','completed') THEN RETURN jsonb_build_object('ok',false,'code','INVALID_STATE_TRANSITION'); END IF;
 IF b.status=p_status THEN RETURN jsonb_build_object('ok',true,'code','IDEMPOTENT_REPLAY'); END IF;
 IF (p_status='checked_in' AND b.status<>'confirmed') OR (p_status='completed' AND b.status<>'checked_in')
 THEN RETURN jsonb_build_object('ok',false,'code','INVALID_STATE_TRANSITION'); END IF;
 UPDATE public.bookings SET status=p_status,updated_at=now() WHERE id=b.id;
 IF p_status='completed' THEN
  UPDATE public.booking_access_tokens SET revoked_at=now() WHERE booking_id=b.id AND revoked_at IS NULL;
 END IF;
 INSERT INTO public.booking_events(booking_id,actor_id,event_type,details)
 VALUES(b.id,auth.uid(),CASE WHEN p_status='checked_in' THEN 'checked_in' ELSE 'completed' END,jsonb_build_object('academic_simulated_operator',true));
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details)
 VALUES(auth.uid(),'academic.operator.'||p_status,'booking',b.id,jsonb_build_object('simulated_auth',true));
 RETURN jsonb_build_object('ok',true,'code','OK');
END; $$;
REVOKE ALL ON FUNCTION public.pf_academic_operator_transition(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pf_academic_operator_transition(uuid,text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
