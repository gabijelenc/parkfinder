"""Offline public package SHA/CRC/source verification; optional local Git reconstruction."""
from pathlib import Path
import argparse,hashlib,json,zipfile,lzma,subprocess,tempfile
p=argparse.ArgumentParser();p.add_argument('--package',type=Path,required=True);p.add_argument('--base-repository',type=Path);a=p.parse_args();D=a.package.resolve()
for line in (D/'SHA256SUMS.txt').read_text().splitlines():
 h,n=line.split('  ',1);f=(D/n).resolve();assert D in f.parents and hashlib.sha256(f.read_bytes()).hexdigest()==h,n
with zipfile.ZipFile(D/'Source.zip') as z:
 assert z.testzip() is None;observed={i.filename:hashlib.sha256(z.read(i)).hexdigest() for i in z.infolist() if not i.is_dir()}
expected=json.loads((D/'manifests/source-files.json').read_text());assert observed==expected
result={'package_manifest':'PASS','Source_CRC_SHA_all_files':'PASS','source_files':len(observed),'local_git_reconstruction':'NOT REQUESTED','remote_requests':0}
if a.base_repository:
 src=a.base_repository.resolve();assert src.is_dir(),'Existing owner-controlled local Git repository required; no remote URL accepted'
 m=json.loads((D/'manifests/CANDIDATE.json').read_text());base=m['base_sha'];sha=m['candidate_sha']
 with tempfile.TemporaryDirectory(prefix='pf-release-verify-') as td:
  T=Path(td);repo=T/'repo';repo.mkdir()
  def run(*args):return subprocess.run(args,cwd=repo,capture_output=True,check=True).stdout
  run('git','init','-q');run('git','fetch','-q','--depth=1',str(src),base);run('git','checkout','-q','--detach',base)
  patch=T/'candidate.patch';patch.write_bytes(lzma.decompress((D/'from-29c58b4.patch.xz').read_bytes()))
  run('git','apply','--check',str(patch));run('git','apply',str(patch))
  actual={str(f.relative_to(repo)):hashlib.sha256(f.read_bytes()).hexdigest() for f in repo.rglob('*') if f.is_file() and '.git' not in f.parts};assert actual==expected
  run('git','bundle','verify',str(D/'candidate.incremental.bundle'));run('git','bundle','unbundle',str(D/'candidate.incremental.bundle'))
  run('git','cat-file','-e',sha+'^{commit}');archive=T/'bundle-source.zip';run('git','archive','--format=zip','-o',str(archive),sha)
  with zipfile.ZipFile(archive) as z:assert {i.filename:hashlib.sha256(z.read(i)).hexdigest() for i in z.infolist() if not i.is_dir()}==expected
  result['local_git_reconstruction']='PASS: patch check/apply and incremental bundle restore match every Source.zip file'
print(json.dumps(result,indent=2))
