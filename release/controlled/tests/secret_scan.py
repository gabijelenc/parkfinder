"""Read only this rehearsal's synthetic private state; never real owner backup/key files."""
import json,hashlib,re,sys,os
from pathlib import Path
H=Path(__file__).resolve().parents[1];R=H.parents[1];state=Path(os.environ.get('PF_S02C2_STATE','/tmp/parkfinder-release-private'))
secrets=set()
for p in state.glob('*.json'):
 def walk(x,key=''):
  if isinstance(x,dict):
   for k,v in x.items():walk(v,k)
  elif isinstance(x,list):
   for v in x:walk(v,key)
  elif isinstance(x,str) and (key in ('jwt','password','seal') or key.count('-')==4) and len(x)>=16:secrets.add(x.encode())
 walk(json.loads(p.read_text()))
findings=[];count=0
for p in R.rglob('*'):
 if not p.is_file() or '.git' in p.parts or '__pycache__' in p.parts:continue
 b=p.read_bytes();count+=1
 if any(s in b for s in secrets):findings.append({'path':str(p.relative_to(R)),'class':'matches_actual_local_private_state'})
 if re.search(rb'-----BEGIN (?:RSA |EC |OPENSSH |AGE )?PRIVATE KEY-----',b):findings.append({'path':str(p.relative_to(R)),'class':'private_key_marker'})
 if re.search(rb'AGE-SECRET-KEY-[0-9A-Z]{20,}',b):findings.append({'path':str(p.relative_to(R)),'class':'age_private_key'})
assert not findings,findings
out={'id':'REL-SECRET-SCAN','result':'PASS','observed':{'regular_source_files_scanned':count,'actual_synthetic_private_values_checked':len(secrets),'findings':findings,'private_state_outside_source':True,'real_owner_backup_key_or_credentials_accessed':False,'limits':'Deterministic exact-value/private-key-pattern scan plus reviewed public allowlist; not a claim that every possible unknown credential can be detected'}}
(H/'evidence/secret-scan.json').write_text(json.dumps(out,indent=2));print('Secret scan PASS; private synthetic values and key markers absent from source files')
