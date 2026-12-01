"""Enable public signup only in the dedicated disposable Auth test lab."""
from pathlib import Path
import sys,json
H=Path(__file__).resolve().parent;R=H.parents[1];sys.path.insert(0,str(R/'consolidation/sprint_02c2'));import lab
assert lab.PREFIX=='pf-s02c3-mba-auth'
lab.sql(lab.session()+'SELECT pf_consolidation.assert_lab();')
o=json.loads(lab.docker('inspect',lab.PREFIX+'-auth').stdout)[0]
assert o['Config']['Labels']['parkfinder.owner']=='sprint02c3'
e=dict(e.split('=',1) for e in o['Config']['Env']);e['GOTRUE_DISABLE_SIGNUP']='false';e['GOTRUE_SITE_URL']='http://127.0.0.1:3318';e['API_EXTERNAL_URL']='http://127.0.0.1:3318/api/auth/v1'
f=lab.STATE/'auth-signup-private.env';f.write_text('\n'.join(k+'='+v for k,v in e.items())+'\n');f.chmod(0o600)
lab.docker('rm','-f',lab.PREFIX+'-auth');lab.docker('run','-d','--name',lab.PREFIX+'-auth','--network',lab.PREFIX,'--label','parkfinder.owner=sprint02c3','--env-file',str(f),o['Config']['Image']);lab.wait_api('auth','/health');print('Dedicated synthetic Auth lab signup enabled; primary remote project untouched; no secrets printed')
