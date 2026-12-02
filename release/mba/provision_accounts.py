"""Six synthetic Auth Admin accounts only; never writes auth tables with SQL."""
import argparse,getpass,json,os,secrets,sys,urllib.request,urllib.error
from pathlib import Path
W=Path(__file__).resolve().parent;BASE='https://qerrmfdpxbjwmeprwrbc.supabase.co';BATCH='PF-MBA-20261202-a084ef8'
a=argparse.ArgumentParser();a.add_argument('--authorized',required=True);a.add_argument('--private-dir',type=Path,required=True);x=a.parse_args()
if x.authorized!=BATCH:raise SystemExit('OWNER_FINAL_AUTHORIZATION_REQUIRED')
key=os.environ.get('SUPABASE_SECRET_KEY') or getpass.getpass('Supabase secret/service_role key (hidden, never logged): ')
if not key.startswith(('sb_secret_','eyJ')):raise SystemExit('AUTH_ADMIN_KEY_REQUIRED')
P=x.private_dir.resolve();P.mkdir(parents=True,exist_ok=True,mode=0o700);P.chmod(0o700);journal=P/'demo-users.private.json'
state=json.loads(journal.read_text()) if journal.exists() else {'batch':BATCH,'users':{}}
if state['batch']!=BATCH:raise SystemExit('FOREIGN_PRIVATE_JOURNAL')
def save():
 t=P/'journal.tmp';t.write_text(json.dumps(state,indent=2));t.chmod(0o600);t.replace(journal)
def api(method,path,body=None):
 req=urllib.request.Request(BASE+'/auth/v1'+path,data=None if body is None else json.dumps(body).encode(),method=method,headers={'apikey':key,'Authorization':'Bearer '+key,'Content-Type':'application/json'})
 try:
  with urllib.request.urlopen(req,timeout=30) as r:return json.load(r)
 except urllib.error.HTTPError as e:raise RuntimeError('AUTH_ADMIN_HTTP_'+str(e.code)+'; no write retry; private journal retained') from None
 except urllib.error.URLError:raise RuntimeError('AUTH_ADMIN_TRANSPORT_UNCERTAIN; no write retry; inspect private intent before resuming') from None
existing={};page=1
while True:
 items=api('GET',f'/admin/users?page={page}&per_page=100').get('users',[])
 for u in items:
  if u.get('email') in {a['email'] for a in json.loads((W/'accounts.public.json').read_text())['accounts']}:existing[u['email']]=u
 if len(items)<100:break
 page+=1
receipt=[]
for account in json.loads((W/'accounts.public.json').read_text())['accounts']:
 email=account['email'];intent=state['users'].get(email)
 if not intent and email in existing:raise SystemExit('EXISTING_ACCOUNT_REQUIRES_ORIGINAL_PRIVATE_JOURNAL: '+email)
 if not intent:intent={'email':email,'password':secrets.token_urlsafe(24),'status':'intent_saved_before_remote_POST'};state['users'][email]=intent;save()
 u=existing.get(email)
 if u:
  if u.get('app_metadata',{}).get('pf_release_batch')!=BATCH:raise SystemExit('EXISTING_EMAIL_NOT_OWNED_BY_THIS_BATCH: '+email)
  if not intent.get('id') and intent['status']!='intent_saved_before_remote_POST':raise SystemExit('PRIVATE_JOURNAL_RECONCILIATION_REQUIRED')
 else:
  u=api('POST','/admin/users',{'email':email,'password':intent['password'],'email_confirm':True,'user_metadata':{'full_name':account['name']},'app_metadata':{'pf_release_batch':BATCH}})
  if 'user' in u:u=u['user']
 if u.get('email')!=email or not u.get('id') or u.get('app_metadata',{}).get('pf_release_batch')!=BATCH:raise SystemExit('ADMIN_CREATION_MAPPING_MISMATCH')
 intent.update({'id':u['id'],'role':account['role'],'facility_id':account.get('facility_id'),'status':'created_confirmed'});save();receipt.append({k:intent[k] for k in ['id','email','role','facility_id','status']})
(W/'users.sanitized-receipt.json').write_text(json.dumps({'batch':BATCH,'users':receipt},indent=2))
print('AUTH_ADMIN_CREATED_OR_RECONCILED',len(receipt),'individual synthetic users. Passwords remain only in owner private journal; no invitations or credential reset.')
