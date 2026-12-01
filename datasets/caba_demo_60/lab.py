"""Dedicated disposable lab. No remote connection parameters are accepted."""
import argparse
import hashlib
import importlib.util
import json
import os
import subprocess
import sys
import time
import re
import runpy
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
PREFIX = os.environ.get('PF_LOCAL_PREFIX', 'pf-v3-caba-final')
if not re.fullmatch(r'pf-[a-z0-9-]+', PREFIX) or PREFIX in {'pf-v3-uat','pf-v3-academic','pf-caba-demo'}:
    raise ValueError('Use a separate CABA integration prefix; preserved labs are protected')
PORT = int(os.environ.get('PF_V3_PORT', '3217'))
if PORT < 1024 or PORT > 65535: raise ValueError('Invalid loopback port')
DB = 'parkfinder_caba_demo'
LABEL = 'com.parkfinder.synthetic=caba-demo-60-v1'
OWNER = 'com.parkfinder.integration=caba-on-62c1c2d'
IMAGES = ['postgres:17.12-bookworm','postgrest/postgrest:v14.1','curlimages/curl:8.17.0']


def command(args, **kw):
    result=subprocess.run(args,capture_output=True,text=True,**kw)
    if result.returncode:
        raise RuntimeError(f'Local command failed (exit {result.returncode}): '+result.stderr[-3000:])
    return result.stdout.strip()


def sql(text):
    return command(['docker','exec','-i',PREFIX+'-pg','psql','-XqAt','-U','postgres','-d',DB,'-v','ON_ERROR_STOP=1'],input=text)


def seed():
    # Enforce dedicated container identity/network in addition to the SQL guard.
    detail=json.loads(command(['docker','inspect',PREFIX+'-pg']))[0]
    assert detail['Config']['Labels'].get('com.parkfinder.synthetic')=='caba-demo-60-v1'
    assert detail['Config']['Labels'].get('com.parkfinder.integration')=='caba-on-62c1c2d'
    assert not detail['HostConfig']['PortBindings']
    assert list(detail['NetworkSettings']['Networks'])==[PREFIX]
    assert json.loads(command(['docker','network','inspect',PREFIX]))[0]['Internal']
    return sql("SET parkfinder.synthetic_lab='caba-demo-60-v1';\n"+(HERE/'seed.sql').read_text())


def init():
    for image in IMAGES:
        command(['docker','image','inspect',image])  # Images must be installed explicitly; no hidden pull.
    command(['docker','network','create','--internal','--label',LABEL,'--label',OWNER,PREFIX])
    command(['docker','run','-d','--name',PREFIX+'-pg','--label',LABEL,'--label',OWNER,'--network',PREFIX,'-e','POSTGRES_HOST_AUTH_METHOD=trust','-e','POSTGRES_DB='+DB,IMAGES[0]])
    for _ in range(60):
        p=subprocess.run(['docker','exec',PREFIX+'-pg','pg_isready','-h','127.0.0.1','-U','postgres','-d',DB],capture_output=True)
        if p.returncode==0: break
        time.sleep(.5)
    else: raise RuntimeError('Dedicated database not ready')
    sql((REPO/'tools/academic/platform.sql').read_text())
    for file in sorted((REPO/'supabase/migrations').glob('*.sql')):
        sql(file.read_text());print('OK',file.relative_to(REPO),flush=True)
    for n in ['01','02','04','05','06','08','09']:
        if PREFIX.startswith('pf-s02c3-') and n=='09':
            print('SKIP migration 09: Sprint 2C.3 preserves pre-09 contract',flush=True);continue
        file=next((REPO/'supabase/sprint_02c').glob(n+'_*.sql'))
        sql(file.read_text());print('OK',file.relative_to(REPO),flush=True)
    sql((REPO/'tools/academic/operator.sql').read_text())
    # Infrastructure-only digest, synthetic local secret never printed or stored in Git.
    secret=os.urandom(32).hex()
    command(['docker','run','-d','--name',PREFIX+'-rest','--label',LABEL,'--label',OWNER,'--network',PREFIX,
             '-e',f'PGRST_DB_URI=postgres://authenticator@{PREFIX}-pg:5432/{DB}',
             '-e','PGRST_DB_ANON_ROLE=anon','-e','PGRST_JWT_SECRET='+secret,IMAGES[1]])
    command(['docker','run','-d','--name',PREFIX+'-http','--label',LABEL,'--label',OWNER,'--network',PREFIX,'--entrypoint','sleep',IMAGES[2],'2147483647'])
    for suffix in ['pg','rest','http']:
        assert command(['docker','inspect',PREFIX+'-'+suffix,'--format','{{len .HostConfig.PortBindings}}'])=='0'
    print('READY: dedicated internal network; zero published container ports',flush=True)


