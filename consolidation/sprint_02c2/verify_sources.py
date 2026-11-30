#!/usr/bin/env python3
"""Integrity gates. No dataset regeneration and no substitute technical plan."""
import argparse,hashlib,json,re,zipfile
from pathlib import Path
import lab
EXPECTED_DATASET='e8fa3d2807e29970fb7c993eb145602eb5f407daa764c88f07c720c72e59d831'
def digest(b):return hashlib.sha256(b).hexdigest()
def verify(path,expected=None):
 b=path.read_bytes();sha=digest(b)
 if expected and sha!=expected:raise ValueError('SOURCE_ARCHIVE_HASH_MISMATCH')
 with zipfile.ZipFile(path) as z:
  if z.testzip():raise ValueError('CRC_FAILURE')
  sums=[n for n in z.namelist() if n.endswith('SHA256SUMS.txt')]
  if not sums:raise ValueError('MANIFEST_MISSING')
  count=0
  for manifest in sums:
   prefix=manifest[:-len('SHA256SUMS.txt')]
   for line in z.read(manifest).decode('utf-8-sig').splitlines():
    if not line.strip():continue
    h,n=line.split(maxsplit=1);n=n.lstrip('*').removeprefix('./')
    if '..' in Path(n).parts or n.startswith('/'):raise ValueError('UNSAFE_PATH')
    name=prefix+n if prefix+n in z.namelist() else n
    if digest(z.read(name))!=h:raise ValueError('MEMBER_HASH_MISMATCH '+name)
    count+=1
  return {'name':path.name,'sha256':sha,'manifest_entries_verified':count,'crc':'PASS'}
def technical(path):
 result=verify(path)
 with zipfile.ZipFile(path) as z:
  names={Path(n).name:n for n in z.namelist() if not n.endswith('/')}
  required=['README.md','01_preflight_read_only.sql','01b_collision_read_only.sql','02_catalog_rehearsal_local.sql','QA_matrix.csv','SHA256SUMS.txt']
  if any(n not in names for n in required):raise ValueError('TECHNICAL_PACKAGE_INCOMPLETE')
  import csv,io
  rows=list(csv.DictReader(io.StringIO(z.read(names['QA_matrix.csv']).decode('utf-8-sig'))))
  ids=set(re.findall(r'\bC(?:0[1-9]|1[0-9]|2[0-3])\b',str(rows)))
  if len(ids)!=23:raise ValueError('MANDATORY_MATRIX_IDS_MISSING')
  p=lab.HERE/'inputs/technical-plan';p.mkdir(parents=True,exist_ok=True)
  for n in required:(p/n).write_bytes(z.read(names[n]))
 (lab.HERE/'evidence/technical-source-verified.json').write_text(json.dumps(result,indent=2))
 return result
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('kind',choices=['dataset','technical','acceptance']);p.add_argument('archive',type=Path);a=p.parse_args()
 r=technical(a.archive) if a.kind=='technical' else verify(a.archive,EXPECTED_DATASET if a.kind=='dataset' else '5ad3d89ade4f9c26aa0e186019d2a7737bb536d9f8afd432999175e98d8c945a')
 (lab.HERE/'evidence'/('source-'+a.kind+'.json')).write_text(json.dumps(r,indent=2));print(json.dumps(r))
