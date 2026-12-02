-- Lab-only namespace equivalence: the lab extension lives in public, hosted Supabase uses extensions.
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE OR REPLACE FUNCTION extensions.gen_random_bytes(integer) RETURNS bytea LANGUAGE sql SET search_path=pg_catalog,public AS $$ SELECT public.gen_random_bytes($1) $$;
CREATE OR REPLACE FUNCTION extensions.digest(text,text) RETURNS bytea LANGUAGE sql SET search_path=pg_catalog,public AS $$ SELECT public.digest($1,$2) $$;
