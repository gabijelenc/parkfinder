-- Independent local audit. NOT the unavailable supplied 01_preflight_read_only.sql.
BEGIN READ ONLY;
SELECT jsonb_build_object('database',current_database(),'version',version(),'system_identifier',(SELECT system_identifier::text FROM pg_control_system()),'server_address',inet_server_addr());
SELECT jsonb_build_object('table',c.relname,'rls',c.relrowsecurity,'forced',c.relforcerowsecurity,'acl',c.relacl) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' ORDER BY c.relname;
SELECT jsonb_build_object('table',table_name,'column',column_name,'type',data_type,'udt',udt_name,'nullable',is_nullable,'default',column_default,'precision',numeric_precision,'scale',numeric_scale) FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name,ordinal_position;
SELECT jsonb_build_object('table',conrelid::regclass::text,'name',conname,'type',contype,'definition',pg_get_constraintdef(oid),'validated',convalidated) FROM pg_constraint WHERE connamespace='public'::regnamespace ORDER BY conrelid::regclass::text,conname;
SELECT jsonb_build_object('table',tablename,'index',indexname,'definition',indexdef) FROM pg_indexes WHERE schemaname='public' ORDER BY tablename,indexname;
SELECT jsonb_build_object('table',event_object_table,'name',trigger_name,'action',action_statement,'timing',action_timing,'event',event_manipulation) FROM information_schema.triggers WHERE event_object_schema IN ('public','auth') ORDER BY event_object_schema,event_object_table,trigger_name;
SELECT row_to_json(p) FROM pg_policies p WHERE schemaname='public' ORDER BY tablename,policyname;
SELECT row_to_json(g) FROM information_schema.role_table_grants g WHERE table_schema='public' ORDER BY table_name,grantee,privilege_type;
SELECT jsonb_build_object('signature',p.oid::regprocedure::text,'definition',pg_get_functiondef(p.oid),'md5_raw',md5(pg_get_functiondef(p.oid)),'md5_lf',md5(replace(pg_get_functiondef(p.oid),E'\r\n',E'\n')),'acl',p.proacl,'security_definer',p.prosecdef,'config',p.proconfig) FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.prokind='f' ORDER BY p.oid::regprocedure::text;
ROLLBACK;
