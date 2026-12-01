"""Extract unchanged source catalog projection; add independent strict local envelope."""
import hashlib,json,re
from pathlib import Path
import lab
D=lab.ROOT/'datasets/caba_demo_60'
s=(D/'seed.sql').read_text();doc=s[s.index('CREATE TEMP TABLE _caba_doc'):s.index('DO $$ BEGIN\n IF EXISTS')]
block=s[s.index('INSERT INTO public.parking_facilities'):s.index('-- One synthetic fleet owner;')]
tables={'parking_facilities':(['id'],'p.id=e.id OR p.slug=e.slug'),'parking_amenities':(['facility_id','amenity'],'p.facility_id=e.facility_id AND p.amenity=e.amenity'),'operating_hours':(['id'],'p.id=e.id OR (p.facility_id=e.facility_id AND p.day_of_week=e.day_of_week)'),'facility_vehicle_types':(['facility_id','vehicle_type'],'p.facility_id=e.facility_id AND p.vehicle_type=e.vehicle_type'),'parking_spaces':(['id'],'p.id=e.id OR (p.facility_id=e.facility_id AND p.label=e.label)')}
header="""-- Generated envelope; original dataset and original seed guard remain unchanged.
BEGIN;
SELECT pf_consolidation.assert_lab();
SET LOCAL jit=off;
SELECT pg_advisory_xact_lock(hashtext('pf-s02c2-catalog-v1'));
LOCK TABLE public.parking_facilities,public.parking_spaces,public.operating_hours,public.parking_amenities,public.facility_vehicle_types IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE pf_consolidation.inserted_records IN SHARE ROW EXCLUSIVE MODE;
"""
stage=doc
for t in tables:stage+='CREATE TEMP TABLE _expected_'+t+' (LIKE public.'+t+' INCLUDING DEFAULTS INCLUDING INDEXES) ON COMMIT DROP;\n'
for t in tables:block=block.replace('INSERT INTO public.'+t+'(','INSERT INTO _expected_'+t+'(')
stage+=block.replace(' ON CONFLICT DO NOTHING','').replace('\nON CONFLICT DO NOTHING','')
(lab.HERE/'sql/catalog_staging_local.sql').write_text(stage)
checks=''
for t,(keys,join) in tables.items():
 key="jsonb_build_object("+','.join("'"+k+"',p."+k for k in keys)+")"
 keymatch=' AND '.join("p."+k+"=(m.row_key->>'"+k+"')"+('::uuid' if k in ('id','facility_id') else '') for k in keys)
 checks+=f"""DO $$ BEGIN
 IF EXISTS (SELECT FROM public.{t} p JOIN _expected_{t} e ON ({join}) WHERE to_jsonb(p) IS DISTINCT FROM to_jsonb(e)) THEN
 RAISE EXCEPTION 'CATALOG_COLLISION:{t}'; END IF;
 IF EXISTS (SELECT FROM pf_consolidation.inserted_records m LEFT JOIN public.{t} p ON {keymatch}
 WHERE m.batch='caba-catalog-v1' AND m.table_name='{t}' AND (p IS NULL OR to_jsonb(p) IS DISTINCT FROM m.row_data)) THEN
 RAISE EXCEPTION 'OWNED_CATALOG_DRIFT:{t}'; END IF;
END $$;
"""
load=''
for t,(keys,join) in tables.items():
 key="jsonb_build_object("+','.join("'"+k+"',p."+k for k in keys)+")"
 exact=' AND '.join('p.'+k+'=e.'+k for k in keys)
 load+=f"""WITH added AS (INSERT INTO public.{t} SELECT e.* FROM _expected_{t} e WHERE NOT EXISTS (SELECT FROM public.{t} p WHERE {exact}) RETURNING *), recorded AS (
 INSERT INTO pf_consolidation.inserted_records SELECT 'caba-catalog-v1','{t}',{key},to_jsonb(p) FROM added p RETURNING *) SELECT jsonb_build_object('table','{t}','inserted',count(*)) FROM recorded;
"""
(lab.HERE/'sql/collision_checks.sql').write_text(header+'\\ir catalog_staging_local.sql\n'+checks+'ROLLBACK;\n')
(lab.HERE/'sql/catalog_seed_local.sql').write_text(header+'\\ir catalog_staging_local.sql\n'+checks+load+'COMMIT;\n')
# Generic manifest dependency checks include every public inbound FK, not only known app tables.
rollback=header+"""DO $guard$ DECLARE t text; n bigint; fk record; join_sql text; BEGIN
 FOR t IN SELECT DISTINCT table_name FROM pf_consolidation.inserted_records WHERE batch='caba-catalog-v1' LOOP
 EXECUTE format('SELECT count(*) FROM pf_consolidation.inserted_records m LEFT JOIN public.%I p ON to_jsonb(p)=m.row_data WHERE m.batch=''caba-catalog-v1'' AND m.table_name=%L AND p IS NULL',t,t) INTO n;
 IF n<>0 THEN RAISE EXCEPTION 'ROLLBACK_OWNED_ROW_CHANGED_OR_MISSING:%',t; END IF;
 END LOOP;
 FOR fk IN SELECT c.oid,c.conname,c.conrelid::regclass AS child,c.confrelid::regclass AS parent,
 (SELECT string_agg(format('ch.%I=pa.%I',a.attname,b.attname),' AND ' ORDER BY k.ord) FROM unnest(c.conkey,c.confkey) WITH ORDINALITY k(ca,pa,ord) JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.ca JOIN pg_attribute b ON b.attrelid=c.confrelid AND b.attnum=k.pa) AS joins
 FROM pg_constraint c WHERE c.contype='f' AND c.confrelid IN (SELECT format('public.%I',table_name)::regclass FROM pf_consolidation.inserted_records WHERE batch='caba-catalog-v1') LOOP
 EXECUTE format('SELECT count(*) FROM %s ch JOIN %s pa ON %s JOIN pf_consolidation.inserted_records m ON m.batch=''caba-catalog-v1'' AND m.table_name=%L AND m.row_data=to_jsonb(pa) WHERE NOT EXISTS (SELECT FROM pf_consolidation.inserted_records own WHERE own.batch=''caba-catalog-v1'' AND own.table_name=%L AND md5(own.row_data::text)=md5(to_jsonb(ch)::text) AND own.row_data=to_jsonb(ch))',fk.child,fk.parent,fk.joins,replace(fk.parent::text,'public.',''),replace(fk.child::text,'public.','')) INTO n;
 IF n<>0 THEN RAISE EXCEPTION 'ROLLBACK_DEPENDENCIES:%:%',fk.conname,n; END IF;
 END LOOP;
 END $guard$;
"""
for t in ['parking_spaces','facility_vehicle_types','operating_hours','parking_amenities','parking_facilities']:
 rollback+=f"DELETE FROM public.{t} p USING pf_consolidation.inserted_records m WHERE m.batch='caba-catalog-v1' AND m.table_name='{t}' AND to_jsonb(p)=m.row_data;\n"
