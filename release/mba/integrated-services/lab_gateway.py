from pathlib import Path
import sys,json,http.server,urllib.parse,os,importlib.util
R=Path(__file__).resolve().parents[3];sys.path.insert(0,str(R/'consolidation/sprint_02c2'));import lab
assert lab.PREFIX=='pf-s02c3-services';lab.sql(lab.session()+'SELECT pf_consolidation.assert_lab();')
PUBLIC=lab.STATE/'browser-public';PUBLIC.mkdir(exist_ok=False)
spec=importlib.util.spec_from_file_location('assets',R/'readiness/sprint_02c3/frontend/build.py');b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)
import shutil
for p in b.assets():
 q=PUBLIC/p.relative_to(R);q.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(p,q)
config={'version':1,'mode':'ONLINE_BETA','deployment':'LOCAL','backendUrl':'http://127.0.0.1:3328/api','publishableKey':lab.token('anon',expires=7200)}
(PUBLIC/'runtime-config.js').write_text('window.ParkFinderRuntimeConfig='+json.dumps(config)+';')
class H(http.server.SimpleHTTPRequestHandler):
 def __init__(self,*a,**kw):super().__init__(*a,directory=str(PUBLIC),**kw)
 def log_message(self,*a):pass
 def end_headers(self):self.send_header('Cache-Control','no-store');super().end_headers()
 def do_GET(self):
  if self.path.startswith('/api/'):return self.proxy()
  p=(PUBLIC/urllib.parse.urlsplit(self.path).path.lstrip('/')).resolve()
  if p!=PUBLIC and PUBLIC not in p.parents:return self.send_error(403)
  return super().do_GET()
 def do_POST(self):self.proxy()
 def do_PATCH(self):self.proxy()
 def do_PUT(self):self.proxy()
 def do_DELETE(self):self.proxy()
 def proxy(self):
  if self.path.startswith('/api/auth/v1'):service='auth';path=self.path[len('/api/auth/v1'):]
  elif self.path.startswith('/api/rest/v1'):service='rest';path=self.path[len('/api/rest/v1'):]
  else:return self.send_error(404)
  raw=self.rfile.read(int(self.headers.get('Content-Length',0)));body=json.loads(raw) if raw else None;bearer=self.headers.get('Authorization','').removeprefix('Bearer ')
  code,data=lab.api(service,path,body,bearer or None,method=self.command);payload=json.dumps(data).encode();self.send_response(code);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(payload)));self.end_headers();self.wfile.write(payload)
print('REAL_NATIVE_LOCAL_GATEWAY http://127.0.0.1:3328 no response mocks',flush=True)
http.server.ThreadingHTTPServer(('127.0.0.1',3328),H).serve_forever()
