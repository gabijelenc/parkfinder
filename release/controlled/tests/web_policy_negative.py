"""Local HTTPS-only negative policy and public boundary checks. No cloud request."""
import sys,json,ssl,urllib.request,urllib.error,os,shutil
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
H=Path(__file__).resolve().parents[1];R=H.parents[1];sys.path.insert(0,str(R/'consolidation/sprint_02c2'));import lab
assert lab.PREFIX.startswith('pf-s02c3-release-');P=lab.STATE/'public-simulation';B='https://localhost:3443';A='https://localhost:3444';rows=[]
ctx=ssl.create_default_context(cafile=str(lab.STATE/'tls-local.crt'))
# urllib has no proxy or remote target from its inputs.
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),urllib.request.HTTPSHandler(context=ctx))
def http(path,method='GET',headers=None):
 assert path.startswith((B+'/',A+'/'))
 try:r=opener.open(urllib.request.Request(path,method=method,headers=headers or {}),timeout=20);return r.status,dict(r.headers),r.read()
 except urllib.error.HTTPError as e:return e.code,dict(e.headers),e.read()
def row(id,obs):rows.append({'id':id,'result':'PASS','observed':obs})
for f in ['/supabase/','/release/controlled/README.md','/.git/config','/consolidation/sprint_02c2/sql/catalog_seed_local.sql','/evidence/','/../private/']:
 status,_,_=http(B+f);assert status==404,(f,status)
assert http(A+'/api/auth/v1/admin/users')[0]==403
assert http(A+'/api/rest/v1/parking_facilities',method='OPTIONS',headers={'Origin':'https://foreign.invalid'})[0]==403
status,h,_=http(A+'/api/rest/v1/parking_facilities',method='OPTIONS',headers={'Origin':B,'Access-Control-Request-Headers':'authorization, content-profile'});assert status==204 and h['Access-Control-Allow-Origin']==B
row('REL-WEB-PUBLIC-CORS-BOUNDARY',{'private_paths':6,'private_paths_status':404,'local_Auth_admin':403,'foreign_preflight':403,'pinned_frontend_preflight':204,'native_forwarding':'no identity/business interceptors'})
for f in ['runtime-config.js','runtime-policy.js']:
 status,h,_=http(B+'/'+f);assert status==200 and h['Cache-Control']=='no-store' and 'script-src' in h['Content-Security-Policy']
row('REL-WEB-HEADERS',{'native_TLS_CA_verified_in_HTTP':True,'runtime_config_policy':'no-store','CSP':'served on actual local HTTPS','real_public_certificate':'NOT VERIFIED'})
original=(P/'runtime-config.js').read_bytes();meta=json.loads((P/'BUILD_MANIFEST.json').read_text());base={'version':1,'mode':'ONLINE_BETA','deployment':'HOSTED','backendUrl':A+'/api','publishableKey':lab.token('anon')}
try:
 with sync_playwright() as w:
  br=w.chromium.launch(executable_path=os.environ.get('PF_CHROMIUM_PATH') or shutil.which('chromium'),args=['--no-sandbox','--ignore-certificate-errors-spki-list='+(lab.STATE/'tls-spki.txt').read_text().strip()])
  for label,delta,error in [('BACKEND',{'backendUrl':'https://localhost:3555/api'},'BACKEND_ORIGIN_NOT_ALLOWED'),('MODE',{'mode':'ACADEMIC_LOCAL'},'ACADEMIC_MODE_NOT_ALLOWED'),('KEY',{'publishableKey':'sb_secret_forbidden'},'PUBLIC_PUBLISHABLE_KEY_REQUIRED')]:
   cfg=base|delta;(P/'runtime-config.js').write_text("Object.defineProperty(window,'ParkFinderRuntimeConfig',{value:Object.freeze("+json.dumps(cfg)+"),writable:false,configurable:false});")
   c=br.new_context();p=c.new_page();seen=[];p.on('request',lambda req:seen.append(req.url) if '/api/' in req.url else None);p.goto(B+'/?mode=ACADEMIC_LOCAL&offline=true');expect(p.locator('#online-runtime-error')).to_contain_text(error);p.wait_for_timeout(200)
   assert not seen,seen;assert p.evaluate('ParkFinderRuntime.valid')==False;assert p.evaluate('ParkFinderRuntime.isAcademic')==False
   assert not p.evaluate("Boolean(window.ParkFinderAcademicSession && ParkFinderAcademicSession.enabled)")
   row('REL-WEB-FAIL-CLOSED-'+label,{'error':error,'API_requests':0,'query_override':'rejected','academic_bridge_active':False});c.close()
  br.close()
finally:(P/'runtime-config.js').write_bytes(original)
assert (P/'runtime-config.js').read_bytes()==original
(H/'evidence/web-policy-negative.json').write_text(json.dumps(rows,indent=2));print('Native HTTPS negative configuration/CORS/CSP/public paths PASS',len(rows),'; exact config restored')
