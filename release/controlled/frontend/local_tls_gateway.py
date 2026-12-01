"""Loopback-only HTTPS/CORS simulation; native Auth/REST bytes, no user or business mocks."""
import sys,os,json,ssl,subprocess,threading,time,http.server,socketserver,urllib.parse
from pathlib import Path
H=Path(__file__).resolve().parents[1];ROOT=H.parents[1];sys.path.insert(0,str(ROOT/'consolidation/sprint_02c2'));import lab
if not lab.PREFIX.startswith('pf-s02c3-release-'):raise SystemExit('DEDICATED_RELEASE_PREFIX_REQUIRED')
FRONT=3443;BACK=3444;ORIGIN=f'https://localhost:{FRONT}'
PRIVATE=lab.STATE;PUBLIC=PRIVATE/'public-simulation';CERT=PRIVATE/'tls-local.crt';KEY=PRIVATE/'tls-local.key'
META=json.loads((PUBLIC/'BUILD_MANIFEST.json').read_text());assert META['frontend_origin']==ORIGIN and META['backend']==f'https://localhost:{BACK}/api' and META['lab_simulation']
LOG=H/'evidence/native-requests.jsonl'
class Handler(http.server.SimpleHTTPRequestHandler):
 def __init__(self,*a,**kw):super().__init__(*a,directory=str(PUBLIC),**kw)
 def log_message(self,*a):pass
 def end_headers(self):
  self.send_header('X-Content-Type-Options','nosniff');self.send_header('Referrer-Policy','no-referrer');self.send_header('Content-Security-Policy',META['CSP']);self.send_header('Permissions-Policy','camera=(), microphone=(), geolocation=()');self.send_header('Cache-Control','no-store' if self.path.split('?')[0] in ('/runtime-config.js','/runtime-policy.js') else 'no-cache')
  if self.headers.get('Origin')==ORIGIN:self.send_header('Access-Control-Allow-Origin',ORIGIN);self.send_header('Vary','Origin')
  super().end_headers()
 def do_OPTIONS(self):
  if self.headers.get('Origin')!=ORIGIN:return self.send_error(403)
  self.send_response(204);self.send_header('Access-Control-Allow-Methods','GET, POST, PATCH, PUT, DELETE, OPTIONS');self.send_header('Access-Control-Allow-Headers','authorization, apikey, content-type, prefer, range, range-unit, x-client-info, x-supabase-api-version, accept-profile, content-profile');self.send_header('Access-Control-Max-Age','0');self.end_headers()
 def do_GET(self):
  if self.path.startswith('/api/'):return self.proxy()
  path=urllib.parse.unquote(urllib.parse.urlsplit(self.path).path);p=(PUBLIC/path.lstrip('/')).resolve()
  if PUBLIC not in p.parents and p!=PUBLIC:return self.send_error(404)
  if p.is_dir() and not (p/'index.html').exists():return self.send_error(404)
  return super().do_GET()
 def do_POST(self):self.proxy()
 def do_PATCH(self):self.proxy()
 def do_PUT(self):self.proxy()
 def do_DELETE(self):self.proxy()
 def proxy(self):
  start=time.monotonic();path=self.path
  origin=self.headers.get('Origin')
  if origin and origin!=ORIGIN:return self.send_error(403)
  if path.startswith('/api/auth/v1/'):
   service='auth';port=9999;target=path[len('/api/auth/v1'):]
   if target.split('?')[0] not in ('/token','/user','/logout','/health','/settings','/recover','/signup','/verify'):return self.send_error(403)
  elif path.startswith('/api/rest/v1/'):service='rest';port=3000;target=path[len('/api/rest/v1'):]
  else:return self.send_error(404)
  if len(target)>4096 or '\r' in target or '\n' in target:return self.send_error(400)
  size=int(self.headers.get('Content-Length','0'))
  if size>1048576:return self.send_error(413)
  body=self.rfile.read(size);hostname=lab.PREFIX+'-'+service
  try:
   ip=lab.service_ip(service);config='url = '+json.dumps(f'http://{hostname}:{port}'+target)+'\nrequest = '+json.dumps(self.command)+'\n'
   for k in ('Authorization','apikey','Content-Type','Accept','Prefer','Range','Range-Unit','X-Client-Info','X-Supabase-Api-Version','Accept-Profile','Content-Profile'):
    if self.headers.get(k):config+='header = '+json.dumps(k+': '+self.headers[k])+'\n'
   if body:config+='data = '+json.dumps(body.decode())+'\n'
   r=subprocess.run(['docker','--host=unix:///var/run/docker.sock','exec','-i',lab.PREFIX+'-curl','curl','-4','--noproxy','*','--resolve',f'{hostname}:{port}:{ip}','-sS','--max-time','30','-D','-','--config','-'],input=config.encode(),capture_output=True)
   if r.returncode:raise RuntimeError('UPSTREAM_TRANSPORT_ERROR')
   header,payload=r.stdout.split(b'\r\n\r\n',1);lines=header.decode().split('\r\n');status=int(lines[0].split()[1]);self.send_response(status)
   for line in lines[1:]:
    k,_,v=line.partition(':')
    if k.lower() not in ('content-length','transfer-encoding','connection','server','date','content-security-policy','access-control-allow-origin','access-control-allow-credentials','access-control-expose-headers'):self.send_header(k,v.strip())
   self.send_header('Access-Control-Expose-Headers','Content-Range, Range-Unit');self.send_header('Content-Length',str(len(payload)));self.end_headers();self.wfile.write(payload)
   row={'timestamp':time.time(),'method':self.command,'path':path,'status':status,'ms':round((time.monotonic()-start)*1000,2),'retries':0,'native_passthrough':True}
  except (BrokenPipeError,ConnectionResetError):row={'timestamp':time.time(),'method':self.command,'path':path,'client_aborted':True,'write_not_retried':True}
  except Exception:self.send_error(502,'Native backend unavailable; no retry');row={'timestamp':time.time(),'path':path,'transport_error':True,'retries':0}
  with LOG.open('a') as f:f.write(json.dumps(row)+'\n')
class Server(socketserver.ThreadingMixIn,http.server.HTTPServer):daemon_threads=True
ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.minimum_version=ssl.TLSVersion.TLSv1_2;ctx.load_cert_chain(CERT,KEY)
for port in (FRONT,BACK):
 s=Server(('127.0.0.1',port),Handler);s.socket=ctx.wrap_socket(s.socket,server_side=True);threading.Thread(target=s.serve_forever,daemon=True).start()
print('Loopback HTTPS frontend3443/API3444; pinned local test certificate; genuine native contracts; zero write retries',flush=True)
threading.Event().wait()
