"""Offline deterministic artifact, public allowlist and future-date planning checks."""
import sys,json,hashlib,tempfile,importlib.util,subprocess,platform
from pathlib import Path
H=Path(__file__).resolve().parents[1];R=H.parents[1];sys.path.insert(0,str(H/'frontend'));import build,plan_uat_window
rows=[]
def row(id,obs):rows.append({'id':id,'result':'PASS','observed':obs})
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
cfg=json.loads((H/'frontend/runtime.hosted.review.json').read_text())
with tempfile.TemporaryDirectory(prefix='pf-release-build-') as td:
 d=Path(td);m1=build.build(d/'a',cfg,review_only=True);m2=build.build(d/'b',cfg,review_only=True)
 files=lambda root:{str(p.relative_to(root)):sha(p) for p in root.rglob('*') if p.is_file()}
 a,b=files(d/'a'),files(d/'b');assert a==b
 assert set(a)==set(m1['source_assets'])|{'runtime-config.js','_headers','BUILD_MANIFEST.json','PUBLIC_ASSETS_SHA256.json'}
 assert not any(any(x in n.split('/') for x in ['sql','release','readiness','consolidation','.git','tests','auth','evidence']) for n in a)
 assert not any(n.endswith(('.sql','.py','.zip','.dump','.key','.env')) for n in a)
 assert 'academic-session.js' in a and 'integration-bridge.js' in a
 # Those legacy files are retained in the explicit public allowlist for the local mode;
 # native hosted guards are verified in browser tests, not removed/renamed by this builder.
 row('REL-BUILD-DETERMINISTIC',{'build_id':m1['build_id'],'identical_files':len(a),'deploy_executed':False,'review_only_placeholder_fails_closed':True})
 row('REL-BUILD-PUBLIC-ALLOWLIST',{'public_files':len(a),'unexpected_source_private_files':0,'source_asset_hashes':m1['source_assets']})
 assert "'unsafe-inline'" not in m1['CSP'].split('style-src')[0] and "'unsafe-eval'" not in m1['CSP']
 assert "connect-src 'self' https://qerrmfdpxbjwmeprwrbc.supabase.co;" in m1['CSP']
 assert (d/'a/_headers').read_text().count('Cache-Control: no-store')==2
 row('REL-BUILD-CSP-CACHE',{'script_inline':'SHA256 only','eval':False,'connect_src':'exact proposed API origin','runtime_policy_config':'no-store','real_backend_contacted':False})
 for id,delta in [('KEY',{}),('BACKEND',{'backendUrl':'https://foreign.invalid'}),('MODE',{'mode':'ACADEMIC_LOCAL'}),('SECRET',{'publishableKey':'sb_secret_forbidden'})]:
  try:build.build(d/('negative-'+id),cfg|delta)
  except ValueError:pass
  else:raise AssertionError(id)
 row('REL-BUILD-NEGATIVE',{'placeholder_without_review_flag':'rejected','foreign_backend':'rejected','academic_hosted':'rejected','secret_key':'rejected'})
 s=R/'datasets/caba_demo_60/catalog.json';before=sha(s)
 try:plan_uat_window.plan('2000-01-01')
 except ValueError:pass
 else:raise AssertionError('expired accepted')
 p=plan_uat_window.plan('2099-12-14');assert len(set(p['optional_overlay_intended_booking_ids']))==2262 and p['database_writes']==0 and sha(s)==before
 row('REL-UAT-DATE-PROPOSAL',{'expired_date':'rejected','future_date':'explicit dry run only','original_catalog_sha256':before,'unchanged':True,'overlay_rows_created':0,'optional_UUIDs':2262})
(H/'evidence/build-review.json').write_text(json.dumps(rows,indent=2))
dep={'python':platform.python_version(),'node':subprocess.check_output(['node','--version'],text=True).strip(),'chromium':subprocess.check_output(['chromium','--version'],text=True).strip(),'playwright':__import__('importlib.metadata',fromlist=['version']).version('playwright'),'openssl':subprocess.check_output(['openssl','version'],text=True).strip(),'vendored_assets':{str(p.relative_to(R)):sha(p) for p in sorted((R/'vendor').rglob('*')) if p.is_file()},'node_install_required':False,'browser_test_dependencies':'python -m pip install playwright==1.62.0; use authorized installed Chromium or set PF_CHROMIUM_PATH','image_lock':'runtime-images.json','build_uses_network':False}
(H/'manifests/dependency-lock.json').write_text(json.dumps(dep,indent=2));print('Offline deterministic/public allowlist/CSP/negative config/UAT-date checks PASS',len(rows))
