import os,subprocess,json,time,hashlib
from pathlib import Path
H=Path(__file__).resolve().parents[1];R=H.parents[1];L=R/'consolidation/sprint_02c2';results=[]
for i in range(1,6):
 prefix=f'pf-s02c3-cold-{i}';env=dict(os.environ,PF_LOCAL_PREFIX=prefix);start=time.monotonic()
 p=subprocess.run(['python','lab.py','start'],cwd=L,env=env,text=True,capture_output=True)
 (H/f'evidence/cold-{i}-start.log').write_text(p.stdout+'\n'+p.stderr)
 if p.returncode:raise RuntimeError('COLD_BOOT_FAILED '+str(i))
 cfg=json.loads((Path('/tmp/parkfinder-s02c3-private')/(prefix+'.json')).read_text())
 logs={}
 for service in ['pg','auth','rest']:
  x=subprocess.run(['docker','logs',prefix+'-'+service],text=True,capture_output=True);b=x.stdout+'\n'+x.stderr
  for k in ['password','jwt','seal']:b=b.replace(cfg[k],'[REDACTED_LOCAL_SECRET]')
  (H/f'evidence/cold-{i}-{service}.log').write_text(b)
 check=subprocess.run(['python','lab.py','identity'],cwd=L,env=env,text=True,capture_output=True,check=True)
 results.append({'id':f'S3-BOOT-{i}','result':'PASS','prefix':prefix,'system_identifier':cfg['system_identifier'],'seconds':round(time.monotonic()-start,3),'query':check.stdout,'method':'pg_isready TCP + authenticated TCP SELECT 1; full schema/Auth/PostgREST ready before dependent use'})
 subprocess.run(['python','lab.py','stop'],cwd=L,env=env,check=True,capture_output=True)
 print('cold',i,'PASS',flush=True)
(H/'evidence/cold-boots.json').write_text(json.dumps(results,indent=2))
