"""Deterministic public-only build. No deployment; backend policy remains LOCAL_ONLY."""
import argparse,hashlib,json,shutil
from pathlib import Path
H=Path(__file__).resolve().parents[1];ROOT=H.parents[1]
ROOT_ASSETS='index.html styles.css integration.css urban-minimal.css urban-minimal.js core-booking.js sprint2c-app.js supabase-client.js integration-preferences.js integration-bridge.js academic-session.js runtime-policy.js runtime-mode.js online-module.js online-module.css integrated-services.js'.split()
def assets():
 paths=[ROOT/x for x in ROOT_ASSETS]
 for folder in ('addons-module','operator-panel','assets','vendor'):
  paths.extend(p for p in (ROOT/folder).rglob('*') if p.is_file() and p.suffix in ('.js','.css','.html','.svg','.png','.ico','.woff2','.txt'))
 # Only these two reviewed data-only catalogs are needed by the academic demo.
 paths.extend(ROOT/'datasets/caba_demo_60'/x for x in ('operator-bootstrap.js','services-bootstrap.js'))
 return sorted(paths)
def build(out,config):
 if out.exists():raise SystemExit('EXISTING_OUTPUT_REFUSED')
 if config.get('version')!=1 or config.get('mode') not in ('ONLINE_BETA','ACADEMIC_LOCAL'):raise SystemExit('EXPLICIT_MODE_REQUIRED')
 if set(config)-{'version','mode','backendUrl','publishableKey'}:raise SystemExit('UNKNOWN_CONFIG_KEYS')
 if config['mode']=='ONLINE_BETA':
  from urllib.parse import urlsplit
  u=urlsplit(config.get('backendUrl',''))
  if u.hostname not in ('127.0.0.1','localhost','::1') or u.path!='/api':raise SystemExit('LOCAL_ONLY_BUILD_POLICY; future hosted adaptation requires review')
  k=config.get('publishableKey','')
  if not k.startswith(('sb_publishable_','<OWNER_SUPPLIED_PUBLIC_ANON_KEY>')):raise SystemExit('USE_PUBLIC_PUBLISHABLE_KEY_OR_PLACEHOLDER; no private JWTs in artifacts')
 out.mkdir(parents=True)
 for p in assets():
  dst=out/p.relative_to(ROOT);dst.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(p,dst)
 (out/'runtime-config.js').write_text("Object.defineProperty(window,'ParkFinderRuntimeConfig',{value:Object.freeze("+json.dumps(config,sort_keys=True,separators=(',',':'))+"),writable:false,configurable:false});\n")
 (out/'_headers').write_text("/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'\n/runtime-config.js\n  Cache-Control: no-store\n/*.html\n  Cache-Control: no-cache\n")
 manifest={str(p.relative_to(out)):hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(out.rglob('*')) if p.is_file()}
 (out/'PUBLIC_ASSETS_SHA256.json').write_text(json.dumps(manifest,sort_keys=True,indent=2)+'\n');return manifest
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--out',required=True,type=Path);p.add_argument('--config',required=True,type=Path);a=p.parse_args();m=build(a.out,json.loads(a.config.read_text()));print('PUBLIC_BUILD',len(m),'files; LOCAL_ONLY; no deployment')
