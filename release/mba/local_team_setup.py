"""Reproduce six-account setup only in the owned disposable lab; no cloud connections."""
from pathlib import Path
import json,sys,uuid
H=Path(__file__).resolve().parent;R=H.parents[1];sys.path.insert(0,str(R/'consolidation/sprint_02c2'));from auth.provision import provision;import lab
assert lab.PREFIX=='pf-s02c3-mba-auth';lab.sql(lab.session()+'SELECT pf_consolidation.assert_lab();')
a=json.loads((H/'accounts.public.json').read_text())['accounts'];i=[{'id':str(uuid.uuid5(uuid.NAMESPACE_URL,'parkfinder-mba-final:'+x['email'])),'email':x['email'],'purpose':x['username'],'role':x['role']} for x in a];provision(i,batch='release-team-six',expected_roles=('driver','operator'))
local_obelisco=lab.sql("SELECT id FROM parking_facilities WHERE slug='garage-obelisco';").stdout.strip()
for row,identity in zip(a,i):
 if row['role']=='operator':row['facility_ids']=[local_obelisco if f=='8f6c763b-66c8-46f7-83e8-184bb71c9441' else f for f in row['facility_ids']]
 if row['role']=='operator':
  lab.sql("INSERT INTO user_roles(user_id,role) VALUES('"+identity['id']+"','operator') ON CONFLICT DO NOTHING;DELETE FROM user_roles WHERE user_id='"+identity['id']+"' AND role='driver';"+''.join("INSERT INTO operator_assignments(user_id,facility_id) VALUES('"+identity['id']+"','"+f+"') ON CONFLICT DO NOTHING;" for f in row['facility_ids']))
 else:
  lab.sql("INSERT INTO vehicles(user_id,plate,make,model,vehicle_type,height_m,is_default) SELECT '"+identity['id']+"','MBA-"+row['username']+"','Synthetic','MBA demo','car',1.45,true WHERE NOT EXISTS(SELECT FROM vehicles WHERE user_id='"+identity['id']+"');")
 row['id']=identity['id']
(lab.STATE/'six-team.public.json').write_text(json.dumps(a,indent=2))
lab.sql((R/'supabase/sprint_02c/09_sprint_02c1_fa_h01_h02.sql').read_text())
print('Six genuine synthetic Auth users/3drivers/3operators/5assignments ready in owned local lab; local09 aligned; no passwords printed')
