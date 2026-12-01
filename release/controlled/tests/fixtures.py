"""Individual native GoTrue accounts from the fresh, explicitly synthetic bootstrap."""
import sys,json,uuid
from pathlib import Path
H=Path(__file__).resolve().parents[1];ROOT=H.parents[1];sys.path.insert(0,str(ROOT/'consolidation/sprint_02c2'));sys.path.insert(0,str(ROOT/'readiness/sprint_02c3/auth'));import lab
from online_accounts import IDENTITIES
PW=json.loads((lab.STATE/(lab.PREFIX+'-identities.json')).read_text())
def login(index):
 i=IDENTITIES[index];c,b=lab.api('auth','/token?grant_type=password',{'email':i['email'],'password':PW[i['id']]});assert c==200;return b['access_token']
if __name__=='__main__':
 for n in [0,1]:
  u=IDENTITIES[n];token=login(n);vid=str(uuid.uuid5(uuid.UUID(u['id']),'native-vehicle'));c,b=lab.api('rest','/vehicles?id=eq.'+vid+'&select=id',bearer=token);assert c==200
  if not b:
   c,b=lab.api('rest','/vehicles',{'id':vid,'user_id':u['id'],'plate':'REL-'+str(n+1),'make':'Synthetic','model':'Academic release QA','vehicle_type':'car','height_m':1.45,'is_default':True},token);assert c in (200,201)
 print('Two genuine driver-owned synthetic vehicles ready; no credentials printed')
