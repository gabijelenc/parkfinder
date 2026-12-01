import sys,json,uuid
from pathlib import Path
H=Path(__file__).resolve().parents[1];ROOT=H.parents[1]
sys.path.insert(0,str(ROOT/'consolidation/sprint_02c2'));import lab
from auth.provision import provision
IDENTITIES=[{'id':str(uuid.uuid5(uuid.NAMESPACE_URL,'parkfinder-s02c3:'+name)),'email':name+'@example.invalid','purpose':'online beta '+role,'role':role} for name,role in [('online-driver-1','driver'),('online-driver-2','driver'),('online-operator-1','operator'),('online-operator-2','operator')]]
if __name__=='__main__':
 provision(IDENTITIES,batch='online-team',expected_roles=('driver','operator'))
 data=json.loads((ROOT/'datasets/caba_demo_60/catalog.json').read_text());assign=[];statements=[]
 for i,p in enumerate(IDENTITIES[2:]):
  f=data['facilities'][i];assign.append({'user_id':p['id'],'email':p['email'],'role':'operator','facility_id':f['id'],'facility_slug':f['slug']})
  statements+=["INSERT INTO public.user_roles(user_id,role) VALUES ('"+p['id']+"','operator') ON CONFLICT DO NOTHING;","DELETE FROM public.user_roles WHERE user_id='"+p['id']+"' AND role='driver';","INSERT INTO public.operator_assignments(user_id,facility_id) VALUES ('"+p['id']+"','"+f['id']+"') ON CONFLICT DO NOTHING;"]
 sql='BEGIN;\nSELECT pf_consolidation.assert_lab();\n'+'\n'.join(statements)+"\nINSERT INTO audit_logs(action,entity_type,details) VALUES('beta.operator.provision','synthetic_batch','{\"operators\":2,\"source\":\"local_Admin_and_owner_SQL\"}');\nCOMMIT;"
 (H/'sql/operator_assignments_local.sql').write_text(sql)
 lab.sql(lab.session()+sql)
 (H/'auth/online_identity_mapping.json').write_text(json.dumps({'drivers':IDENTITIES[:2],'operators':assign,'credential_delivery':'Private owner terminal/state only; not included','cloud_accounts_created':False},indent=2))
 print('4 individual synthetic accounts; 2 explicit operator assignments; no credentials printed')
