#!/usr/bin/env python3
"""New, disposable internal lab. Never accepts a connection URL or remote target."""
import argparse, base64, hashlib, hmac, json, os, re, secrets, subprocess, time
from pathlib import Path
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]
STATE=Path(os.environ.get('PF_S02C2_STATE','/tmp/parkfinder-s02c3-private'))
PREFIX=os.environ.get('PF_LOCAL_PREFIX','pf-s02c3-online-beta')
if not re.fullmatch(r'pf-s02c[23](?:-[a-z0-9]+)*',PREFIX): raise SystemExit('INVALID_LAB_PREFIX')
DB='parkfinder_sprint02c2_lab'
PG=PREFIX+'-pg'
def run(args,body=None,check=True):
 r=subprocess.run(args,input=body,text=True,capture_output=True)
 if check and r.returncode:raise RuntimeError(r.stderr[-3000:])
 return r

def docker(*args,**kw):return run(['docker','--host=unix:///var/run/docker.sock',*args],**kw)
def sql(body,check=True):return docker('exec','-i',PG,'psql','-XqAt','-U','postgres','-d',DB,'-v','ON_ERROR_STOP=1',body=body,check=check)
def cfg():return json.loads((STATE/(PREFIX+'.json')).read_text())
def session():return "SET parkfinder.lab_seal = '"+cfg()['seal']+"';\n"
def token(role,sub=None,expires=600):
 c=cfg();p={'role':role,'exp':int(time.time())+expires,'aud':'authenticated'}
 if sub:p['sub']=sub
 enc=lambda b:base64.urlsafe_b64encode(b).rstrip(b'=')
 m=enc(b'{"alg":"HS256","typ":"JWT"}')+b'.'+enc(json.dumps(p).encode())
 return (m+b'.'+enc(hmac.digest(c['jwt'].encode(),m,'sha256'))).decode()
def service_ip(service):
 if service not in ('pg','auth','rest','curl'):raise ValueError('LOCAL_SERVICE_REQUIRED')
 obj=json.loads(docker('inspect',PREFIX+'-'+service).stdout)[0]
 if obj['Config'].get('Labels',{}).get('parkfinder.owner')!='sprint02c3':raise RuntimeError('FOREIGN_CONTAINER')
 net=json.loads(docker('network','inspect',PREFIX).stdout)[0]
 if not net['Internal']:raise RuntimeError('INTERNAL_NETWORK_REQUIRED')
 endpoint=obj['NetworkSettings']['Networks'].get(PREFIX)
 if not endpoint or endpoint['NetworkID']!=net['Id']:raise RuntimeError('FOREIGN_NETWORK')
 ip=endpoint['IPAddress']
 import ipaddress
 if not ipaddress.ip_address(ip).is_private:raise RuntimeError('PRIVATE_IPV4_REQUIRED')
 return ip

def wait_api(service,path):
 deadline=time.monotonic()+60
 while True:
  try:
   status,_=api(service,path)
   if status==200:return
  except RuntimeError:pass
  if time.monotonic()>deadline:raise RuntimeError('API_READINESS_TIMEOUT:'+service)
  time.sleep(.2)

def api(service,path,body=None,bearer=None,method=None):
 if service not in ('auth','rest'):raise ValueError('LOCAL_ONLY')
 port=9999 if service=='auth' else 3000
 cmd=['exec','-i',PREFIX+'-curl','curl','-4','--noproxy','*','-sS','--max-time','20','-w','\n%{http_code}']
 # Request headers travel via stdin curl config, not process arguments/logs.
 config='url = "http://'+PREFIX+'-'+service+':'+str(port)+path+'"\n'
 if bearer:config+='header = "Authorization: Bearer '+bearer+'"\n'
 if body is not None:
  # Curl config escaping: JSON data itself must be escaped once more.
  config+='header = "Content-Type: application/json"\n'
  config+='data = '+json.dumps(json.dumps(body))+'\n'
 if method:config+='request = "'+method+'"\n'
 cmd += ['--resolve',PREFIX+'-'+service+':'+str(port)+':'+service_ip(service)]
 r=docker(*cmd,'--config','-',body=config)
 raw,status=r.stdout.rsplit('\n',1)
 try:data=json.loads(raw)
 except ValueError:data=raw
 return int(status),data