rollback+="DELETE FROM pf_consolidation.inserted_records WHERE batch='caba-catalog-v1';\nCOMMIT;\n"
(lab.HERE/'sql/rollback_local.sql').write_text(rollback)
(lab.HERE/'manifests/dataset_manifest.json').write_text(json.dumps({'source_commit':'b91e1d0696442fd4af5720c7021ad4d41ab48504','base_commit':'29091b5a2ec105edc6d36ad7c8f47b2c011641a9','provenance':'synthetic_caba_demo_60_v1','sources':{n:hashlib.sha256((D/n).read_bytes()).hexdigest() for n in ['seed.sql','catalog.json','services.json']},'note':'SQL staging extracted verbatim from source projection; not regenerated geography; original seed untouched'},indent=2))
print('Generated independent catalog/rollback SQL, exact source projection preserved')
# Occupancy is a separate immutable batch with a real Admin-provisioned owner.
occ_tables={'vehicles':'p.id=e.id OR (p.user_id=e.user_id AND p.plate=e.plate)','bookings':'p.id=e.id OR p.booking_code=e.booking_code','payments':'p.id=e.id OR p.idempotency_key=e.idempotency_key','booking_events':'p.id=e.id','payment_events':'p.id=e.id','audit_logs':'p.id=e.id'}
occ_header="""-- Synthetic fixed-date occupancy, separate from catalog. No INSERT/UPDATE on auth.users.
BEGIN;
SELECT pf_consolidation.assert_lab(); SET LOCAL jit=off;
SELECT pg_advisory_xact_lock(hashtext('pf-s02c2-occupancy-v1'));
LOCK TABLE public.vehicles,public.bookings,public.payments,public.booking_events,public.payment_events,public.audit_logs IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE pf_consolidation.inserted_records IN SHARE ROW EXCLUSIVE MODE;
SELECT EXISTS(SELECT FROM pf_consolidation.inserted_records WHERE batch='caba-occupancy-v1') AS occupancy_replay \\gset
\\if :occupancy_replay
DO $$ DECLARE t text; n bigint; BEGIN
 FOR t IN SELECT unnest(ARRAY['vehicles','bookings','payments','booking_events','payment_events','audit_logs']) LOOP
 SELECT count(*) INTO n FROM pf_consolidation.inserted_records WHERE batch='caba-occupancy-v1' AND table_name=t;
 IF n<>2262 THEN RAISE EXCEPTION 'OCCUPANCY_MANIFEST_INCOMPLETE:%',t; END IF;
 EXECUTE format('SELECT count(*) FROM pf_consolidation.inserted_records m LEFT JOIN public.%I p ON p.id=(m.row_key->>''id'')::uuid WHERE m.batch=''caba-occupancy-v1'' AND m.table_name=%L AND p.id IS NULL',t,t) INTO n;
 IF n<>0 THEN RAISE EXCEPTION 'OCCUPANCY_LEDGER_MISSING:%',t; END IF;
 END LOOP;
 IF EXISTS (SELECT FROM pf_consolidation.inserted_records m JOIN bookings b ON b.id=(m.row_key->>'id')::uuid WHERE m.batch='caba-occupancy-v1' AND m.table_name='bookings' AND (to_jsonb(b)->'user_id' IS DISTINCT FROM m.row_data->'user_id' OR to_jsonb(b)->'facility_id' IS DISTINCT FROM m.row_data->'facility_id' OR to_jsonb(b)->'space_id' IS DISTINCT FROM m.row_data->'space_id' OR to_jsonb(b)->'vehicle_id' IS DISTINCT FROM m.row_data->'vehicle_id' OR to_jsonb(b)->'starts_at' IS DISTINCT FROM m.row_data->'starts_at')) THEN RAISE EXCEPTION 'OCCUPANCY_IMMUTABLE_RELATIONSHIP_DRIFT'; END IF;
 IF EXISTS (SELECT FROM pf_consolidation.inserted_records m JOIN payments p ON p.id=(m.row_key->>'id')::uuid WHERE m.batch='caba-occupancy-v1' AND m.table_name='payments' AND (to_jsonb(p)->'booking_id' IS DISTINCT FROM m.row_data->'booking_id' OR p.provider_reference IS NOT NULL OR NOT p.is_test OR p.provider<>'pay_at_garage')) THEN RAISE EXCEPTION 'OCCUPANCY_PAYMENT_DRIFT'; END IF;
IF EXISTS (SELECT FROM pf_consolidation.inserted_records m JOIN payments p ON p.id=(m.row_key->>'id')::uuid JOIN bookings b ON b.id=p.booking_id WHERE m.batch='caba-occupancy-v1' AND m.table_name='payments' AND (p.amount<>b.total_amount OR p.currency<>b.currency)) THEN RAISE EXCEPTION 'OCCUPANCY_FINANCIAL_MISMATCH'; END IF;
END $$;
SELECT 'OCCUPANCY_REPLAY_ZERO_WRITES';
\\else
\\ir catalog_staging_local.sql
DO $$ BEGIN
 IF NOT EXISTS (SELECT FROM auth.users u JOIN profiles p ON p.id=u.id JOIN user_roles r ON r.user_id=p.id CROSS JOIN _caba_meta d WHERE u.id=(d.body->>'owner_id')::uuid AND u.email=d.body->>'owner_email' AND u.email_confirmed_at IS NOT NULL AND r.role='driver') THEN RAISE EXCEPTION 'SUPPORTED_AUTH_OWNER_REQUIRED'; END IF;
 IF EXISTS (SELECT FROM user_roles r CROSS JOIN _caba_meta d WHERE r.user_id=(d.body->>'owner_id')::uuid AND r.role<>'driver') THEN RAISE EXCEPTION 'OCCUPANCY_OWNER_ROLE_NOT_MINIMUM'; END IF;
END $$;
"""
raw=s[s.index('INSERT INTO public.vehicles'):s.index('COMMIT;')]
for t in occ_tables:raw=raw.replace('INSERT INTO public.'+t+'(','INSERT INTO _expected_'+t+'(')
raw=raw.replace('JOIN public.bookings b','JOIN _expected_bookings b')
raw=raw.replace(' ON CONFLICT DO NOTHING','').replace('\nON CONFLICT DO NOTHING','')
occ=occ_header
for t in occ_tables:occ+='CREATE TEMP TABLE _expected_'+t+' (LIKE public.'+t+' INCLUDING DEFAULTS INCLUDING INDEXES) ON COMMIT DROP;\n'
occ+=raw
for t,join in occ_tables.items():occ+=f"DO $$ BEGIN IF EXISTS(SELECT FROM public.{t} p JOIN _expected_{t} e ON ({join})) THEN RAISE EXCEPTION 'OCCUPANCY_KEY_COLLISION:{t}'; END IF; END $$;\n"
for t in occ_tables:
 occ+=f"WITH added AS (INSERT INTO public.{t} SELECT * FROM _expected_{t} RETURNING *), recorded AS (INSERT INTO pf_consolidation.inserted_records SELECT 'caba-occupancy-v1','{t}',jsonb_build_object('id',p.id),to_jsonb(p) FROM added p RETURNING *) SELECT jsonb_build_object('table','{t}','inserted',count(*)) FROM recorded;\n"
