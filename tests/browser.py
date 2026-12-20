from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
from functools import partial
import json
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory='frontend'))
Thread(target=server.serve_forever,daemon=True).start()
fixture=json.load(open('build/fixture.json'))
def mock(route):
 q=route.request.url.split('kind=')[1]
 if q=='fleet':body=[fixture]+[dict(asset_id='hicore-node-'+str(i),history=[],prediction=None,live=None) for i in [1,3,4,5]]
 elif q.startswith('status'):body=fixture
 else:body={}
 route.fulfill(json=body,headers={'X-HICORE-Server-Time':str(fixture['live']['ts_epoch_ms'])})
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=__import__('os').getenv('CHROME'),args=['--no-sandbox'])
 page=b.new_page()
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.add_init_script("sessionStorage.setItem('hicore-session','admin@hicore.example')")
 page.route('**/api/data?*',mock)
 page.goto('http://127.0.0.1:'+str(server.server_port)+'/#m-hicore-node-2')
 page.wait_for_timeout(1600)
 print(errors,page.locator('#cht').inner_text(),page.locator('#rig-alert').inner_text())
 assert not errors and page.locator('#hc polygon').count()==0 and page.locator('#rig-cards div').count()==3
 assert 'Forecast not ready yet' in page.inner_text('#rig-cards')
 assert 'If it breaks' not in page.inner_text('#rig-cards')
 assert not page.is_visible('#rig-sensor')
 prediction=fixture['prediction']
 prediction.update(trained=True,model_version='test',status='warning')
 prediction['components']['pump'].update(status='warning',probabilities={'8':.42,'50':1},rul_h=9,rul={'q10':5,'q90':14})
 page.reload()
 page.wait_for_selector('#hc polygon',timeout=5000)
 assert 'Pump needs service in about 9 hours (between 5 and 14).' in page.inner_text('#mh')
 assert 'Pump efficiency' in page.inner_text('#cht')
 assert '42%' not in page.inner_text('#rig-cards')
 page.click('#rig-cards summary')
 assert '42%' in page.inner_text('#rig-cards')
 assert page.inner_text('#rig-cards').count('If it breaks')==1
 page.click('#mtech summary')
 page.select_option('#rig-sensor','5')
 assert 'Filter' in page.locator('#cht').inner_text()
 page.set_viewport_size({'width':390,'height':844})
 assert page.locator('#rig-asset option').count()==5
 page.select_option('#rig-asset','hicore-node-3')
 page.wait_for_timeout(400)
 assert page.url.endswith('node-3') and not errors
 b.close()
server.shutdown()
