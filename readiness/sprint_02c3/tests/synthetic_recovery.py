"""Synthetic-only consistent recovery drill. Never reads the real encrypted backup."""
import sys,json,subprocess,time,hashlib,os,shutil
from pathlib import Path
H=Path(__file__).resolve().parents[1];ROOT=H.parents[1];sys.path.insert(0,str(ROOT/'consolidation/sprint_02c2'));import lab
D=['docker','--host=unix:///var/run/docker.sock'];prefix='pf-s02c3-recovery';dest=prefix+'-pg';private=lab.STATE/'synthetic-recovery';private.mkdir(mode=0o700,exist_ok=False);start=time.monotonic()
def run(args,**kw):return subprocess.run(args,capture_output=True,check=True,**kw)
def sql(container,s):return run(D+['exec','-i',container,'psql','-XqAt','-U','postgres','-d',lab.DB,'-v','ON_ERROR_STOP=1'],input=s.encode()).stdout.decode().strip()
def reference(container,snapshot=None):
 tables=sql(container,"SELECT quote_ident(schemaname)||'.'||quote_ident(tablename) FROM pg_tables WHERE schemaname IN ('public','auth','pf_beta_private','pf_consolidation') ORDER BY 1;").splitlines()
 pre="BEGIN ISOLATION LEVEL REPEATABLE READ; "+("SET TRANSACTION SNAPSHOT '"+snapshot+"'; " if snapshot else '')
 rows={}
 for t in tables:
  rows[t]=json.loads(sql(container,pre+"SELECT json_build_object('count',count(*),'sha256',encode(sha256(convert_to(coalesce(string_agg(h,E'\\n' ORDER BY h),''),'UTF8')),'hex')) FROM (SELECT encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') h FROM "+t+" t) x; COMMIT;"))
 queries={
 'definitions':"SELECT n.nspname,p.proname,pg_get_function_identity_arguments(p.oid),pg_get_functiondef(p.oid),p.proacl,p.proconfig,pg_get_userbyid(p.proowner) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('public','auth','pf_beta_private','pf_consolidation') AND p.prokind='f' ORDER BY 1,2,3;",
 'policies':"SELECT * FROM pg_policies WHERE schemaname IN ('public','auth') ORDER BY schemaname,tablename,policyname;",
 'roles':"SELECT rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls FROM pg_roles ORDER BY rolname;",
 'grants':"SELECT table_schema,table_name,grantee,privilege_type FROM information_schema.table_privileges WHERE table_schema IN ('public','auth','pf_beta_private','pf_consolidation') ORDER BY 1,2,3,4;",
 'constraints':"SELECT n.nspname,c.relname,x.conname,pg_get_constraintdef(x.oid),x.convalidated FROM pg_constraint x JOIN pg_class c ON c.oid=x.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','auth') ORDER BY 1,2,3;",
 'extensions':"SELECT extname,extversion FROM pg_extension ORDER BY 1;"}
 for k,q in queries.items():rows['__'+k]={'sha256':hashlib.sha256(sql(container,pre+q+' COMMIT;').encode()).hexdigest()}
 return rows
assert lab.docker('network','inspect',prefix,check=False).returncode!=0
assert lab.docker('volume','inspect',prefix+'-data',check=False).returncode!=0
# Keep one exported snapshot alive for both data dump and all source row fingerprints.
p=subprocess.Popen(D+['exec','-i',lab.PG,'psql','-XqAt','-U','postgres','-d',lab.DB,'-v','ON_ERROR_STOP=1'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
p.stdin.write('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SELECT pg_export_snapshot();\n');p.stdin.flush();snap=p.stdout.readline().strip();assert snap and len(snap)<80
with (private/'database.dump').open('wb') as f:subprocess.run(D+['exec',lab.PG,'pg_dump','-U','postgres','-d',lab.DB,'-Fc','--snapshot='+snap],stdout=f,stderr=subprocess.PIPE,check=True)
roles=run(D+['exec',lab.PG,'pg_dumpall','-U','postgres','--roles-only','--no-role-passwords']).stdout.decode();roles='\n'.join(l for l in roles.splitlines() if l.strip()!='CREATE ROLE postgres;');(private/'roles.sql').write_text(roles)
source=reference(lab.PG,snap);p.stdin.write('COMMIT;\n\\q\n');p.stdin.flush();p.communicate(timeout=30);assert p.returncode==0
for f in private.iterdir():f.chmod(0o600)
manifest={f.name:hashlib.sha256(f.read_bytes()).hexdigest() for f in private.iterdir()};(H/'evidence/synthetic-backup-manifest.json').write_text(json.dumps(manifest,indent=2))
lab.docker('network','create','--internal','--label','parkfinder.owner=sprint02c3',prefix);lab.docker('volume','create','--label','parkfinder.owner=sprint02c3',prefix+'-data')
# Trust is confined to an unexposed, single-container, internal-network disposable restore target.
lab.docker('run','-d','--name',dest,'--network',prefix,'--label','parkfinder.owner=sprint02c3','--mount','source='+prefix+'-data,target=/var/lib/postgresql/data','-e','POSTGRES_DB='+lab.DB,'-e','POSTGRES_HOST_AUTH_METHOD=trust','postgres:17.12-bookworm')
for i in range(120):
 r=lab.docker('exec',dest,'psql','-h','127.0.0.1','-U','postgres','-d',lab.DB,'-XqAt','-c','SELECT 1',check=False)
 if r.returncode==0 and r.stdout.strip()=='1':break
 time.sleep(.2)
else:raise RuntimeError('RESTORE_TARGET_NOT_READY')
restored=time.monotonic();sql(dest,roles)
with (private/'database.dump').open('rb') as f:subprocess.run(D+['exec','-i',dest,'pg_restore','-U','postgres','-d',lab.DB,'--single-transaction','--exit-on-error'],stdin=f,stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True)
target=reference(dest);assert source==target,[k for k in source if source[k]!=target.get(k)]
sid=sql(dest,'SELECT system_identifier FROM pg_control_system();');assert sid!=lab.cfg()['system_identifier']
# A restored lab seal must refuse writes on a different physical cluster.
r=lab.docker('exec','-i',dest,'psql','-XqAt','-U','postgres','-d',lab.DB,'-v','ON_ERROR_STOP=1',body=lab.session()+'SELECT pf_consolidation.assert_lab();',check=False);assert r.returncode!=0
result={'id':'S3-RECOVERY-SYNTHETIC','result':'PASS','C22':'BLOCKED_PENDING_OWNER_AUTHORIZATION','source':{'prefix':lab.PREFIX,'system_identifier':lab.cfg()['system_identifier']},'target':{'prefix':prefix,'system_identifier':sid,'internal_network':True,'published_ports':0,'Auth_REST_external_services':0},'consistent_exported_snapshot':True,'snapshot_id':snap,'backup_sha256':manifest,'table_and_metadata_fingerprints_equal':True,'fingerprints':source,'restore_seconds':round(time.monotonic()-restored,3),'total_seconds':round(time.monotonic()-start,3),'restored_lab_guard':'REFUSED due to different cluster identity; no rebind','real_backup_accessed':False,'scope':'synthetic SQL/Auth records/roles/functions/RLS/constraints/extensions only; no hosted Storage objects, Vault external key material or Edge code'}
(H/'evidence/synthetic-recovery.json').write_text(json.dumps(result,indent=2));print('Synthetic consistent restore PASS; C22 remains BLOCKED_PENDING_OWNER_AUTHORIZATION')
lab.docker('rm','-f',dest);lab.docker('network','rm',prefix);lab.docker('volume','rm',prefix+'-data');shutil.rmtree(private)