occ+='\\endif\nCOMMIT;\n'
(lab.HERE/'sql/occupancy_seed_local.sql').write_text(occ)
# Occupancy inverse is deliberately stricter: any cancelled/extended/changed owned row blocks removal.
inv=rollback
inv=inv[:inv.index('DELETE FROM public.parking_spaces')]
# Locks must follow the occupancy objects; no public object definition is modified.
inv=inv.replace("LOCK TABLE public.parking_facilities,public.parking_spaces,public.operating_hours,public.parking_amenities,public.facility_vehicle_types IN SHARE ROW EXCLUSIVE MODE;","LOCK TABLE public.vehicles,public.bookings,public.payments,public.booking_events,public.payment_events,public.audit_logs IN SHARE ROW EXCLUSIVE MODE;")
inv=inv.replace('caba-catalog-v1','caba-occupancy-v1')
for t in ['audit_logs','payment_events','booking_events','payments','bookings','vehicles']:
 inv+=f"DELETE FROM public.{t} p USING pf_consolidation.inserted_records m WHERE m.batch='caba-occupancy-v1' AND m.table_name='{t}' AND to_jsonb(p)=m.row_data;\n"
inv+="DELETE FROM pf_consolidation.inserted_records WHERE batch='caba-occupancy-v1';\nCOMMIT;\n"
(lab.HERE/'sql/rollback_occupancy_local.sql').write_text(inv)

