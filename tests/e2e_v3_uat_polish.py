"""Focused mobile fixes and explicit simulation labels; read-only product navigation."""
import os,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
BASE=os.environ.get('PF_V3_BASE','http://127.0.0.1:3207')
OUT=Path(os.environ.get('PF_V3_EVIDENCE','work/uat-evidence'));OUT.mkdir(parents=True,exist_ok=True)
rows=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for width in [390,320]:
  for lang,theme in [('es','light'),('en','dark')]:
   ctx=b.new_context(viewport={'width':width,'height':844});p=ctx.new_page();errors=[]
   p.on('pageerror',lambda e:errors.append(str(e)))
   p.goto(BASE);p.wait_for_selector('.academic-nav');p.wait_for_load_state('networkidle')
   p.locator('[data-lang="'+lang+'"]').click()
   if p.locator('html').get_attribute('data-theme')!=theme:p.locator('#themeToggleBtn').click()
   expect(p.locator('html')).to_have_attribute('lang',lang)
   expect(p.locator('html')).to_have_attribute('data-theme',theme)
   for path,selector in [('/','.lang-btn,.theme-toggle,.quick-sort-btn'),('/operator-panel/','.quick-code-btn'),('/addons-module/','.academic-nav a')]:
    p.goto(BASE+path);p.wait_for_selector('.academic-nav');p.wait_for_load_state('networkidle')
    assert p.locator('html').get_attribute('lang')==lang
    assert p.locator('html').get_attribute('data-theme')==theme
    sizes=p.locator(selector).evaluate_all('(els)=>els.filter(e=>e.getClientRects().length).map(e=>({w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height}))')
    assert sizes and all(x['w']>=40 and x['h']>=40 for x in sizes),sizes
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
    if path=='/addons-module/':
     assert not p.locator('#chk-ev-pilot-toggle').is_checked()
     assert p.locator('[data-ev-session-row]').count()==0
    p.screenshot(path=str(OUT/f'polish-{width}-{lang}-{path.strip("/") or "driver"}.png'))
    rows.append(dict(id=f'POLISH-{len(rows)+1}',status='PASS',viewport=width,lang=lang,theme=theme,surface=path,observed='>=40px target controls; no horizontal overflow; locale/theme retained; EV seed rows hidden while OFF'))
    print('PASS',rows[-1]['id'],width,lang,theme,path,flush=True)
   assert not errors,errors
   ctx.close()
 b.close()
(OUT/'polish-matrix.json').write_text(json.dumps(rows,indent=2)+'\n')
print('FINAL',len(rows),'PASS; 0 FAIL')