def provision_operators(namespace):
    from prepare_operator_fixtures import build
    fixture=build()
    payload=json.dumps(fixture['operators'],ensure_ascii=False)
    statement="""BEGIN;
    CREATE TEMP TABLE _caba_ops ON COMMIT DROP AS SELECT * FROM jsonb_to_recordset($ops$"""+payload+"""$ops$::jsonb) AS f(user_id uuid,email text,"fullName" text,"facilityUuid" uuid);
    INSERT INTO auth.users(id,email,raw_user_meta_data) SELECT user_id,email,jsonb_build_object('full_name',"fullName") FROM _caba_ops ON CONFLICT(id) DO NOTHING;
    DO $$ BEGIN IF EXISTS(SELECT FROM _caba_ops f JOIN auth.users u ON u.id=f.user_id WHERE u.email<>f.email) THEN RAISE EXCEPTION 'Synthetic operator identity conflict'; END IF; END $$;
    INSERT INTO user_roles(user_id,role) SELECT user_id,'operator' FROM _caba_ops ON CONFLICT DO NOTHING;
    INSERT INTO operator_assignments(user_id,facility_id) SELECT user_id,"facilityUuid" FROM _caba_ops ON CONFLICT DO NOTHING;
    COMMIT;"""
    namespace['psql'](statement)
    for actor in fixture['operators']:
        user=namespace['suite'].BACKEND.ensure_user(actor['email'],'academic',actor['fullName'])
        user['id']=actor['user_id']
        namespace['op_ids'][actor['key']]=actor['user_id']
    print('60 synthetic operators bound to their own CABA facilities; original actors unchanged',flush=True)


def serve():
    # Import current stabilized helpers normally: no old runtime or source rewriting.
    os.environ['PF_LOCAL_PREFIX']=PREFIX
    os.environ['PF_LOCAL_DB']=DB
    os.environ['PF_V3_PORT']=str(PORT)
    spec=importlib.util.spec_from_file_location('local_db',REPO/'tools/academic/local_db.py')
    local=importlib.util.module_from_spec(spec);sys.modules['local_db']=local;spec.loader.exec_module(local)
    env=json.loads(command(['docker','inspect','--format','{{json .Config.Env}}',PREFIX+'-rest']))
    os.environ['PF_LOCAL_JWT_SECRET']=next(v.split('=',1)[1] for v in env if v.startswith('PGRST_JWT_SECRET='))
    namespace=runpy.run_path(str(REPO/'tools/academic/server.py'),run_name='caba_integrated_server')
    provision_operators(namespace)
    original_bridge=(REPO/'integration-bridge.js').read_text()
    needle="['garage-obelisco','garage-recoleta','garage-chacarita'].includes(b.garageId)"
    assert original_bridge.count(needle)==1, 'Frozen bridge contract changed; review required'
    fixture=json.loads((HERE/'services.json').read_text())
    slugs=['garage-obelisco','garage-recoleta','garage-chacarita']+fixture['linkedServiceSlugs']
    assert len(fixture['linkedServiceSlugs'])==15
    bridge=original_bridge.replace(needle,json.dumps(slugs)+'.includes(b.garageId)')
    bridge=(HERE/'services-bootstrap.js').read_text()+'\n'+(HERE/'operator-bootstrap.js').read_text()+'\n'+bridge
    class DatasetHandler(namespace['Handler']):
        def _get(self):
            if self.path.split('?')[0]=='/integration-bridge.js':
                payload=bridge.encode()
                self.send_response(200)
                self.send_header('Content-Type','application/javascript; charset=utf-8')
                self.send_header('Content-Length',str(len(payload)))
                self.send_header('Cache-Control','no-store')
                self.end_headers();self.wfile.write(payload)
                return
            super()._get()
    import http.server
    server=http.server.ThreadingHTTPServer(('127.0.0.1',PORT),DatasetHandler)
    print(f'CABA integrated demo at http://127.0.0.1:{PORT}; prefix={PREFIX}; 15 service facilities / 5 optional simulated EV',flush=True)
    server.serve_forever()


def stop():
    for suffix in ['http','rest','pg']:
        name=PREFIX+'-'+suffix
        check=subprocess.run(['docker','inspect',name],capture_output=True,text=True)
        if check.returncode:
            continue
        obj=json.loads(check.stdout)[0]
        assert obj['Config']['Labels'].get('com.parkfinder.synthetic')=='caba-demo-60-v1'
        assert obj['Config']['Labels'].get('com.parkfinder.integration')=='caba-on-62c1c2d'
        command(['docker','rm','-f','-v',name])
    check=subprocess.run(['docker','network','inspect',PREFIX],capture_output=True,text=True)
    if check.returncode==0:
        assert json.loads(check.stdout)[0]['Labels'].get('com.parkfinder.synthetic')=='caba-demo-60-v1'
        assert json.loads(check.stdout)[0]['Labels'].get('com.parkfinder.integration')=='caba-on-62c1c2d'
        command(['docker','network','rm',PREFIX])
    print('Removed only the labelled CABA synthetic laboratory')


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('action',choices=['init','seed','serve','stop'])
    a=p.parse_args()
    globals()[a.action]()