# Session-local PostgreSQL tuple counters distinguish genuine no-op from same-value UPDATE.
telemetry="SELECT jsonb_build_object('public_inserts',coalesce(sum(n_tup_ins),0),'public_updates',coalesce(sum(n_tup_upd),0),'public_deletes',coalesce(sum(n_tup_del),0)) FROM pg_stat_xact_user_tables WHERE schemaname='public';\n"
for name in ['catalog_seed_local.sql','occupancy_seed_local.sql']:
 p=lab.HERE/'sql'/name;p.write_text(p.read_text().replace('COMMIT;',telemetry+'COMMIT;'))

# Maintenance inverse: block all existing public writers before inspecting dependencies.
# New FK attachment to a locked parent also conflicts. No cascade is relied upon.
inverse_lock="""SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='60s';
DO $locks$ DECLARE r record; BEGIN
 FOR r IN SELECT n.nspname,c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relkind IN ('r','p') ORDER BY n.nspname,c.relname LOOP
 EXECUTE format('LOCK TABLE %I.%I IN ACCESS EXCLUSIVE MODE',r.nspname,r.relname);
 END LOOP;
 IF EXISTS(SELECT FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE c.relnamespace='public'::regnamespace AND NOT t.tgisinternal AND (t.tgtype & 8)<>0) THEN RAISE EXCEPTION 'UNREVIEWED_DELETE_TRIGGER'; END IF;
END $locks$;
"""
for name,batch in [('rollback_local.sql','caba-catalog-v1'),('rollback_occupancy_local.sql','caba-occupancy-v1')]:
 p=lab.HERE/'sql'/name;body=p.read_text()
 import re
 body=re.sub(r'LOCK TABLE public[^;]+;',inverse_lock,body,count=1)
 semantic="""DO $$ BEGIN
 IF EXISTS(SELECT FROM public.audit_logs a JOIN pf_consolidation.inserted_records m ON m.batch='BATCH' AND m.table_name IN ('bookings','parking_facilities') AND a.entity_id=(m.row_key->>'id')::uuid
 WHERE NOT EXISTS(SELECT FROM pf_consolidation.inserted_records own WHERE own.batch='BATCH' AND own.table_name='audit_logs' AND own.row_key=jsonb_build_object('id',a.id))) THEN RAISE EXCEPTION 'ROLLBACK_POSTERIOR_AUDIT'; END IF;
 END $$;
""".replace('BATCH',batch)
 body=body.replace('DO $guard$',semantic+'DO $guard$',1)
 p.write_text(body)

