import sys,json,traceback
from pathlib import Path
from playwright.sync_api import sync_playwright
H=Path(__file__).resolve().parents[1];R=H.parents[1];sys.path.insert(0,str(H/'tests'));from fixtures import lab,IDENTITIES,PW
B='https://localhost:3443';secret=list(PW.values())
try:
 with sync_playwright() as w:
  br=w.chromium.launch(executable_path=__import__('os').environ.get('PF_CHROMIUM_PATH') or __import__('shutil').which('chromium'),args=['--no-sandbox','--ignore-certificate-errors-spki-list='+(lab.STATE/'tls-spki.txt').read_text().strip()]);c=br.new_context(permissions=['clipboard-read','clipboard-write']);p=c.new_page();p.goto(B);p.wait_for_function("()=>ParkFinderApp.getBackendMode()==='supabase'");p.evaluate("ParkFinderApp.openAuthModal('login')");p.fill('#authEmail',IDENTITIES[0]['email']);p.fill('#authPassword',PW[IDENTITIES[0]['id']]);p.click('#authSubmitBtn');p.wait_for_function('()=>ParkFinderApp.state.user && ParkFinderApp.state.vehicles.length');p.fill('#dateInput','2026-12-08');p.fill('#departureDateInput','2026-12-08');p.fill('#arrivalInput','12:00');p.fill('#departureInput','14:00');p.click('#searchBtn');p.locator('.card[data-garage="caba-demo-01-agronomia"] .btn-reserve').click();p.wait_for_selector('#holdTimerValue');p.click('#reserveConfirmBtn');p.wait_for_selector('#successDone');p.click('#successDone');p.evaluate('ParkFinderApp.openBookingsModal()');p.locator('[data-view-qr]').first.click();p.wait_for_selector('#onlineQrToken');p.evaluate("navigator.clipboard.writeText('COPY_SENTINEL_SYNTHETIC')");p.locator('#onlineQrToken').focus();p.keyboard.press('Control+a');p.keyboard.press('Control+c');matches=p.evaluate("async()=>{const v=await navigator.clipboard.readText();return v===document.querySelector('#onlineQrToken').value}");result={'masked_password_input_keyboard_copy_matches':matches,'copy_button_present':p.locator('#copyOnlineQrToken').count(),'native_genuine_session':True,'raw_token_printed':False};(H/'evidence/credential-copy-before.json').write_text(json.dumps(result,indent=2));p.screenshot(path=str(H/'evidence/credential-masked-before.png'));print(json.dumps(result));p.evaluate("navigator.clipboard.writeText('')");br.close()
except Exception:
 s=traceback.format_exc()
 for v in secret:s=s.replace(v,'[REDACTED_LOCAL_SECRET]')
 (H/'evidence/credential-copy-probe-FAIL.log').write_text(s);print(s);sys.exit(1)
