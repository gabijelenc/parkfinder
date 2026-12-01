"""Fresh local synthetic stack only. No connection URL, cloud or migration09 option."""
import sys,json,argparse,subprocess,os
from pathlib import Path
H=Path(__file__).resolve().parents[1];ROOT=H.parents[1];L=ROOT/'consolidation/sprint_02c2';sys.path.insert(0,str(L));sys.path.insert(0,str(L/'tests'));import lab
from auth.provision import provision
from api_helpers import base_history
p=argparse.ArgumentParser();p.add_argument('--regression',action='store_true');a=p.parse_args()
lab.start();provision();base_history()
def py(p):subprocess.run([sys.executable,str(p)],cwd=ROOT,check=True)
if a.regression:
 py(L/'rehearsal.py');py(L/'run_validation.py');py(L/'tests/extended_validation.py');py(L/'tests/final_guard_validation.py');py(L/'tests/financial_postflight.py')
else:
 lab.script('catalog_seed_local.sql');lab.script('occupancy_seed_local.sql')
 b=json.loads(lab.sql("SELECT jsonb_build_object('facilities',(SELECT count(*) FROM parking_facilities),'spaces',(SELECT count(*) FROM parking_spaces),'bookings',(SELECT count(*) FROM bookings),'payments',(SELECT count(*) FROM payments));").stdout)
 assert b=={'facilities':71,'spaces':4629,'bookings':2267,'payments':2267};print('CLEAN_INITIAL_COUNTS',json.dumps(b))
py(H/'tests/c04_and_readiness.py')
for name in ['operator_contract_local.sql','qa_quote_hold_access_local.sql','native_session_hook_local.sql']:lab.sql(lab.session()+(H/'sql'/name).read_text())
py(H/'auth/online_accounts.py')
print('LOCAL_BOOTSTRAP_COMPLETE. To provision driver vehicles and execute actual QR/auth tests, run tests/operator_api_cases.py, then frontend/gateway.py. Credentials stay in private local STATE, never in evidence.')
