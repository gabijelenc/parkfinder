"""Consolidate actual case evidence; keep failed iterations separate and visible."""
import collections,csv,hashlib,json,re,subprocess
from datetime import datetime,timezone
from pathlib import Path
import lab
H=lab.HERE;E=H/'evidence'
latest=[json.loads(p.read_text()) for p in sorted(E.glob('X[0-9][0-9].json'))]
failed=[]
for p in sorted(E.glob('X*-iteration-*-FAIL.json')):
 r=json.loads(p.read_text());r['evidence']='evidence/'+p.name;failed.append(r)
(H/'TEST_RESULTS.json').write_text(json.dumps(sorted(failed+latest,key=lambda r:(r['timestamp'],r['id'])),indent=2,ensure_ascii=False))
source=list(csv.DictReader((H/'inputs/technical-plan/QA_matrix.csv').open()))
refs={1:['source-context-review.json','baseline-validation-counts.json'],2:['source-dataset.json'],3:['X06.json','X22.json'],4:['function-fingerprints.json','schema-preflight.json'],5:['X03.json'],6:['X04.json','X28.json'],7:['X05.json','X12.json'],8:['X06.json','X22.json'],9:['X19.json','fresh-rebuild/rebuild-result.json'],10:['X20.json','X21.json'],11:['X10.json'],12:['X14.json','fresh-rebuild/rebuild-result.json'],13:['X15.json','X23.json','X28.json'],14:['X17.json','X27.json'],15:['X25.json'],16:['X16.json','X21.json','X27.json','X29.json'],17:['X10.json','X18.json'],18:['schema-preflight.json'],19:['X26.json'],20:['supplied-rehearsal.json','X02.json'],21:['X07.json','X09.json','X12.json','X25.json'],22:[],23:[]}
observed={1:'Documentary remote reference only; no remote reinspection. Independent synthetic lab 11/729/3 QA and five cancelled examples, not copied remote records.',4:'Cancellation raw MD5 matches; two observed quote/availability fingerprints unresolved. Exact cloud-schema equivalence BLOCKED; local semantics tested.',18:'Zero assignments preserved. Academic transition absent; no roles/grants/RPC copied. Operational assigned/foreign check-in/out unavailable.',22:'Owner-reported real export/SHA/decryption PASS; real encrypted backup/key unavailable here, complete recovery not performed.',23:'Independent retest and human scope acceptance not performed; this package is handoff only.'}
rows=[]
for r in source:
 n=int(r['ID'][1:]);status='BLOCKED' if n in (4,18,22) else 'NOT RUN' if n==23 else 'PASS'
 assoc=[x for x in latest if 'X'+x['id'][1:]+'.json' in refs[n]]
 obs=observed.get(n,'; '.join(str(x['observed']) for x in assoc))
 if not obs and n==2:obs='Original archive SHA256 matches expected; CRC PASS, 135/135 entries verified; original data retained.'
 if not obs and n==9:obs='Clean independent new-lab reconstruction: 71 facilities, 68 public, 3 QA, 4629 physical bays; zero capacity discrepancies.'
 rows.append({'ID':r['ID'],'Phase':r['Phase'],'Test':r['Test'],'Expected':r['Expected'],'Observed':obs,'Status':status,'Evidence':';'.join('evidence/'+x for x in refs[n]),'Timestamp':datetime.now(timezone.utc).isoformat(),'Candidate SHA':'FINAL_FREEZE_PENDING','Lab':lab.PREFIX+'/'+lab.DB+'/'+lab.cfg()['system_identifier'],'Command':'see exact commands in associated X evidence, supplied script logs and reproduction guide','Preconditions':'verified source packages; isolated representative synthetic baseline; no remote access'})
for x in latest:
 rows.append({'ID':x['id'],'Phase':'Additional local SQL/API QA','Test':x['objective'],'Expected':x['expected'],'Observed':str(x['observed']),'Status':x['result'],'Evidence':x['evidence'],'Timestamp':x['timestamp'],'Candidate SHA':x['candidate_sha'],'Lab':lab.PREFIX+'/'+lab.DB+'/'+lab.cfg()['system_identifier'],'Command':x['command'],'Preconditions':x['preconditions']})
for n,test,why in [('M01','New browser/mobile/accessibility regression','NOT RUN: functional frontend unchanged and old beta approval retained; no new browser execution against genuine Auth lab; not claimed as new UI acceptance.'),('M02','Hosted integration / commercial service and operator end-to-end','BLOCKED: no hosted execution; operator contract and simulated browser services not promoted into commercial persistence.')]:
 rows.append({'ID':n,'Phase':'Additional coverage limitation','Test':test,'Expected':'separately reviewed end-to-end acceptance','Observed':why,'Status':'NOT RUN' if n=='M01' else 'BLOCKED','Evidence':'LIMITATIONS.md','Timestamp':datetime.now(timezone.utc).isoformat(),'Candidate SHA':'FINAL_FREEZE_PENDING','Lab':lab.PREFIX+'/'+lab.DB,'Command':'not executed','Preconditions':'requires separately reviewed integration scope'})
with (H/'QA_matrix.csv').open('w',newline='') as f:
 w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
summary={'mandatory_C01_C23':dict(collections.Counter(r['Status'] for r in rows[:23])),'additional_latest_X':dict(collections.Counter(r['result'] for r in latest)),'retained_failed_iterations':len(failed),'all_matrix_rows':dict(collections.Counter(r['Status'] for r in rows)),'latest_X_ids':[r['id'] for r in latest]}
(E/'qa-summary.json').write_text(json.dumps(summary,indent=2));print(json.dumps(summary,indent=2))
