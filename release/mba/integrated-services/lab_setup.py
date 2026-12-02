from pathlib import Path
import sys,os,json,uuid
R=Path(__file__).resolve().parents[3];sys.path.insert(0,str(R/'consolidation/sprint_02c2'));import lab
from auth.provision import provision
lab.sql(lab.session()+'SELECT pf_consolidation.assert_lab();')
lab.script('catalog_seed_local.sql')
lab.sql((R/'supabase/sprint_02c/09_sprint_02c1_fa_h01_h02.sql').read_text())
lab.sql((R/'release/mba/integrated-services/lab-crypto-aliases.sql').read_text())
lab.sql((R/'release/mba/integrated-services/lab-native-reference.sql').read_text())
people=[{'id':str(uuid.uuid5(uuid.NAMESPACE_URL,'pf-integrated-'+n)),'email':n+'@example.invalid','purpose':n,'role':role} for n,role in [('integrated-driver','driver'),('other-driver','driver'),('assigned-operator','operator'),('other-operator','operator')]]
provision(people,batch='integrated-services',expected_roles=('driver','operator'))
for i,p in enumerate(people):
 if p['role']=='operator':lab.sql("INSERT INTO user_roles VALUES('"+p['id']+"','operator') ON CONFLICT DO NOTHING;DELETE FROM user_roles WHERE user_id='"+p['id']+"' AND role='driver';INSERT INTO operator_assignments(user_id,facility_id) SELECT '"+p['id']+"',id FROM parking_facilities WHERE slug='"+('garage-obelisco' if i==2 else 'garage-recoleta')+"' ON CONFLICT DO NOTHING;")
 else:lab.sql("INSERT INTO vehicles(user_id,plate,make,model,vehicle_type,height_m,is_default) VALUES('"+p['id']+"','INT"+str(i)+"','Synthetic','EV test','car',1.45,true);")
(lab.STATE/'team.public.json').write_text(json.dumps(people))
lab.sql((R/'release/mba/integrated-services/schema.sql').read_text())
lab.sql((R/'release/mba/integrated-services/catalog_seed.sql').read_text())
print('Isolated lab: 71 facilities/4629 spaces, four genuine Auth accounts, effective native remote RPC definitions, additive services schema/catalog applied')
