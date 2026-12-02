from pathlib import Path
import json,base64,hashlib
from playwright.sync_api import sync_playwright
R=Path(__file__).resolve().parents[3];D=R/'release/mba/cloudflare';pub=D/'public';origin='https://icy-truth-4a11.gjelenc.workers.dev'
s=(pub/'index.html').read_text();init=s[s.index('  if (!state.map) {',s.index('function renderMap(recenter)')):s.index('  if (!state.layerGroup)',s.index('function renderMap(recenter)'))]
manifest=json.loads((pub/'BUILD_MANIFEST.json').read_text());results=[]
png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a/gAAAABJRU5ErkJggg==')
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for hosted in [True,False]:
  c=b.new_context(viewport={'width':1000,'height':750});p=c.new_page();errors=[];tiles=[];p.on('pageerror',lambda e:errors.append(str(e)))
  js="const q=s=>document.querySelector(s);const mapEl=q('#map');const state={destCoords:[-34.6037,-58.3816]};window.ParkFinderRuntime={valid:true,isOnline:true,deployment:"+json.dumps('HOSTED' if hosted else 'LOCAL')+"};"+init+"L.marker(state.destCoords).addTo(state.layerGroup);window.mapReady=true;"
  html='<!doctype html><html><head><link rel="stylesheet" href="/vendor/leaflet.css"><link rel="stylesheet" href="/urban-minimal.css"></head><body><span class="academic-map-notice">Mapa esquemático · Schematic map</span><div id="map" style="height:600px"></div><script src="/vendor/leaflet.js"></script><script src="/map-check.js"></script></body></html>'
  def route(rt):
   req=rt.request
   if req.url.startswith('https://tile.openstreetmap.org/'):
    tiles.append({'url':req.url,'referer':req.headers.get('referer')});rt.fulfill(status=200,content_type='image/png',body=png,headers={'Cache-Control':'max-age=604800'});return
   path=req.url.split(origin,1)[-1].split('?',1)[0]
   if path=='/':rt.fulfill(status=200,content_type='text/html',body=html,headers={'Content-Security-Policy':manifest['CSP'],'Referrer-Policy':'strict-origin-when-cross-origin'});return
   if path=='/map-check.js':rt.fulfill(status=200,content_type='application/javascript',body=js);return
   file=pub/path.lstrip('/')
   if file.is_file():rt.fulfill(status=200,content_type='application/javascript' if file.suffix=='.js' else 'text/css',body=file.read_bytes())
   else:rt.fulfill(status=404,body='not a fixture')
  c.route('**/*',route);p.goto(origin+'/');p.wait_for_selector('.leaflet-marker-icon')
  if hosted:
   p.wait_for_selector('.leaflet-tile-loaded')
   assert tiles and all(t['referer']==origin+'/' for t in tiles)
   assert p.locator('.leaflet-control-attribution a[href="https://www.openstreetmap.org/copyright"]').is_visible()
   assert p.locator('.academic-map-notice').is_hidden()
   assert p.locator('.leaflet-tile-pane img').count()>0
  else:
   assert not tiles and p.locator('.academic-map-tile').count()>0
   assert p.locator('.academic-map-notice').is_visible()
  assert not errors,errors
  results.append({'mode':'HOSTED' if hosted else 'LOCAL','PASS':True,'tile_requests_intercepted':len(tiles),'uncaught_JS_errors':errors,'scope':'Real Leaflet and source initializer under actual build CSP; local image fixture, not live OSM acceptance'})
  c.close()
 b.close()
assert 'img-src \'self\' data: blob: https://tile.openstreetmap.org;' in manifest['CSP']
assert 'Referrer-Policy: strict-origin-when-cross-origin' in (pub/'_headers').read_text()
assert 'img-src *' not in manifest['CSP']
import subprocess
changed=[]
for n,h in manifest['source_assets'].items():
 previous=subprocess.run(['git','-C',str(R),'show','6b8e58e:'+n],capture_output=True)
 if previous.returncode or hashlib.sha256(previous.stdout).hexdigest()!=h:changed.append(n)
assert set(changed)=={'index.html','styles.css','sprint2c-app.js','supabase-client.js','online-module.js','operator-panel/index.html','addons-module/hosted-services.js','integrated-services.js'},changed
hs=json.loads((pub/'PUBLIC_ASSETS_SHA256.json').read_text());assert all(hashlib.sha256((pub/n).read_bytes()).hexdigest()==h for n,h in hs.items())
result={'build_id':manifest['build_id'],'browser_cases':results,'CSP_exact_tile_host_and_origin_referrer':'PASS','source_assets_changed_since_6b8e58e':changed,'other_functional_assets_preserved':True,'public_hashes_verified':len(hs),'remote_DB_writes':False,'live_OSM_availability':'Not asserted by intercepted browser check','online_smoke':'Pending actual Cloudflare deployment'}
(D/'MAP_CHECKS.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result,indent=2))
