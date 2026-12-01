"""Static negative configuration tests, no route handlers/business substitutes."""
import sys,json,tempfile,threading,http.server,shutil,hashlib
from pathlib import Path
from playwright.sync_api import sync_playwright
H=Path(__file__).resolve().parents[1];ROOT=H.parents[1];sys.path.insert(0,str(H/'frontend'));from build import build
rows=[]
with tempfile.TemporaryDirectory(prefix='pf-s03-public-',dir='/tmp') as d:
 out=Path(d)/'public';m=build(out,{'version':1,'mode':'ACADEMIC_LOCAL'})
 class Handler(http.server.SimpleHTTPRequestHandler):
  def __init__(self,*a,**kw):super().__init__(*a,directory=str(out),**kw)
  def log_message(self,*a):pass
 server=http.server.ThreadingHTTPServer(('127.0.0.1',3343),Handler);threading.Thread(target=server.serve_forever,daemon=True).start()
 with sync_playwright() as w:
  b=w.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
  for id,cfg,expected in [('MISSING',None,'RUNTIME_CONFIGURATION_REQUIRED'),('INVALID',{'version':1,'mode':'INVALID'},'RUNTIME_CONFIGURATION_REQUIRED'),('CLOUD',{'version':1,'mode':'ONLINE_BETA','backendUrl':'https://documentary-project.invalid/api','publishableKey':'sb_publishable_not_a_secret'},'LOCAL_BACKEND_REQUIRED'),('SECRET-ROLE',{'version':1,'mode':'ONLINE_BETA','backendUrl':'http://127.0.0.1:3313/api','publishableKey':'e30.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.fake'},'PUBLIC_ANON_KEY_REQUIRED')]:
   (out/'runtime-config.js').write_text('/* intentionally missing */' if cfg is None else 'window.ParkFinderRuntimeConfig='+json.dumps(cfg)+';')
   p=b.new_page();req=[];p.on('request',lambda r:req.append(r.url));p.goto('http://127.0.0.1:3343/?mode=ACADEMIC_LOCAL&offline=1');p.wait_for_selector('#online-runtime-error');assert expected in p.locator('#online-runtime-error').inner_text(), (id,p.locator('#online-runtime-error').inner_text());assert p.evaluate('ParkFinderRuntime.valid')==False;assert not any('/api/' in u or 'documentary-project.invalid' in u for u in req);rows.append({'id':'S3-CONFIG-'+id,'result':'PASS','observed':{'explicit_error':expected,'backend_requests':0,'silent_fallback':False}});p.close()
  b.close()
 server.shutdown()
 (H/'evidence/runtime-config.json').write_text(json.dumps(rows,indent=2));print('Configuration negative cases PASS',len(rows))
