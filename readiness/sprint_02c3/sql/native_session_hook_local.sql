-- Local PostgREST session revocation boundary. No business/financial function is replaced.
BEGIN;
SELECT pf_consolidation.assert_lab();
CREATE OR REPLACE FUNCTION pf_beta_private.enforce_session() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c jsonb:=nullif(current_setting('request.jwt.claims',true),'')::jsonb;
BEGIN
 PERFORM set_config('lock_timeout','2s',true);
 IF c->>'role'='authenticated' AND NOT EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=auth.uid() AND s.id::text=c->>'session_id' AND (s.not_after IS NULL OR s.not_after>now())) THEN
 RAISE SQLSTATE 'PT401' USING MESSAGE='SESSION_EXPIRED_OR_REVOKED';
 END IF;
END $$;
REVOKE ALL ON FUNCTION pf_beta_private.enforce_session() FROM PUBLIC;
GRANT USAGE ON SCHEMA pf_beta_private TO anon;
GRANT EXECUTE ON FUNCTION pf_beta_private.enforce_session() TO anon,authenticated;
ALTER ROLE authenticator SET pgrst.db_pre_request='pf_beta_private.enforce_session';
NOTIFY pgrst,'reload config';
COMMIT;
