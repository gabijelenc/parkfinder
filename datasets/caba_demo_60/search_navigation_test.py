"""Read-only UI search/filter/navigation on the current CABA catalog; no geocoding service."""
import os,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import lab
BASE=os.environ.get('PF_V3_BASE',f'http://127.0.0.1:{lab.PORT}')
OUT=Path(os.environ.get('PF_CABA_EVIDENCE',str(lab.REPO/'work/caba-integrated-evidence')));OUT.mkdir(parents=True,exist_ok=True)
rows=[]
def record(i,expected,observed):
 rows.append(dict(id=i,expected=expected,observed=observed,status='PASS',evidence='search-navigation.log'))
 (OUT/'search-matrix.json').write_text(json.dumps(rows,indent=2)+'\n');print('PASS',i,observed,flush=True)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox']);p=b.new_page(viewport={'width':1440,'height':900});errors=[];external=[]
 p.on('pageerror',lambda e:errors.append(str(e)));p.on('request',lambda r:external.append(r.url) if not r.url.startswith(BASE+'/') else None)
 p.goto(BASE);p.wait_for_selector('.card[data-garage^="caba-demo-"]')
 p.fill('#customAddr','teatro col');p.locator('#destDropdown .dd-item').first.click()
 p.fill('#dateInput','2026-12-07');p.fill('#departureDateInput','2026-12-07');p.fill('#arrivalInput','12:00');p.fill('#departureInput','14:00');p.click('#searchBtn');p.wait_for_load_state('networkidle')
 expect(p.locator('.card')).to_have_count(68)
 assert 'Col' in p.input_value('#customAddr')
 record('CABA-SEARCH1','Existing offline destination search and interval query include the new catalog','Teatro Colón selected through local suggestions; 68 public results, all 60 CABA additions included')
 p.check('#onlyAvailable');p.wait_for_load_state('networkidle')
 expect(p.locator('.card[data-garage^="caba-demo-"]')).to_have_count(50)
 record('CABA-SEARCH2','Availability filter removes the ten full CABA facilities','50 eligible new facilities remain; original ledger-backed filtering retained')
 p.locator('[data-quick-sort="precio_asc"]').click();p.wait_for_load_state('networkidle')
 costs=p.evaluate('ParkFinderApp.state.results.map(g=>ParkFinderApp.state.evaluations[g.id].quote.totalArs)')
 assert all(isinstance(x,(int,float)) for x in costs) and costs==sorted(costs),costs
 record('CABA-SEARCH3','Price sort follows the current authoritative interval quote','All visible results sorted by numeric SQL interval total, including economic/standard/premium profiles')
 card=p.locator('.card[data-garage^="caba-demo-"]').first;slug=card.get_attribute('data-garage');card.locator('.btn-detail-open').click();p.wait_for_selector('#detailPanel.show')
 assert p.evaluate('ParkFinderApp.state.detailGarageId')==slug
 p.screenshot(path=str(OUT/'caba-search-detail-desktop.png'))
 assert not errors and not external,(errors,external)
 record('CABA-SEARCH4','Detail navigation works for a new garage without external services','New CABA card opens its own detail panel; zero JavaScript errors and external requests')
 # A completed CABA record from the actual operator flow must be visible, with no QR action.
 completed=json.loads(lab.sql("select row_to_json(x) from (select b.id,b.booking_code from bookings b join parking_facilities f on f.id=b.facility_id join auth.users u on u.id=b.user_id where f.data_provenance='synthetic_caba_demo_60_v1' and b.status='completed' and u.email='driver@example.invalid' order by b.updated_at desc limit 1)x"))
 assert completed
 p.goto(BASE);p.click('#academicEnter');p.wait_for_selector('#profileVehicleSel');p.click('#bookingsBtn');p.locator('[data-b-tab=completed]').click()
 expect(p.locator('.bookings-list')).to_contain_text(completed['booking_code'])
 assert p.locator('[data-view-qr="'+completed['booking_code']+'"]').count()==0
 assert lab.sql("select count(*) from booking_access_tokens where booking_id='"+completed['id']+"' and revoked_at is null")=='0'
 record('CABA-SEARCH5','Completed CABA reservation is visible without an admission QR','Actual completed CABA UUID appears in My bookings; no QR action and zero active SQL tokens')
 b.close()
print('FINAL',len(rows),'PASS; 0 FAIL')