def start():
 if docker('network','inspect',PREFIX,check=False).returncode==0:raise SystemExit('EXISTING_LAB_REFUSED')
 STATE.mkdir(parents=True,exist_ok=True,mode=0o700)
 c={k:secrets.token_hex(32) for k in ('jwt','password','seal')}
 f=STATE/(PREFIX+'.json');f.write_text(json.dumps(c));f.chmod(0o600)
 docker('network','create','--internal','--label','parkfinder.owner=sprint02c3',PREFIX)
 docker('volume','create','--label','parkfinder.owner=sprint02c3',PREFIX+'-data')
 # Existing named volumes are rejected before this command by the separate preflight below.
 docker('run','-d','--name',PG,'--network',PREFIX,'--label','parkfinder.owner=sprint02c3',
  '--mount','source='+PREFIX+'-data,target=/var/lib/postgresql/data','-e','POSTGRES_DB='+DB,
  '-e','POSTGRES_PASSWORD='+c['password'],'postgres:17.12-bookworm')
 deadline=time.monotonic()+60
 while True:
  ready=docker('exec',PG,'pg_isready','-h','127.0.0.1','-U','postgres','-d',DB,check=False)
  effective=docker('exec',PG,'sh','-c','PGPASSWORD="$POSTGRES_PASSWORD" psql -h 127.0.0.1 -U postgres -d '+DB+' -XqAt -v ON_ERROR_STOP=1 -c "SELECT 1"',check=False) if ready.returncode==0 else None
  if effective is not None and effective.returncode==0 and effective.stdout.strip()=='1':break
  if time.monotonic()>deadline:raise RuntimeError('POSTGRES_TCP_READINESS_TIMEOUT')
  time.sleep(.2)
 pgip=service_ip('pg')
 sql("CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS; CREATE ROLE authenticator NOINHERIT LOGIN; GRANT anon, authenticated, service_role TO authenticator; CREATE SCHEMA auth;")
 env={'GOTRUE_API_HOST':'0.0.0.0','GOTRUE_API_PORT':'9999','API_EXTERNAL_URL':'http://127.0.0.1:3292',
 'GOTRUE_DB_DRIVER':'postgres','GOTRUE_DB_DATABASE_URL':f"postgres://postgres:{c['password']}@{pgip}:5432/{DB}?sslmode=disable&search_path=auth",
 'GOTRUE_SITE_URL':'http://127.0.0.1:3292','GOTRUE_JWT_SECRET':c['jwt'],'GOTRUE_JWT_ADMIN_ROLES':'service_role',
 'GOTRUE_JWT_AUD':'authenticated','GOTRUE_JWT_DEFAULT_GROUP_NAME':'authenticated','GOTRUE_JWT_EXP':'3600',
 'GOTRUE_EXTERNAL_EMAIL_ENABLED':'true','GOTRUE_MAILER_AUTOCONFIRM':'true','GOTRUE_DISABLE_SIGNUP':'true',
 'GOTRUE_EXTERNAL_PHONE_ENABLED':'false','GOTRUE_MAILER_EXTERNAL_HOSTS':'localhost'}
 args=['run','-d','--name',PREFIX+'-auth','--network',PREFIX,'--label','parkfinder.owner=sprint02c3']
 for k,v in env.items():args+=['-e',k+'='+v]
 docker(*args,'supabase/gotrue:v2.183.0')
 docker('run','-d','--name',PREFIX+'-curl','--network',PREFIX,'--label','parkfinder.owner=sprint02c3','--entrypoint','sleep','curlimages/curl:8.17.0','infinity')
 for _ in range(40):
  try:
   if api('auth','/health')[0]==200:break
  except RuntimeError:pass
  time.sleep(.5)
 else:raise RuntimeError('AUTH_START_FAILED; inspect private container logs, do not publish secrets')
 sql("""CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid $$;
 GRANT USAGE ON SCHEMA auth TO anon,authenticated,service_role;""")
 paths=sorted((ROOT/'supabase/migrations').glob('*.sql'))
 paths += [next((ROOT/'supabase/sprint_02c').glob(n+'*.sql')) for n in ['01_','02_','04_','05_','06_','08_']]
 for p in paths:
  r=sql(p.read_text());(HERE/'evidence'/('bootstrap-'+p.name+'.log')).write_text(r.stdout+'\n'+r.stderr)
 # Observed pre-09 cancellation definition, retained verbatim from existing evidence.
 p=HERE/'sql/observed_cancel_reference.sql'
 sql("DO $install$ BEGIN EXECUTE convert_from(decode('"+p.read_bytes().hex()+"','hex'),'UTF8'); END $install$;")
 sid=sql('SELECT system_identifier FROM pg_control_system();').stdout.strip()
 c['system_identifier']=sid;f.write_text(json.dumps(c));f.chmod(0o600)
 sql("CREATE SCHEMA pf_consolidation; REVOKE ALL ON SCHEMA pf_consolidation FROM PUBLIC,anon,authenticated; CREATE TABLE pf_consolidation.lab_identity(database_name text, system_identifier text, seal_hash text); INSERT INTO pf_consolidation.lab_identity VALUES ('"+DB+"','"+sid+"',md5('"+c['seal']+"')); ")
 sql((HERE/'sql/lab_guard.sql').read_text())
 args=['run','-d','--name',PREFIX+'-rest','--network',PREFIX,'--label','parkfinder.owner=sprint02c3','-e',f'PGRST_DB_URI=postgres://authenticator@{pgip}:5432/{DB}','-e','PGRST_DB_ANON_ROLE=anon','-e','PGRST_JWT_SECRET='+c['jwt'],'-e','PGRST_DB_SCHEMAS=public','postgrest/postgrest:v14.1']
 # Password is supplied only through private local container environment.
 sql("ALTER ROLE authenticator PASSWORD '"+c['password']+"';")
 args[args.index(f'PGRST_DB_URI=postgres://authenticator@{pgip}:5432/{DB}')]=f"PGRST_DB_URI=postgres://authenticator:{c['password']}@{pgip}:5432/{DB}"
 docker(*args)
 wait_api('rest','/parking_facilities?select=id&limit=1')
 print('LAB_READY',PREFIX,DB,'system_identifier='+sid,'internal=true; published_ports=0; pre09 reference, no academic operator RPC')

