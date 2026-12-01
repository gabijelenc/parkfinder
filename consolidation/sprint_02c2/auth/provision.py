"""Durable, reconciled provisioning using local GoTrue Admin only. No user-table inserts."""
import json,secrets,sys,uuid,os,hashlib,time
from pathlib import Path
from datetime import datetime,timezone
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import lab
D=json.loads((lab.ROOT/'datasets/caba_demo_60/catalog.json').read_text())
NS=uuid.UUID('f4e3304c-27f1-5b8b-82f0-d9eca458a99b')
IDENTITIES=[{'id':D['owner_id'],'email':D['owner_email'],'purpose':'occupancy fleet','role':'driver'},*[
 {'id':str(uuid.uuid5(NS,'s02c2:'+n)),'email':'s02c2-'+n+'@example.invalid','purpose':n,'role':'driver'} for n in ['driver-a','driver-b']]]
def now():return datetime.now(timezone.utc).isoformat()
def atomic(path,data):
 path.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
 temp=path.with_name(path.name+'.'+secrets.token_hex(4)+'.tmp')
 fd=os.open(temp,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
 with os.fdopen(fd,'w') as f:json.dump(data,f,indent=2);f.flush();os.fsync(f.fileno())
 os.replace(temp,path)
 fd=os.open(path.parent,os.O_RDONLY);os.fsync(fd);os.close(fd)
def load(path,default):return json.loads(path.read_text()) if path.exists() else default
def paths(batch):
 if not batch.replace('-','').isalnum():raise ValueError('INVALID_BATCH')
 return lab.STATE/(lab.PREFIX+'-'+batch+'-journal.json'),lab.STATE/(lab.PREFIX+'-identities.json')
def inspect_dependencies(uid):
 q="SELECT jsonb_build_object('profile',(SELECT to_jsonb(p) FROM profiles p WHERE id='UID'),'roles',(SELECT jsonb_agg(role ORDER BY role) FROM user_roles WHERE user_id='UID'),'business_refs',(SELECT count(*) FROM vehicles WHERE user_id='UID')+(SELECT count(*) FROM bookings WHERE user_id='UID')+(SELECT count(*) FROM favorite_garages WHERE user_id='UID')+(SELECT count(*) FROM operator_assignments WHERE user_id='UID')+(SELECT count(*) FROM audit_logs WHERE actor_id='UID'),'sessions',(SELECT count(*) FROM auth.sessions WHERE user_id='UID'));".replace('UID',str(uuid.UUID(uid)))
 return json.loads(lab.sql(q).stdout)
def _provision(identities=None,batch='drivers',expected_roles=('driver',)):
 identities=identities or IDENTITIES;jp,sp=paths(batch)
 journal=load(jp,{'batch':str(uuid.uuid4()),'batch_name':batch,'lab_system_identifier':lab.cfg()['system_identifier'],'entries':{},'created_at':now()})
 if journal['lab_system_identifier']!=lab.cfg()['system_identifier']:raise RuntimeError('JOURNAL_LAB_MISMATCH')
 credentials=load(sp,{})
 confirmed=0;mapping=[]
 for ordinal,i in enumerate(identities,1):
  e=journal['entries'].setdefault(i['id'],{'intended':i,'request_state':'PLANNED','ownership':'UNATTRIBUTED','nonce':secrets.token_hex(24),'events':[]})
  if e['intended']!=i:raise RuntimeError('JOURNAL_IDENTITY_CHANGED')
  def record(state,**data):
   e.update(data,request_state=state,updated_at=now());e['events'].append({'state':state,'timestamp':now()});atomic(jp,journal)
  record('RECONCILING')
  status,u=lab.api('auth','/admin/users/'+i['id'],bearer=lab.token('service_role'))
  if status==404:
   if e.get('returned_uuid'):raise RuntimeError('PREVIOUSLY_CREATED_USER_MISSING')
   credentials.setdefault(i['id'],secrets.token_urlsafe(24));atomic(sp,credentials)
   record('REQUEST_INTENT',ownership='PENDING',request_started_at=now())
   status,u=lab.api('auth','/admin/users',dict(id=i['id'],email=i['email'],password=credentials[i['id']],email_confirm=True,role='authenticated',user_metadata={'full_name':'Synthetic '+i['purpose'],'role':'admin'},app_metadata={'pf_provision_batch':journal['batch'],'pf_provision_nonce':e['nonce']}),lab.token('service_role'))
   if status not in (200,201):record('REQUEST_FAILED',http_status=status);raise RuntimeError('AUTH_PROVISION_FAILED '+str(status))
   if int(os.environ.get('PF_AUTH_LOSE_RESPONSE_AT','0'))==ordinal:
    # Server committed, but journal intentionally has only the durable intent.
    raise RuntimeError('INJECTED_RESPONSE_LOSS; reconcile before any retry')
   record('CREATION_CONFIRMED',ownership='CREATED_BY_BATCH',returned_uuid=u['id'])
  elif status==200:
   same=(u.get('app_metadata',{}).get('pf_provision_batch')==journal['batch'] and u.get('app_metadata',{}).get('pf_provision_nonce')==e['nonce'])
   if same:record('RECONCILED_CREATED',ownership='CREATED_BY_BATCH',returned_uuid=u['id'],reconciliation='Admin GET proved durable intent marker')
   elif e.get('ownership')=='CREATED_BY_BATCH':raise RuntimeError('USER_OWNERSHIP_MARKER_DRIFT')
   else:record('EXISTING_CONFIRMED',ownership='PREEXISTING',returned_uuid=u['id'])
  else:record('LOOKUP_FAILED',http_status=status);raise RuntimeError('AUTH_LOOKUP_FAILED '+str(status))
  assert u['id']==i['id'] and u['email']==i['email'] and u['role']=='authenticated' and u.get('email_confirmed_at'),'AUTH_IDENTITY_MISMATCH'
  deps=inspect_dependencies(i['id']);assert deps['profile'] and deps['roles'] and set(deps['roles'])<=set(expected_roles),'ROLE_PROFILE_MISMATCH'
  record('VERIFIED',profile=True,roles=deps['roles'],business_refs=deps['business_refs'],sessions=deps['sessions'],reconciliation='verified')
  mapping.append(i|{'created_this_run':e['ownership']=='CREATED_BY_BATCH','auth_provider':'local GoTrue Admin API','confirmed':True,'user_metadata_role_ignored':True})
  # Public mapping is incremental too; a crash never hides a confirmed account.
  target=lab.HERE/'auth'/('synthetic_identity_mapping.json' if batch=='drivers' else batch+'-mapping.json')
  atomic(target,mapping)
  confirmed+=1
  if int(os.environ.get('PF_AUTH_FAIL_AFTER_CONFIRMED','0'))==confirmed:raise RuntimeError('INJECTED_AFTER_CONFIRMED_'+str(confirmed))
 return mapping

def provision(identities=None,batch='drivers',expected_roles=('driver',)):
 import fcntl
 path=lab.STATE/(lab.PREFIX+'-provision.lock')
 fd=os.open(path,os.O_CREAT|os.O_RDWR,0o600)
 with os.fdopen(fd,'w') as f:
  fcntl.flock(f,fcntl.LOCK_EX)
  return _provision(identities,batch,expected_roles)

def compensate(batch='drivers',apply=False):
 jp,_=paths(batch);j=load(jp,None)
 if not j:return []
 if j['lab_system_identifier']!=lab.cfg()['system_identifier']:raise RuntimeError('JOURNAL_LAB_MISMATCH')
 lab.sql(lab.session()+'SELECT pf_consolidation.assert_lab();')
 report=[]
 for uid,e in j['entries'].items():
  status,u=lab.api('auth','/admin/users/'+uid,bearer=lab.token('service_role'))
  if status==404:report.append({'id':uid,'state':'ABSENT','action':'none'});continue
  owned=e.get('ownership')=='CREATED_BY_BATCH' and u.get('app_metadata',{}).get('pf_provision_batch')==j['batch'] and u.get('app_metadata',{}).get('pf_provision_nonce')==e['nonce']
  d=inspect_dependencies(uid)
  # Inspect all profile foreign keys, including future tables, excluding only exact automatic defaults.
  fkrefs=lab.sql("""DO $$ DECLARE r record; n bigint; BEGIN FOR r IN SELECT c.conrelid::regclass t,a.attname col FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=c.conkey[1] WHERE c.contype='f' AND c.confrelid='public.profiles'::regclass AND c.conrelid NOT IN ('user_roles'::regclass,'notification_preferences'::regclass) LOOP EXECUTE format('SELECT count(*) FROM %s WHERE %I=$1',r.t,r.col) INTO n USING 'UID'::uuid; IF n>0 THEN RAISE EXCEPTION 'ACTIVE_REFERENCE:%',r.t; END IF; END LOOP; END $$;""".replace('UID',uid),False)
  safe=owned and not d['business_refs'] and not d['sessions'] and not u.get('last_sign_in_at') and fkrefs.returncode==0 and d['roles']==['driver']
  row={'id':uid,'owned_by_batch':owned,'business_refs':d['business_refs'],'sessions':d['sessions'],'safe_unused':safe,'action':'REFUSE' if not safe else 'DRY_RUN_DELETE'}
  if apply and safe:
   prefs=lab.sql("SELECT coalesce(jsonb_agg(to_jsonb(p)),'[]') FROM notification_preferences p WHERE user_id='"+uid+"';").stdout.strip()
   e['compensation']={'state':'INTENT','at':now(),'automatic_preferences':json.loads(prefs)};atomic(jp,j)
   # No business row/cascade deletion; only the verified unused identity's exact automatic leaves.
   lab.sql("DELETE FROM notification_preferences WHERE user_id='"+uid+"';")
   status,_=lab.api('auth','/admin/users/'+uid,bearer=lab.token('service_role'),method='DELETE')
   exists,_=lab.api('auth','/admin/users/'+uid,bearer=lab.token('service_role'))
   if exists==404:row['action']='COMPENSATED';e['compensation']['state']='CONFIRMED_ABSENT'
   else:
    lab.sql("INSERT INTO notification_preferences SELECT * FROM jsonb_populate_recordset(NULL::notification_preferences,'"+prefs.replace("'","''")+"'::jsonb) ON CONFLICT DO NOTHING;")
    row['action']='RETAINED_ADMIN_DELETE_UNCONFIRMED';e['compensation']['state']='RETAINED_LEAVES_RESTORED'
   atomic(jp,j)
  report.append(row)
 return report

def login(uid):
 i=next(i for i in IDENTITIES if i['id']==uid);password=load(lab.STATE/(lab.PREFIX+'-identities.json'),{})[uid]
 status,body=lab.api('auth','/token?grant_type=password',{'email':i['email'],'password':password});assert status==200,'AUTH_LOGIN_FAILED'
 return body['access_token']
if __name__=='__main__':
 import argparse
 p=argparse.ArgumentParser();p.add_argument('--compensate',action='store_true');p.add_argument('--apply',action='store_true');p.add_argument('--batch',default='drivers');a=p.parse_args()
 print(json.dumps(compensate(a.batch,a.apply) if a.compensate else provision(batch=a.batch),indent=2))
