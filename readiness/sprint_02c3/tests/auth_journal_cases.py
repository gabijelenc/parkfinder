import sys,json,uuid,subprocess,os,hashlib
from pathlib import Path
H=Path(__file__).resolve().parents[1];ROOT=H.parents[1];L=ROOT/'consolidation/sprint_02c2'
sys.path.insert(0,str(L));import lab
from auth.provision import provision,compensate,paths
cases=[]
for fault in ['after1','after2','after3','lost1','lost2','lost3']:
 batch='s03-'+fault
 ids=[{'id':str(uuid.uuid5(uuid.NAMESPACE_DNS,lab.PREFIX+':'+batch+':'+str(i))),'email':batch+'-'+str(i)+'@example.invalid','purpose':'provisioning compensation QA','role':'driver'} for i in range(3)]
 ep=lab.STATE/(lab.PREFIX+'-'+batch+'-intended.json');ep.write_text(json.dumps(ids));ep.chmod(0o600)
 code="import sys,json;sys.path.insert(0,"+repr(str(L))+");from auth.provision import provision;provision(json.load(open("+repr(str(ep))+")),batch="+repr(batch)+")"
 env=dict(os.environ)
 if fault.startswith('after'):env['PF_AUTH_FAIL_AFTER_CONFIRMED']=fault[-1]
 else:env['PF_AUTH_LOSE_RESPONSE_AT']=fault[-1]
 r=subprocess.run(['python','-c',code],env=env,capture_output=True,text=True);assert r.returncode!=0
 # A genuinely new process reconciles the durable journal and Admin state before any write.
 again=subprocess.run(['python','-c',code],capture_output=True,text=True);assert again.returncode==0,again.stderr
 jp,_=paths(batch);j=json.loads(jp.read_text());assert len(j['entries'])==3 and all(e.get('returned_uuid')==uid and e['request_state']=='VERIFIED' for uid,e in j['entries'].items())
 dry=compensate(batch);assert all(e['safe_unused'] and e['action']=='DRY_RUN_DELETE' for e in dry),dry
 result=compensate(batch,True);assert all(e['action']=='COMPENSATED' for e in result),result
 for uid in [i['id'] for i in ids]:assert lab.api('auth','/admin/users/'+uid,bearer=lab.token('service_role'))[0]==404
 # Private nonce/passwords never enter exported evidence.
 cases.append({'id':'S3-AUTH-'+fault,'result':'PASS','failure_exit':r.returncode,'process_restart':True,'reconciled_users':3,'dry_run':dry,'compensation':result,'journal_states':{uid:{'state':e['request_state'],'ownership':e['ownership'],'events':e['events']} for uid,e in j['entries'].items()}})
 print(fault,'PASS',flush=True)
# An active preexisting batch identity is never deleted by compensation.
active=compensate('drivers');assert all(r['action']=='REFUSE' for r in active),active
(H/'evidence/auth-journal-tests.json').write_text(json.dumps({'cases':cases,'active_main_users_refused':active,'no_secrets_exported':True},indent=2))
