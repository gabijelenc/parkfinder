import sys,subprocess,json,os,hashlib
from pathlib import Path
H=Path(__file__).resolve().parents[1];R=H.parents[1];L=R/'consolidation/sprint_02c2';sys.path.insert(0,str(L));sys.path.insert(0,str(L/'tests'));import lab
from auth.provision import provision,IDENTITIES,login
from api_helpers import base_history
from snapshot import snapshot
assert lab.PREFIX=='pf-s02c3-release-catalog-review'
E=H/'evidence/catalog-review';E.mkdir(exist_ok=True)
r=subprocess.run(['python',str(L/'lab.py'),'start'],capture_output=True,text=True);(E/'start.log').write_text(r.stdout+r.stderr);assert r.returncode==0
provision();base_history();baseline=snapshot()
forward=(H/'sql/CATALOG_RELEASE_REVIEW_ONLY.sql').read_text().replace('\\ir catalog_manifest_projection.sql',(H/'sql/catalog_manifest_projection.sql').read_text())
inverse=(H/'sql/CATALOG_INVERSE_REVIEW_ONLY.sql').read_text()
def execute(text,label,commit=False):
 if commit:text=text.rsplit('ROLLBACK;',1)[0]+'COMMIT;\n'
 p=lab.sql(lab.session()+"SET parkfinder.release.context='LOCAL_REHEARSAL';\n"+text,False);(E/(label+'.log')).write_text(p.stdout+'\n'+p.stderr);return p
blocked=lab.sql(lab.session()+forward,False);assert blocked.returncode!=0 and 'REVIEW_ONLY_REMOTE_EXECUTION_NOT_AUTHORIZED' in blocked.stderr
(E/'default-stop.log').write_text(blocked.stdout+blocked.stderr)
a=execute(forward,'first-committed-local-only',True);assert a.returncode==0,a.stderr[-200:]
first=[json.loads(l) for l in a.stdout.splitlines() if l.startswith('{')];assert sum(x['inserted'] for x in first)==4917
before=snapshot();b=execute(forward,'replay-local-only',True);assert b.returncode==0,b.stderr[-200:];assert snapshot()==before
assert all(x['inserted']==0 for x in [json.loads(l) for l in b.stdout.splitlines() if l.startswith('{')])
f=json.loads((R/'datasets/caba_demo_60/catalog.json').read_text())['facilities'][0]['id'];changed=inverse.replace('DO $locks$',"UPDATE public.parking_facilities SET name=name||' controlled drift' WHERE id='"+f+"';\nDO $locks$",1)
p=execute(changed,'drift-stop',True);assert p.returncode!=0 and 'OWNED_ROW_DRIFT' in p.stderr;assert snapshot()==before
p=execute(inverse,'exact-inverse',True);assert p.returncode==0,p.stderr[-300:];assert snapshot()==baseline
p=execute(forward,'reconstruction',True);assert p.returncode==0
token=login(IDENTITIES[1]['id']);c,_=lab.api('rest','/favorite_garages',{'user_id':IDENTITIES[1]['id'],'facility_id':f},token);assert c in (200,201)
activity=snapshot();p=execute(inverse,'posterior-favorite-stop',True);assert p.returncode!=0 and ('POSTERIOR_DEPENDENCY' in p.stderr or 'POSTERIOR_AUDIT' in p.stderr);assert snapshot()==activity
result={'id':'REL-CATALOG-REVIEW','result':'PASS','prefix':lab.PREFIX,'system_identifier':lab.cfg()['system_identifier'],'new_forward_rows':4917,'facilities_added':60,'spaces_added':3900,'committed_local_replay_inserts':0,'original_public_Auth_rows_and_ACL_unchanged_after_inverse':True,'original_synthetic_bookings':5,'original_synthetic_payments':5,'controlled_drift':'STOP; entire transaction rolled back','posterior_authenticated_favorite':'STOP; legitimate row retained; no partial deletion','default_remote_context':'STOP before DDL','remote_execution':False,'scope':'New review envelope rehearsed only on an independently fresh local volume. Original LOCAL_ONLY seeds/guards unchanged. Future target binding and remote authorization not provided.'}
(H/'evidence/catalog-review.json').write_text(json.dumps(result,indent=2));print(json.dumps(result))
subprocess.run(['python',str(L/'lab.py'),'stop'],check=True,capture_output=True)
