"""Supported local GoTrue Admin API only; passwords/tokens remain outside evidence."""
import json,secrets,sys,uuid
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import lab
D=json.loads((lab.ROOT/'datasets/caba_demo_60/catalog.json').read_text())
NS=uuid.UUID('f4e3304c-27f1-5b8b-82f0-d9eca458a99b')
IDENTITIES=[{'id':D['owner_id'],'email':D['owner_email'],'purpose':'occupancy fleet','role':'driver'},*[
 {'id':str(uuid.uuid5(NS,'s02c2:'+n)),'email':'s02c2-'+n+'@example.invalid','purpose':n,'role':'driver'} for n in ['driver-a','driver-b']]]
def provision():
 secretpath=lab.STATE/(lab.PREFIX+'-identities.json')
 secretsmap=json.loads(secretpath.read_text()) if secretpath.exists() else {}
 mapping=[]
 for i in IDENTITIES:
  status,u=lab.api('auth','/admin/users/'+i['id'],bearer=lab.token('service_role'))
  if status==404:
   password=secrets.token_urlsafe(24)
   status,u=lab.api('auth','/admin/users',dict(id=i['id'],email=i['email'],password=password,email_confirm=True,role='authenticated',user_metadata={'full_name':'Synthetic '+i['purpose'],'role':'admin'}),lab.token('service_role'))
   if status not in (200,201):raise RuntimeError('AUTH_PROVISION_FAILED '+str(status))
   secretsmap[i['id']]=password
   secretpath.write_text(json.dumps(secretsmap));secretpath.chmod(0o600)
   created=True
  elif status==200:created=False
  else:raise RuntimeError('AUTH_LOOKUP_FAILED '+str(status))
  assert u['id']==i['id'] and u['email']==i['email'] and u['role']=='authenticated' and u.get('email_confirmed_at'),'AUTH_IDENTITY_MISMATCH'
  # Do not overwrite or reset existing identity; missing private credentials block login, not identity validation.
  roles=lab.sql("SELECT role FROM user_roles WHERE user_id='"+i['id']+"' ORDER BY role;").stdout.splitlines()
  assert roles==['driver'],'ROLE_TRIGGER_NOT_LEAST_PRIVILEGE'
  assert lab.sql("SELECT count(*) FROM profiles WHERE id='"+i['id']+"';").stdout.strip()=='1'
  mapping.append(i|{'created_this_run':created,'auth_provider':'local GoTrue Admin API','confirmed':True,'user_metadata_role_ignored':True})
 (lab.HERE/'auth/synthetic_identity_mapping.json').write_text(json.dumps(mapping,indent=2))
 return mapping

def login(uid):
 i=next(i for i in IDENTITIES if i['id']==uid)
 password=json.loads((lab.STATE/(lab.PREFIX+'-identities.json')).read_text())[uid]
 status,body=lab.api('auth','/token?grant_type=password',{'email':i['email'],'password':password})
 assert status==200,'AUTH_LOGIN_FAILED'
 return body['access_token']
if __name__=='__main__':print(json.dumps(provision(),indent=2))
