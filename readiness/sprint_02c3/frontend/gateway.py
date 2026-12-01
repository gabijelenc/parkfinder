"""Conventional loopback static/Auth/REST gateway. Forwards real JWTs and native bytes."""
import sys,os,json,subprocess,time,http.server,socketserver
from pathlib import Path
from urllib.parse import urlsplit,unquote
H=Path(__file__).resolve().parents[1];ROOT=H.parents[1]
sys.path.insert(0,str(ROOT/'consolidation/sprint_02c2'));import lab
PORT=int(os.environ.get('PF_ONLINE_PORT','3313'))
if PORT<1024 or PORT in (8000,8001,8080,8081,8082,8083,8085,9222,31460,50002):raise SystemExit('UNSAFE_TEST_PORT')
MODE=os.environ.get('PF_FRONTEND_MODE','ONLINE_BETA')
if MODE not in ('ONLINE_BETA','ACADEMIC_LOCAL'):raise SystemExit('INVALID_MODE')
ALLOWED_AUTH=('/token','/user','/logout','/health','/recover','/signup','/settings','/verify')
LOG=H/'evidence/gateway-requests.jsonl'
class Handler(http.server.SimpleHTTPRequestHandler):
 def __init__(self,*a,**kw):super().__init__(*a,directory=str(ROOT),**kw)
 def log_message(self,*args):pass
 def end_headers(self):
  self.send_header('X-Content-Type-Options','nosniff');self.send_header('Referrer-Policy','no-referrer');self.send_header('Cache-Control','no-store')
  self.send_header('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'")
  self.send_header('Permissions-Policy','camera=(), microphone=(), geolocation=()')
  super().end_headers()
 def do_GET(self):
  if self.path.startswith('/api/'):return self.proxy()
  if self.path.split('?')[0]=='/runtime-config.js':
   c={'version':1,'mode':MODE}
   if MODE=='ONLINE_BETA':c.update(backendUrl=f'http://127.0.0.1:{PORT}/api',publishableKey=lab.token('anon',expires=86400))
   b=("Object.defineProperty(window,'ParkFinderRuntimeConfig',{value:Object.freeze("+json.dumps(c)+"),writable:false,configurable:false});").encode()
   self.send_response(200);self.send_header('Content-Type','text/javascript; charset=utf-8');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b);return
  path=unquote(urlsplit(self.path).path)
  # Public asset allowlist: never serve SQL, private journals, tests or evidence.
  p=(ROOT/path.lstrip('/')).resolve()
  if ROOT not in p.parents and p!=ROOT:return self.send_error(404)
  if any(x in p.relative_to(ROOT).parts for x in ('readiness','consolidation','supabase','tests','tools','.git','01_fuentes','02_trabajo','04_revision')) or p.suffix not in ('','.html','.js','.css','.svg','.png','.ico','.woff2','.map'):return self.send_error(404)
  if path.startswith(('/demo/','/__mock_sb__/')):return self.send_error(404)
  return super().do_GET()
 def do_POST(self):self.proxy()
 def do_PATCH(self):self.proxy()
 def do_DELETE(self):self.proxy()
 def do_PUT(self):self.proxy()
 def proxy(self):
  started=time.monotonic();path=self.path;service=None
  if path.startswith('/api/auth/v1/'):
   service='auth';target=path[len('/api/auth/v1'):];port=9999
   if not any(target.split('?')[0]==p or target.split('?')[0].startswith(p+'/') for p in ALLOWED_AUTH):return self.send_error(403)
  elif path.startswith('/api/rest/v1/'):
   service='rest';target=path[len('/api/rest/v1'):];port=3000
  else:return self.send_error(404)
  if len(target)>4096 or '\r' in target or '\n' in target:return self.send_error(400)
  length=int(self.headers.get('Content-Length','0'))
  if length>1024*1024:return self.send_error(413)
  body=self.rfile.read(length)
  hostname=lab.PREFIX+'-'+service
  try:
   ip=lab.service_ip(service)
   config='url = '+json.dumps(f'http://{hostname}:{port}'+target)+'\nrequest = '+json.dumps(self.command)+'\n'
   for k in ('Authorization','apikey','Content-Type','Accept','Prefer','Range','Range-Unit','X-Client-Info'):
    if self.headers.get(k):config+='header = '+json.dumps(k+': '+self.headers[k])+'\n'
   if body:config+='data = '+json.dumps(body.decode('utf-8'))+'\n'
   cmd=['docker','--host=unix:///var/run/docker.sock','exec','-i',lab.PREFIX+'-curl','curl','-4','--noproxy','*','--resolve',f'{hostname}:{port}:{ip}','-sS','--max-time','30','-D','-','--config','-']
   r=subprocess.run(cmd,input=config.encode(),capture_output=True)
   if r.returncode:raise RuntimeError('UPSTREAM_TRANSPORT_ERROR')
   head,payload=r.stdout.split(b'\r\n\r\n',1);lines=head.decode().split('\r\n');code=int(lines[0].split()[1])
   self.send_response(code)
   for line in lines[1:]:
    k,_,v=line.partition(':')
    if k.lower() not in ('content-length','transfer-encoding','connection','server','date','access-control-allow-origin','content-security-policy'):self.send_header(k,v.strip())
   self.send_header('Content-Length',str(len(payload)));self.end_headers();self.wfile.write(payload)
   with LOG.open('a') as f:f.write(json.dumps({'timestamp':time.time(),'method':self.command,'path':path,'status':code,'ms':round((time.monotonic()-started)*1000,2),'retries':0,'native_passthrough':True})+'\n')
  except (BrokenPipeError,ConnectionResetError):
   with LOG.open('a') as f:f.write(json.dumps({'timestamp':time.time(),'method':self.command,'path':path,'client_aborted':True,'write_not_retried':True})+'\n')
  except Exception:
   self.send_error(502,'Native backend unavailable; no write retry')
class Server(socketserver.ThreadingMixIn,http.server.HTTPServer):daemon_threads=True
if __name__=='__main__':
 print(f'Loopback native gateway http://127.0.0.1:{PORT}; mode={MODE}; no public URL',flush=True)
 Server(('127.0.0.1',PORT),Handler).serve_forever()
