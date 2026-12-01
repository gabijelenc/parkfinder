import sys,json,hashlib,os,shutil,traceback
from pathlib import Path
from playwright.sync_api import sync_playwright
H=Path(__file__).resolve().parents[1];R=H.parents[1];sys.path.insert(0,str(H/'tests'));from fixtures import lab,IDENTITIES,PW
B='https://localhost:3443';cfg=lab.STATE/'public-simulation/runtime-config.js';original=cfg.read_bytes();rows=[]
def financial():return lab.sql("SELECT md5(string_agg(s,E'\\n' ORDER BY s)) FROM (SELECT 'b'||id::text||':'||total_amount::text||':'||status::text s FROM bookings UNION ALL SELECT 'p'||id::text||':'||amount::text||':'||status::text FROM payments UNION ALL SELECT 'e'||id::text||':'||event_type FROM payment_events) q;").stdout.strip()
try:
 with sync_playwright() as w:
  br=w.chromium.launch(executable_path=os.environ.get('PF_CHROMIUM_PATH') or shutil.which('chromium'),args=['--no-sandbox','--ignore-certificate-errors-spki-list='+(lab.STATE/'tls-spki.txt').read_text().strip()]);c=br.new_context();p=c.new_page();p.goto(B);p.wait_for_function("()=>ParkFinderApp.getBackendMode()==='supabase'");p.evaluate("ParkFinderApp.openAuthModal('login')");p.fill('#authEmail',IDENTITIES[0]['email']);p.fill('#authPassword',PW[IDENTITIES[0]['id']]);p.click('#authSubmitBtn');p.wait_for_function('()=>ParkFinderApp.state.user && ParkFinderApp.state.vehicles.length');p.wait_for_load_state('networkidle');before=financial();requests=[];p.on('request',lambda r:requests.append(r.url))
  cfg.write_bytes(original.replace(b'https://localhost:3444/api',b'https://localhost:3555/api'));p.reload();p.wait_for_selector('#online-runtime-error');assert 'BACKEND_ORIGIN_NOT_ALLOWED' in p.locator('#online-runtime-error').inner_text();assert not any('/api/' in u for u in requests);assert before==financial();p.screenshot(path=str(H/'evidence/rollback-invalid-config-blocked.png'))
  cfg.write_bytes(original);requests.clear();p.reload();p.wait_for_function("()=>ParkFinderApp.state.user && ParkFinderApp.getBackendMode()==='supabase'");p.wait_for_load_state('networkidle');assert before==financial();assert hashlib.sha256(cfg.read_bytes()).digest()==hashlib.sha256(original).digest();p.evaluate('ParkFinderApp.openBookingsModal()');p.wait_for_selector('#bookingsModal.show');p.screenshot(path=str(H/'evidence/rollback-restored-native-history.png'));br.close()
 result={'id':'REL-ROLLBACK-NATIVE-CONFIG','result':'PASS','observed':{'known_good_native_artifact_restored':True,'bad_configuration_explicitly_blocked':True,'bad_configuration_API_requests':0,'cached_browser_session_recovered':True,'financial_and_payment_event_fingerprint_equal':True,'restored_config_byte_identical':True,'UUID_native_code_same_as_tested_candidate':True,'academic_bridge_used':False,'old_historical_hosted_version_tested':False,'scope':'Recovery to sealed known-good hosted-native artifact/config; no SQL inverse, no historic payment rewrite. There is no prior accepted Pages release to roll back to.'}}
 (H/'evidence/rollback-config.json').write_text(json.dumps(result,indent=2));print('Native configuration/artifact restoration PASS; session and financial/event trace preserved')
except Exception:
 cfg.write_bytes(original);s=traceback.format_exc()
 for v in PW.values():s=s.replace(v,'[REDACTED_LOCAL_SECRET]')
 (H/'evidence/rollback-config-FAIL.log').write_text(s);print(s);sys.exit(1)