def main():
 p=argparse.ArgumentParser();p.add_argument('action',choices=['start','identity','stop']);a=p.parse_args()
 if a.action=='start':
  if docker('volume','inspect',PREFIX+'-data',check=False).returncode==0:raise SystemExit('EXISTING_VOLUME_REFUSED')
  start()
 elif a.action=='stop':
  for service in ['rest','auth','curl','pg']:
   name=PREFIX+'-'+service
   r=docker('inspect',name,check=False)
   if r.returncode==0:
    obj=json.loads(r.stdout)[0]
    if obj['Config']['Labels'].get('parkfinder.owner')!='sprint02c3':raise SystemExit('FOREIGN_CONTAINER_REFUSED')
    docker('rm','-f',name)
  docker('network','rm',PREFIX)
  docker('volume','rm',PREFIX+'-data')
  print('Removed only labelled disposable lab '+PREFIX)
 else:print(sql(session()+"SELECT pf_consolidation.assert_lab(); SELECT current_database(),version();").stdout)
if __name__=='__main__':main()

def script(name,check=True):
 p=(HERE/'sql'/name).resolve()
 if HERE not in p.parents:raise ValueError('LOCAL_SCRIPT_REQUIRED')
 def expand(path):
  text=path.read_text()
  return re.sub(r'^\\ir ([a-zA-Z0-9_.-]+)\s*$',lambda m:expand(path.parent/m.group(1)),text,flags=re.M)
 return sql(session()+expand(p),check)
