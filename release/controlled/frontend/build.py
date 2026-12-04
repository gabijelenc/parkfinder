"""Deterministic public-only release preparation. No deploy or remote connection."""
import json,hashlib,argparse,base64,re,shutil,importlib.util
from pathlib import Path
from urllib.parse import urlsplit
H=Path(__file__).resolve().parents[1];ROOT=H.parents[1]
spec=importlib.util.spec_from_file_location('s03_public_builder',ROOT/'readiness/sprint_02c3/frontend/build.py');legacy=importlib.util.module_from_spec(spec);spec.loader.exec_module(legacy)
PROPOSED_ORIGIN='https://parkfinder-mba.pages.dev'
APPROVED_ORIGINS=frozenset((PROPOSED_ORIGIN,'https://icy-truth-4a11.gjelenc.workers.dev','https://demo.parkfinder.workers.dev'))
PROPOSED_BACKEND='https://qerrmfdpxbjwmeprwrbc.supabase.co'
def checked_url(value,origin=False,local=False):
 u=urlsplit(value)
 if u.scheme!='https' or not u.hostname or u.username or u.password or u.query or u.fragment:raise ValueError('HTTPS_CANONICAL_URL_REQUIRED')
 if origin and u.path not in ('','/'):raise ValueError('FRONTEND_ORIGIN_PATH_FORBIDDEN')
 if local and u.hostname not in ('localhost','127.0.0.1','::1'):raise ValueError('LOCAL_TEST_TARGET_REQUIRED')
 return value.rstrip('/')
def build(out,config,frontend_origin=PROPOSED_ORIGIN,lab_simulation=False,review_only=False):
 if out.exists():raise ValueError('EXISTING_OUTPUT_REFUSED')
 if set(config)!={'version','mode','deployment','backendUrl','publishableKey'} or config['version']!=1 or config['mode']!='ONLINE_BETA' or config['deployment']!='HOSTED':raise ValueError('EXPLICIT_HOSTED_PROFILE_REQUIRED')
 origin=checked_url(frontend_origin,origin=True,local=lab_simulation);backend=checked_url(config['backendUrl'],local=lab_simulation)
 if not lab_simulation and (origin not in APPROVED_ORIGINS or backend!=PROPOSED_BACKEND):raise ValueError('UNAPPROVED_HOSTED_TARGET')
 key=config['publishableKey'];placeholder=key=='sb_publishable_REPLACE_BEFORE_RELEASE'
 if placeholder and not review_only:raise ValueError('PUBLIC_KEY_REQUIRED')
 if not isinstance(key,str) or not key.startswith('sb_publishable_'):
  if not lab_simulation:raise ValueError('PUBLIC_PUBLISHABLE_KEY_REQUIRED')
  try:p=json.loads(base64.urlsafe_b64decode(key.split('.')[1]+'=='))
  except Exception:raise ValueError('PUBLIC_ANON_TEST_KEY_REQUIRED')
  if p.get('role')!='anon' or p.get('sub'):raise ValueError('PUBLIC_ANON_TEST_KEY_REQUIRED')
 assets=legacy.assets();hashes={str(p.relative_to(ROOT)):hashlib.sha256(p.read_bytes()).hexdigest() for p in assets}
 build_id=hashlib.sha256(json.dumps({'source':hashes,'config':config,'origin':origin},sort_keys=True,separators=(',',':')).encode()).hexdigest()[:16]
 policy={'version':1,'profile':'HOSTED','allowedOrigins':[origin],'backendUrl':backend,'buildId':build_id}
 out.mkdir(parents=True)
 for p in assets:
  q=out/p.relative_to(ROOT);q.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(p,q)
 for filename,name,data in [('runtime-policy.js','ParkFinderBuildPolicy',policy),('runtime-config.js','ParkFinderRuntimeConfig',config)]:
  (out/filename).write_text("Object.defineProperty(window,'"+name+"',{value:Object.freeze("+json.dumps(data,sort_keys=True,separators=(',',':'))+"),writable:false,configurable:false});\n")
 inline=set()
 for p in out.rglob('*.html'):
  for attrs,body in re.findall(r'<script\b([^>]*)>([\s\S]*?)</script\s*>',p.read_text(),re.I):
   if 'src=' not in attrs and body.strip():inline.add("'sha256-"+base64.b64encode(hashlib.sha256(body.encode()).digest()).decode()+"'")
 csp="default-src 'self'; script-src 'self' "+' '.join(sorted(inline))+"; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://tile.openstreetmap.org; font-src 'self' data:; connect-src 'self' "+(urlsplit(backend).scheme+'://'+urlsplit(backend).netloc)+" https://servicios.usig.buenosaires.gob.ar https://photon.komoot.io; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'; upgrade-insecure-requests"
 headers="/*\n  Cache-Control: no-cache\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n  Content-Security-Policy: "+csp+"\n/runtime-config.js\n  Cache-Control: no-store\n/runtime-policy.js\n  Cache-Control: no-store\n"
 (out/'_headers').write_text(headers)
 meta={'build_id':build_id,'profile':'HOSTED','source_assets':hashes,'inline_script_hashes':sorted(inline),'backend':backend,'frontend_origin':origin,'review_only':review_only,'deploy_executed':False,'placeholder_public_key':placeholder,'lab_simulation':lab_simulation,'dependencies':'supabase-js2.120.0 vendored, Leaflet vendored; no install/network during build','CSP':csp}
 (out/'BUILD_MANIFEST.json').write_text(json.dumps(meta,sort_keys=True,indent=2)+'\n')
 manifest={str(p.relative_to(out)):hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(out.rglob('*')) if p.is_file()};(out/'PUBLIC_ASSETS_SHA256.json').write_text(json.dumps(manifest,sort_keys=True,indent=2)+'\n');return meta
if __name__=='__main__':
 a=argparse.ArgumentParser();a.add_argument('--config',type=Path,required=True);a.add_argument('--out',type=Path,required=True);a.add_argument('--frontend-origin',default=PROPOSED_ORIGIN);a.add_argument('--review-only',action='store_true');a.add_argument('--lab-simulation',action='store_true');x=a.parse_args();m=build(x.out,json.loads(x.config.read_text()),x.frontend_origin,x.lab_simulation,x.review_only);print('HOSTED_BUILD_PREPARED',m['build_id'],'review_only='+str(m['review_only'])+'; no remote connection or deploy')
