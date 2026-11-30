import sys,json
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import lab,run_validation as v
from snapshot import snapshot
v.RESULTS=json.loads((lab.HERE/'TEST_RESULTS.json').read_text())
def guards():
 pid=lab.sql("SELECT id FROM payments WHERE booking_id IN (SELECT id FROM bookings WHERE booking_code LIKE 'CABA60-%') LIMIT 1;").stdout.strip()
 script=(lab.HERE/'sql/occupancy_seed_local.sql').read_text().replace('\\ir catalog_staging_local.sql',(lab.HERE/'sql/catalog_staging_local.sql').read_text())
 script=script.replace('SELECT pf_consolidation.assert_lab();',"SELECT pf_consolidation.assert_lab(); UPDATE payments SET amount=amount+1 WHERE id='"+pid+"';")
 before=snapshot();r=lab.sql(lab.session()+script,False);assert r.returncode and 'OCCUPANCY_FINANCIAL_MISMATCH' in r.stderr;assert snapshot()==before
 (v.E/'occupancy-amount-conflict.log').write_text(r.stdout+'\n'+r.stderr)
 out={}
 for n in ['catalog_seed_local.sql','occupancy_seed_local.sql']:
  before=snapshot();r=v.command(n,label='final-'+n);assert snapshot()==before
  rows=[json.loads(l) for l in r.stdout.splitlines() if l.startswith('{')];stats=next(r for r in rows if 'public_inserts' in r)
  assert stats==dict(public_inserts=0,public_updates=0,public_deletes=0),stats
  out[n]=stats
 return {'financial_amount_drift':'STOP; full rollback; no silent repair','final_replays':out}
v.check('X28','Final financial guard and tuple-counter proof','drift stops; catalog and occupancy INSERT/UPDATE/DELETE all zero',guards)