# Indexed key lookups: full row equality remains the guard, never a broad provenance delete.
strict_guard=r"""DO $guard$ DECLARE t text; n bigint; fk record; key_sql text; parent_key text; child_key text; BEGIN
 FOR t IN SELECT DISTINCT table_name FROM pf_consolidation.inserted_records WHERE batch='BATCH' ORDER BY table_name LOOP
 SELECT string_agg(format('p.%I=(m.row_key->>%L)::%s',a.attname,a.attname,format_type(a.atttypid,a.atttypmod)),' AND ' ORDER BY a.attnum) INTO key_sql
 FROM pg_index i JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=ANY(i.indkey) WHERE i.indrelid=format('public.%I',t)::regclass AND i.indisprimary;
 IF key_sql IS NULL THEN RAISE EXCEPTION 'MANIFEST_PRIMARY_KEY_REQUIRED:%',t; END IF;
 EXECUTE format('SELECT count(*) FROM pf_consolidation.inserted_records m LEFT JOIN public.%I p ON %s WHERE m.batch=''BATCH'' AND m.table_name=%L AND (p IS NULL OR to_jsonb(p) IS DISTINCT FROM m.row_data)',t,key_sql,t) INTO n;
 IF n<>0 THEN RAISE EXCEPTION 'ROLLBACK_OWNED_ROW_CHANGED_OR_MISSING:%',t; END IF;
 END LOOP;
 FOR fk IN SELECT c.oid,c.conname,c.conrelid::regclass AS child,c.confrelid::regclass AS parent,
 (SELECT string_agg(format('ch.%I=pa.%I',a.attname,b.attname),' AND ' ORDER BY k.ord) FROM unnest(c.conkey,c.confkey) WITH ORDINALITY k(ca,pa,ord) JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.ca JOIN pg_attribute b ON b.attrelid=c.confrelid AND b.attnum=k.pa) AS joins
 FROM pg_constraint c WHERE c.contype='f' AND c.confrelid IN (SELECT format('public.%I',table_name)::regclass FROM pf_consolidation.inserted_records WHERE batch='BATCH') ORDER BY c.conname LOOP
 SELECT 'jsonb_build_object('||string_agg(format('%L,pa.%I',a.attname,a.attname),',' ORDER BY a.attnum)||')' INTO parent_key FROM pg_index i JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=ANY(i.indkey) WHERE i.indrelid=fk.parent AND i.indisprimary;
 SELECT 'jsonb_build_object('||string_agg(format('%L,ch.%I',a.attname,a.attname),',' ORDER BY a.attnum)||')' INTO child_key FROM pg_index i JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=ANY(i.indkey) WHERE i.indrelid=fk.child AND i.indisprimary;
 child_key:=coalesce(child_key,'NULL::jsonb');
 EXECUTE format('SELECT count(*) FROM %s ch JOIN %s pa ON %s JOIN pf_consolidation.inserted_records m ON m.batch=''BATCH'' AND m.table_name=%L AND m.row_key=%s WHERE NOT EXISTS (SELECT FROM pf_consolidation.inserted_records own WHERE own.batch=''BATCH'' AND own.table_name=%L AND own.row_key=%s)',fk.child,fk.parent,fk.joins,replace(fk.parent::text,'public.',''),parent_key,replace(fk.child::text,'public.',''),child_key) INTO n;
 IF n<>0 THEN RAISE EXCEPTION 'ROLLBACK_DEPENDENCIES:%:%',fk.conname,n; END IF;
 END LOOP;
END $guard$;
"""
import re
for name,batch in [('rollback_local.sql','caba-catalog-v1'),('rollback_occupancy_local.sql','caba-occupancy-v1')]:
 p=lab.HERE/'sql'/name;body=p.read_text();body=re.sub(r'DO \$guard\$.*?END \$guard\$;',lambda m:strict_guard.replace('BATCH',batch),body,flags=re.S)
 # Include future incoming FK children outside public in the deterministic lock closure.
 body=body.replace("WHERE n.nspname='public' AND c.relkind IN ('r','p') ORDER BY n.nspname,c.relname LOOP", "WHERE c.relkind IN ('r','p') AND (n.nspname='public' OR c.oid IN (WITH RECURSIVE deps(id) AS (SELECT oid FROM pg_class WHERE relnamespace='public'::regnamespace UNION SELECT fk.conrelid FROM pg_constraint fk JOIN deps d ON d.id=fk.confrelid WHERE fk.contype='f') SELECT id FROM deps)) ORDER BY n.nspname,c.relname LOOP")
 p.write_text(body)
