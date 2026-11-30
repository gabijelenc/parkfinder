CREATE FUNCTION pf_consolidation.assert_lab() RETURNS void LANGUAGE plpgsql SECURITY INVOKER
SET search_path=pg_catalog,pf_consolidation AS $$
BEGIN
 IF current_database()<>'parkfinder_sprint02c2_lab' OR inet_server_addr() IS NOT NULL
 OR NOT EXISTS (SELECT FROM pf_consolidation.lab_identity
 WHERE database_name=current_database() AND system_identifier=(SELECT system_identifier::text FROM pg_control_system())
 AND seal_hash=md5(current_setting('parkfinder.lab_seal',true))) THEN
 RAISE EXCEPTION 'LOCAL_SYNTHETIC_LAB_REQUIRED'; END IF;
END $$;
REVOKE ALL ON FUNCTION pf_consolidation.assert_lab() FROM PUBLIC,anon,authenticated;
CREATE TABLE pf_consolidation.inserted_records(batch text NOT NULL,table_name text NOT NULL,row_key jsonb NOT NULL,row_data jsonb NOT NULL,PRIMARY KEY(batch,table_name,row_key));
REVOKE ALL ON ALL TABLES IN SCHEMA pf_consolidation FROM PUBLIC,anon,authenticated;

CREATE INDEX inserted_records_row_hash ON pf_consolidation.inserted_records(batch,table_name,md5(row_data::text));
