import os,shutil,subprocess,json,hashlib
from pathlib import Path
base=Path('/workspace/parkfinder-s02c2');dest=Path('/workspace/work/s02c2/rebuild-source')
assert not dest.exists(),'Fresh source destination required'
for rel in ['supabase','datasets/caba_demo_60','consolidation/sprint_02c2']:
 shutil.copytree(base/rel,dest/rel,ignore=shutil.ignore_patterns('__pycache__','evidence','*.pyc','TEST_RESULTS.json'))
here=dest/'consolidation/sprint_02c2';(here/'evidence').mkdir()
env=dict(os.environ,PF_LOCAL_PREFIX='pf-s02c2-rebuild')
def command(name,args):
 r=subprocess.run(args,cwd=here,env=env,text=True,capture_output=True)
 (here/'evidence'/name).write_text(r.stdout+'\n'+r.stderr)
 if r.returncode:raise RuntimeError('REBUILD_FAILED '+name+' '+r.stderr[-600:])
 print(name,'PASS',flush=True)
command('start.log',['python','lab.py','start'])
command('source-dataset.log',['python','verify_sources.py','dataset','/workspace/work/caba/ParkFinder-CABA-60-b91e1d0.zip'])
command('source-technical.log',['python','verify_sources.py','technical','/workspace/attachments/b47ffa68-ac00-4552-b199-97947a8e0a45/ParkFinder_plan_consolidacion_CABA.zip'])
command('auth.log',['python','auth/provision.py'])
command('baseline.log',['python','tests/api_helpers.py'])
command('supplied-rehearsal.log',['python','rehearsal.py'])
command('generate.log',['python','build_seeds.py'])
smoke='''import json,lab
from snapshot import snapshot
from run_validation import counts
b=counts();r=lab.script('catalog_seed_local.sql');a=counts()
assert a['parking_facilities']-b['parking_facilities']==60 and a['parking_spaces']-b['parking_spaces']==3900
before=snapshot();rr=lab.script('catalog_seed_local.sql');assert before==snapshot()
ro=lab.script('occupancy_seed_local.sql');before=snapshot();rp=lab.script('occupancy_seed_local.sql');assert before==snapshot()
assert counts()['bookings']==2267 and counts()['payments']==2267
shape=lab.sql("WITH o AS (SELECT f.id,f.total_spaces,count(b.id) n FROM parking_facilities f LEFT JOIN bookings b ON b.facility_id=f.id AND b.status='confirmed' AND b.starts_at='2026-12-07 12:00-03' AND b.ends_at='2026-12-07 14:00-03' WHERE f.data_provenance='synthetic_caba_demo_60_v1' GROUP BY f.id) SELECT count(*) FILTER(WHERE n=total_spaces),count(*) FILTER(WHERE n>0 AND n<total_spaces),count(*) FILTER(WHERE n=0),sum(n) FROM o;").stdout.strip()
assert shape=='10|40|10|2262',shape
report={'prefix':lab.PREFIX,'database':lab.DB,'system_identifier':lab.cfg()['system_identifier'],'baseline':b,'catalog_counts':a,'final_counts':counts(),'reference_shape':shape,'catalog_replay_unchanged':True,'occupancy_replay_unchanged':True,'no_legacy_volumes':True,'supplied_rehearsal':'PASS','auth':'genuine local GoTrue Admin; real JWTs'}
(lab.HERE/'evidence/rebuild-result.json').write_text(json.dumps(report,indent=2))
(lab.HERE/'evidence/rebuild-seeds.log').write_text(r.stdout+rr.stdout+ro.stdout+rp.stdout)
print(json.dumps(report))
'''
command('smoke.log',['python','-c',smoke])
# Tested source inventory, excluding generated results, records exact code consumed.
inventory={}
for p in (base/'consolidation/sprint_02c2').rglob('*'):
 if p.suffix in ('.py','.sql') and 'evidence' not in p.parts and 'inputs' not in p.parts:
  q=here/p.relative_to(base/'consolidation/sprint_02c2')
  if q.is_file():assert p.read_bytes()==q.read_bytes(),str(p);inventory[str(p.relative_to(base))]=hashlib.sha256(p.read_bytes()).hexdigest()
(here/'evidence/tested-source-sha256.json').write_text(json.dumps(inventory,indent=2))
command('stop.log',['python','lab.py','stop'])
shutil.copytree(here/'evidence',base/'consolidation/sprint_02c2/evidence/fresh-rebuild')
print('FRESH_REBUILD_COMPLETE; independent new network/volume/source copy; own lab removed',flush=True)
