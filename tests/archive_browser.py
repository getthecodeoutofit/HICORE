from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse, parse_qs
import os,json
from pathlib import Path
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory='frontend'))
Thread(target=server.serve_forever,daemon=True).start()
b=json.load(open('build/fixture.json'))
def mock(route):
 q=parse_qs(urlparse(route.request.url).query)
 k=q['kind'][0]
 if k=='fleet':body=[b]+[dict(asset_id='hicore-node-'+str(n),history=[],prediction=None,live=None) for n in (1,3,4,5)]
 elif k=='status':body=b
 elif k in ['history','predictions']:
  a=q['machine'][0];end=int(q['before'][0])
  vals=b['history'] if k=='history' else [b['prediction']|{'ts_epoch_ms':b['prediction']['observed_ms']}]
  if a=='hicore-node-1':vals=[]
  if a=='hicore-node-3':vals=[vals[0]|{'asset_id':a,'ts_epoch_ms':1700000000000+i} for i in range(123)]
  body=[v for v in vals if v['ts_epoch_ms']<=end][-120:]
 else:body={}
 route.fulfill(json=body)
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('CHROME'),args=['--no-sandbox'])
 page=browser.new_page()
 page.set_default_timeout(5000)
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.add_init_script("sessionStorage.setItem('hicore-session','admin@hicore.example')")
 page.route('**/api/data?*',mock)
 page.goto('http://127.0.0.1:'+str(server.server_port)+'/#history')
 page.get_by_text('No stored records for this selection.').wait_for()
 page.select_option('#ar-asset','hicore-node-2')
 page.locator('#ar-table tbody tr').first.wait_for()
 assert page.locator('#ar-table tbody tr').count()==len(b['history'])
 with page.expect_download() as dl:page.click('#ar-csv')
 csv=Path(dl.value.path()).read_text()
 assert len(csv.splitlines())==len(b['history'])+1
 assert 'Excavator 2' in csv and 'hicore-node-' not in csv
 assert 'pump_vol_eff_index' not in csv and 'filter_dp_norm' not in csv
 assert len(csv.splitlines()[0].split(','))==11
 assert page.locator('#ar-table thead th').count()==9  # time, condition, seven measurements
 assert page.locator('#ar-asset option').count()==5
 assert page.locator('#ar-tabs button').all_text_contents()==['Readings','Forecasts','Patterns','Service']
 page.evaluate("window.print=()=>document.body.dataset.printed=String(document.body.classList.contains('print-archive'))")
 page.click('#ar-print')
 assert page.locator('body').get_attribute('data-printed')=='true'
 page.evaluate("document.body.classList.add('print-archive')")
 page.emulate_media(media='print')
 page.pdf(path='build/reading-test.pdf',format='A4')
 assert page.locator('#ar-table').is_visible() and not page.locator('#hl').is_visible()
 page.emulate_media(media='screen')
 page.evaluate("document.body.classList.remove('print-archive')")
 page.click('[data-ar=predictions]')
 page.wait_for_function("document.querySelectorAll('#ar-table tbody tr').length===1")
 assert not page.locator('.ar-graph').count()  # persistence fixture is not a trained estimate
 page.click('[data-ar=patterns]')
 page.wait_for_selector('#ar-stats')
 page.click('[data-ar=service]')
 assert page.input_value('#hm')=='hicore-node-2'
 page.click('[data-ar=history]')
 page.select_option('#ar-asset','hicore-node-3')
 page.click('#ar-more')
 page.wait_for_function("document.querySelectorAll('#ar-table tbody tr').length===123")
 page.fill('#ar-from','2034-01-01T00:00')
 page.fill('#ar-to','2033-01-01T00:00')
 page.click('#ar-fetch')
 page.get_by_text('Check the start and end times.').wait_for()
 page.set_viewport_size({'width':390,'height':844})
 page.click('#ar-dates')
 page.click('#ar-clear')
 page.locator('#ar-more').wait_for()
 print('Mobile body width',page.evaluate('document.body.scrollWidth'),errors)
 assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 assert not errors
 browser.close()
server.shutdown()
