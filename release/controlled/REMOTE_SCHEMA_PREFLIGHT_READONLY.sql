-- REVIEW ONLY. Not executed against Supabase cloud by this engagement.
-- Project URL/DB connection/TLS identity must be attested separately by the owner.
-- A database name or custom project-ref setting alone DOES NOT prove project identity.
BEGIN READ ONLY;
SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='45s';
SELECT jsonb_build_object('kind','identity','expected_project_ref_documentary','qerrmfdpxbjwmeprwrbc','database',current_database(),'role',current_user,'server_version',current_setting('server_version'),'transaction_read_only',current_setting('transaction_read_only'),'server_address',inet_server_addr(),'server_port',inet_server_port(),'project_setting_if_present',current_setting('app.settings.project_ref',true));
SELECT jsonb_build_object('kind','cluster_identity','system_identifier',CASE WHEN has_function_privilege(current_user,'pg_control_system()','EXECUTE') THEN (SELECT system_identifier::text FROM pg_control_system()) ELSE NULL END,'missing_identity_is_STOP',true);
SELECT jsonb_build_object('kind','schema','name',nspname,'owner',pg_get_userbyid(nspowner),'ACL',nspacl) FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname<>'information_schema' ORDER BY nspname;
SELECT jsonb_build_object('kind','table','schema',n.nspname,'name',c.relname,'owner',pg_get_userbyid(c.relowner),'RLS',c.relrowsecurity,'force_RLS',c.relforcerowsecurity,'ACL',c.relacl) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','auth','pf_beta_private','pf_release_private','supabase_migrations') AND c.relkind IN ('r','p','v','m') ORDER BY 2::text,n.nspname,c.relname;
SELECT jsonb_build_object('kind','column','schema',table_schema,'table',table_name,'column',column_name,'type',data_type,'udt',udt_name,'nullable',is_nullable,'ordinal',ordinal_position) FROM information_schema.columns WHERE table_schema IN ('public','auth','pf_beta_private','pf_release_private') ORDER BY table_schema,table_name,ordinal_position;
SELECT jsonb_build_object('kind','function','signature',p.oid::regprocedure::text,'owner',pg_get_userbyid(p.proowner),'SECURITY_DEFINER',p.prosecdef,'config',p.proconfig,'ACL',p.proacl,'return_type',pg_get_function_result(p.oid),'md5_raw',md5(pg_get_functiondef(p.oid)),'md5_LF',md5(replace(pg_get_functiondef(p.oid),E'\r\n',E'\n'))) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('public','pf_beta_private','pf_release_private') AND p.prokind='f' ORDER BY p.oid::regprocedure::text;
SELECT jsonb_build_object('kind','RLS_policy','schema',schemaname,'table',tablename,'policy',policyname,'roles',roles,'command',cmd,'permissive',permissive,'USING',qual,'WITH_CHECK',with_check) FROM pg_policies WHERE schemaname IN ('public','auth','storage') ORDER BY schemaname,tablename,policyname;
SELECT jsonb_build_object('kind','constraint','schema',n.nspname,'table',c.relname,'name',x.conname,'type',x.contype,'validated',x.convalidated,'deferrable',x.condeferrable,'initially_deferred',x.condeferred,'definition',pg_get_constraintdef(x.oid)) FROM pg_constraint x JOIN pg_class c ON c.oid=x.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','auth','pf_beta_private') ORDER BY n.nspname,c.relname,x.conname;
SELECT jsonb_build_object('kind','incoming_FK','name',conname,'child',conrelid::regclass::text,'parent',confrelid::regclass::text,'delete_action',confdeltype,'update_action',confupdtype) FROM pg_constraint WHERE contype='f' AND confrelid IN (SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public') ORDER BY conname;
-- Trigger source/arguments may contain provider secrets. Only non-sensitive metadata/digests leave owner custody.
SELECT jsonb_build_object('kind','trigger','table',tgrelid::regclass::text,'name',tgname,'enabled',tgenabled,'internal',tgisinternal,'type',tgtype,'function',tgfoid::regprocedure::text,'definition_md5',md5(pg_get_triggerdef(oid))) FROM pg_trigger WHERE tgrelid IN (SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','auth')) ORDER BY tgrelid::regclass::text,tgname;
SELECT jsonb_build_object('kind','role','name',rolname,'superuser',rolsuper,'login',rolcanlogin,'inherit',rolinherit,'bypass_RLS',rolbypassrls,'create_role',rolcreaterole,'create_DB',rolcreatedb) FROM pg_roles ORDER BY rolname;
SELECT jsonb_build_object('kind','extension','name',extname,'version',extversion,'schema',extnamespace::regnamespace::text) FROM pg_extension ORDER BY extname;
-- Whitelist settings; never output JWT secrets or arbitrary role/database configuration.
SELECT jsonb_build_object('kind','Data_API_setting','database_oid',setdatabase,'role',setrole::regrole::text,'setting',s) FROM pg_db_role_setting CROSS JOIN LATERAL unnest(setconfig) s WHERE split_part(s,'=',1) IN ('pgrst.db_pre_request','pgrst.db_schemas','pgrst.db_extra_search_path') ORDER BY setdatabase,setrole,s;
SELECT jsonb_build_object('kind','publication','publication',pubname,'schema',schemaname,'table',tablename) FROM pg_publication_tables ORDER BY pubname,schemaname,tablename;
SELECT jsonb_build_object('kind','activity','pid',pid,'DB_role',usename,'database',datname,'state',state,'wait_type',wait_event_type,'wait_event',wait_event,'xact_start',xact_start,'blockers',pg_blocking_pids(pid)) FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() ORDER BY pid;
DO $counts$ DECLARE s text; t text; n bigint; h text; BEGIN
 FOR s,t IN VALUES ('public','parking_facilities'),('public','parking_spaces'),('public','operating_hours'),('public','parking_amenities'),('public','facility_vehicle_types'),('public','bookings'),('public','payments'),('public','booking_extension_quotes'),('public','booking_access_tokens'),('public','booking_events'),('public','payment_events'),('public','audit_logs'),('public','operator_assignments'),('auth','users'),('auth','sessions') LOOP
  IF to_regclass(format('%I.%I',s,t)) IS NULL THEN RAISE NOTICE '%',jsonb_build_object('kind','count','table',s||'.'||t,'missing',true); CONTINUE; END IF;
  IF NOT has_table_privilege(current_user,format('%I.%I',s,t),'SELECT') THEN RAISE NOTICE '%',jsonb_build_object('kind','count','table',s||'.'||t,'permission_missing_STOP',true); CONTINUE; END IF;
  EXECUTE format('SELECT count(*) FROM %I.%I',s,t) INTO n;
  RAISE NOTICE '%',jsonb_build_object('kind','count','table',s||'.'||t,'count',n);
  IF s='public' THEN
   EXECUTE format('SELECT md5(coalesce(string_agg(h,E''\n'' ORDER BY h),'''')) FROM (SELECT md5(to_jsonb(r)::text) h FROM %I.%I r) q',s,t) INTO h;
   RAISE NOTICE '%',jsonb_build_object('kind','aggregate_fingerprint','table',s||'.'||t,'MD5_multiset',h,'no_row_values_exported',true);
  END IF;
 END LOOP;
 IF to_regclass('supabase_migrations.schema_migrations') IS NOT NULL THEN
  FOR s IN EXECUTE 'SELECT version::text FROM supabase_migrations.schema_migrations ORDER BY version' LOOP RAISE NOTICE '%',jsonb_build_object('kind','migration_version','version',s); END LOOP;
 ELSE RAISE NOTICE '%',jsonb_build_object('kind','migration_history','present',false,'do_not_assume_schema_unmigrated',true); END IF;
END $counts$;
SELECT jsonb_build_object('kind','rollback_warning','automatic_inverse_authorized',false,'scope','Any posterior bookings/payments/quotes/tokens/events/favorites/reviews or unknown ownership require dependency review and maintenance locks. Missing batch manifest is STOP; counts alone never prove safe deletion.');
ROLLBACK;
