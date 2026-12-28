"""Run from the repository root with Playwright and Node 20+. No AWS network calls."""
import os
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

# Run the production demo API and static dashboard together on an ephemeral loopback port.
SERVER = """
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname,resolve} from 'node:path';
import handler from './api/data.js';
const server=createServer(async(req,res)=>{
  const u=new URL(req.url,'http://localhost');
  if(u.pathname==='/api/data'){
    req.query=Object.fromEntries(u.searchParams);
    res.status=n=>{res.statusCode=n;return res};
    res.send=d=>res.end(d);
    res.json=d=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(d))};
    if(req.query.source!=='demo')return res.json(req.query.kind==='fleet'?[]:{});
    return handler(req,res);
  }
  const file=resolve('frontend','.'+(u.pathname==='/'?'/index.html':u.pathname));
  try{
    if(!file.startsWith(resolve('frontend')+'/')||file.startsWith(resolve('frontend/api')+'/'))throw Error();
    res.setHeader('Content-Type',({'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.woff2':'font/woff2','.svg':'image/svg+xml'})[extname(file)]||'application/octet-stream');
    res.end(await readFile(file));
  }catch{res.statusCode=404;res.end()}
});
server.listen(0,'127.0.0.1',()=>console.log(server.address().port));
"""


def exercise(page, url):
    errors = []
    records = {}
    def maintenance(route):
        if route.request.method == 'GET':
            return route.fulfill(json=list(records.values()))
        rows = route.request.post_data_json
        for row in rows:
            key = row['customer'], row['key']
            row['rev'] = str(int(row['rev'] or 0) + 1)
            records[key] = row
        route.fulfill(json=rows)
    page.route('**/api/maintenance', maintenance)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_default_timeout(8000)
    page.goto(url)
    find = page.locator

    def login(email):
        page.click('[data-lu="' + email + '"]')
        page.click('#lf button')

    def logout():
        page.click('#acb')
        page.click('#so-btn')
        page.wait_for_selector('.view.on[data-v=login]')

    def go(view):
        page.evaluate('v=>location.hash=v', view)
        page.wait_for_selector('.view.on[data-v="'+view+'"]')

    login('admin@hicore.example')
    expect(find('#customer-grid')).to_contain_text('Sahyadri')
    go('home')
    expect(find('#hsl [data-gs]')).to_have_count(6)
    expect(find('#hdonut')).to_contain_text('8')
    for name in ['Pune','Hyderabad','Ranchi','Udaipur','Bengaluru','Lucknow']:
        expect(find('#hsl')).to_contain_text(name)
    page.fill('#gq','Subarnarekha')
    page.press('#gq','Enter')
    expect(find('#gsite')).to_contain_text('Jharkhand')
    expect(find('#gsite')).to_contain_text('SMN-0007')
    page.click('#gsite a')
    page.click('#tab-readings')
    expect(find('#ex-place')).to_contain_text('West cut')
    for width in [360,390,820,1440]:
        page.set_viewport_size({'width':width,'height':900})
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    logout()
    login('jason@sem.example')
    expect(find('#ex-fleet, #tc .oil-loop')).to_have_count(0)
    expect(find('#tb tr[data-go^="m-sem-001"]')).to_have_count(4)
    expect(find('#tb tr[data-go^="m-smn-"]')).to_have_count(0)
    page.click('#fall-s')
    page.click('#tb a[href="#m-sem-0010"]')
    expect(find('#ex-work')).to_contain_text('Foundation')
    expect(find('#mcx')).to_contain_text('HCU-2612-0301')
    expect(find('#event-outlook .event-bands>div')).to_have_count(5)
    expect(find('#mcomp .cc')).to_have_count(3)
    expect(find('#machine-tabs [role=tab]')).to_have_text(['Early signs','Parts','Fix or wait','Service','Readings','Machine and site'])
    expect(find('#tab-early')).to_have_attribute('aria-selected','true')
    assert find('#machine-summary').bounding_box()['y'] < find('#machine-tabs').bounding_box()['y'] < find('#event-outlook').bounding_box()['y']
    expect(find('#machine-panels [role=tabpanel]:visible')).to_have_count(1)
    page.press('#tab-early','End')
    expect(find('#mcx')).to_be_visible()
    page.press('#tab-site','ArrowLeft')
    expect(find('#ex-panel')).to_be_visible()
    assert not any(word in find('.view.on').inner_text().lower() for word in ['demo','sample','test rig','simulat','synthetic'])
    labels=['Oil flow','Oil temperature','Filter pressure differential','Pump pressure differential','Hydraulic oil level','Pump vibration','Oil contamination']
    assert find('#ex-values span').all_text_contents()==labels
    assert find('#mtd tbody tr').count()==7
    assert [x.split(' · ')[0] for x in find('#ex-channel option').all_text_contents()]==['All readings']+labels
    expect(find('#ex-plot .signal')).to_have_count(7)
    expect(find('#mcomp .ccr .ring')).to_have_count(3)
    expect(find('#event-outlook .loop-part')).to_have_count(3)
    for term in ['engine speed','fuel','hydraulic load','pump efficiency','case drain flow']:
        assert term not in find('.view.on').inner_text().lower()
    for channel in range(1,8):
        page.select_option('#ex-channel',str(channel))
        assert labels[channel-1] in find('#ex-plot svg').get_attribute('aria-label')
    page.select_option('#ex-channel','3')
    page.click('#tab-parts')
    page.click('#mcomp [data-cv="pump:why"]')
    tab=page.query_selector('#mcomp [data-cv="pump:why"]')
    first = find('#ex-time').inner_text()
    expect(find('#ex-time')).not_to_have_text(first,timeout=11000)
    expect(find('#ex-channel')).to_have_value('3')
    assert tab.evaluate("e=>e===document.activeElement && e.getAttribute('aria-pressed')==='true'")
    expect(find('#tab-parts')).to_have_attribute('aria-selected','true')
    page.click('#tab-wait')
    expect(find('#machine-cost .wn')).to_contain_text('Repair now')
    page.click('#tab-readings')
    expect(find('#ex-channel')).to_have_value('3')
    page.click('#ex-locate')
    expect(find('#gsite .ex-row')).to_have_count(2)
    expect(find('#gsite .hi')).to_contain_text('Sahyadri')
    page.click('#gsite .hi a')
    page.click('#tab-readings')
    page.click('#ex-records')
    expect(find('#ar-table tbody tr')).to_have_count(120)
    assert find('#ar-asset option').count()==9
    page.click('#ar-more')
    expect(find('#ar-table tbody tr')).to_have_count(240)
    with page.expect_download() as dl:
        page.click('#ar-csv')
    csv=Path(dl.value.path()).read_text()
    assert 'SEM-0010' in csv and 'pump_pressure_rise_bar' in csv
    assert 'oil_cleanliness_iso4um' in csv and 'fuel' not in csv and 'engine' not in csv
    assert len(csv.splitlines()[0].split(','))==11
    page.select_option('#ar-kind','predictions')
    expect(find('#ar-table thead')).to_contain_text('Service estimate')
    for name in ['Pump wear','Pump failure','Filter clogging','Filter failure','Hydraulic oil quality decline']:
        expect(find('#ar-table thead')).to_contain_text(name)
    go('alerts')
    expect(find('#al')).to_contain_text('Sahyadri')
    go('today')
    if not find('#fall').evaluate('e=>e.open'): page.click('#fall-s')
    page.click('#tb a[href="#m-sem-0010"]')
    page.click('#tab-service')
    page.click('#msvc [data-bk]')
    find('#msvc button[data-pick]').first.click()
    page.fill('#bk-note','Inspect the drain line')
    page.click('#tab-parts')
    page.click('#tab-service')
    expect(find('#bk-note')).to_have_value('Inspect the drain line')
    page.click('#bk-submit')
    expect(find('#msvc')).to_contain_text('Inspect the drain line')
    logout()
    login('karthik@mech.hicore.example')
    expect(find('#jl')).to_contain_text('SEM-0010')
    page.click('#jl a[data-jdgo][href="#m-sem-0010"]')
    page.fill('#jd-found','Pump leak')
    page.fill('#jd-did','Replaced seal')
    first=find('#ex-time').inner_text()
    expect(find('#ex-time')).not_to_have_text(first,timeout=11000)
    expect(find('#jd-did')).to_be_focused()
    page.click('#msvc [data-cf]')
    page.click('[data-jdf] button[type=submit]')
    expect(find('#mh')).to_contain_text('Working normally')
    page.wait_for_function("!Object.keys(localStorage).some(k=>k.startsWith('hicore-maintenance-pending:'))")
    page.reload()
    page.click('#tab-service')
    expect(find('#msvc .jdl')).to_contain_text('Replaced seal')
    expect(find('#mh')).to_contain_text('Working normally',timeout=11000)
    logout()
    login('aravind@smn.example')
    expect(find('#ex-fleet, #tc .oil-loop')).to_have_count(0)
    expect(find('#tb tr[data-go="m-smn-0006"], #tb tr[data-go="m-smn-0007"]')).to_have_count(2)
    expect(find('#tb tr[data-go^="m-sem-"]')).to_have_count(0)
    go('history')
    expect(find('#ar-asset option')).to_have_count(2)
    expect(find('#ar-asset')).not_to_contain_text('SEM-')
    go('data')
    page.uncheck('#o-excavators')
    go('today')
    expect(find('#tb tr[data-go="m-smn-0006"], #tb tr[data-go="m-smn-0007"]')).to_have_count(0)
    assert not errors,errors


if __name__=='__main__':
    server=subprocess.Popen(['node','--input-type=module','-e',SERVER],stdout=subprocess.PIPE,text=True)
    try:
        port=int(server.stdout.readline())
        with sync_playwright() as engine:
            browser=engine.chromium.launch(executable_path=os.environ.get('CHROME'),args=['--no-sandbox'])
            exercise(browser.new_page(reduced_motion='reduce'),f'http://127.0.0.1:{port}/')
            browser.close()
        print('Excavator dashboard, globe, archive, service and customer visibility passed')
    finally:
        server.terminate()
        server.wait()
