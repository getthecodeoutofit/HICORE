from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
from functools import partial
import json, re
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
 assert not errors and page.locator('#hc polygon').count()==0 and page.locator('#rig-cards .cc').count()==3 and page.locator('#rig-cards .ring text').all_text_contents()==['—']*3
 assert page.locator('#rig-cards .pf-pending').count()==3
 assert page.locator('.life-point').count()==0
 page.click('#tab-readings')
 page.wait_for_selector('#hc .signal')
 assert page.locator('#hc .signal').count()==7
 assert page.locator('#hc .signal path[stroke-dasharray]').count()==0
 assert 'If it breaks' not in page.inner_text('#rig-cards')
 labels=['Oil flow','Oil temperature','Filter pressure differential','Pump pressure differential','Hydraulic oil level','Pump vibration','Oil contamination']
 assert page.is_visible('#rig-sensor')
 assert page.locator('#rig-sensor option').all_text_contents()==['All readings','Service forecast history']+labels
 assert page.locator('#rig-values span').all_text_contents()==labels
 assert page.locator('#rig-asset option').all_text_contents()==['Excavator '+str(i) for i in range(1,6)]
 assert 'Excavator 2' in page.inner_text('#mh') and 'hicore-node-' not in page.inner_text('.view.on')
 assert not page.locator('#rig-raw').count()
 for label in labels:
  page.select_option('#rig-sensor',label=label)
  assert label.lower() in page.inner_text('#cht').lower()
 fixture['hydraulic_outlook']={'synthetic_training':True,'observed_ms':fixture['live']['ts_epoch_ms'],
    'events':{k:{'state':'elevated' if k=='pump_failure' else 'low','hours':50 if k.startswith('filter') else 250}
     for k in ['pump_wear','pump_failure','filter_clogging','filter_failure','oil_degradation']}}
 prediction=fixture['prediction']
 fields=json.load(open('frontend/spec.json'))['spec']['fields']
 prediction['curve']=[dict({k:[fixture['live'][k]-.1,fixture['live'][k],fixture['live'][k]+.1] for k in fields},hours=h) for h in (8,50,250,1000)]
 prediction.update(trained=True,model_version='test',status='warning')
 prediction['components']['pump'].update(status='warning',probabilities={'8':.42,'50':1},rul_h=9,rul={'q10':5,'q90':14})
 page.reload()
 page.click('#tab-readings')
 page.wait_for_selector('#hc .signal',timeout=5000)
 assert page.locator('.life-row[data-part=pump] .life-value b').inner_text()=='9 h'
 assert page.locator('.loop-part[data-part=pump].plan').count()==1
 page.select_option('#rig-sensor',label='Pump vibration')
 page.wait_for_selector('#hc polygon',timeout=5000)
 assert 'Plan a pump inspection' in page.inner_text('#mh') and '9 h' in page.inner_text('#mh')
 assert 'Pump vibration' in page.inner_text('#cht')
 assert page.locator('#event-outlook .event-bands>div').count()==5
 assert 'Pump failure' in page.inner_text('#event-outlook .elevated')
 page.click('#tab-parts')
 assert 'Needs service in about 9 hours (5–14 h).' in page.inner_text('#rig-cards')
 assert '42%' not in page.inner_text('#rig-cards')
 page.click('#rig-cards summary')
 assert '42%' in page.inner_text('#rig-cards')
 assert page.inner_text('#rig-cards').count('If it breaks')==1
 assert not page.is_visible('#mtech')
 page.click('#tab-readings')
 page.select_option('#rig-sensor','5')
 assert 'Filter' in page.locator('#cht').inner_text()
 page.set_viewport_size({'width':390,'height':844})
 assert page.locator('#rig-asset option').count()==5
 page.select_option('#rig-asset','hicore-node-3')
 page.wait_for_timeout(400)
 assert page.url.endswith('node-3') and not errors
 page.close()
 # Check the owner layout with matched seven-channel model output and a stale copy.
 page=b.new_page(reduced_motion='no-preference',viewport={'width':360,'height':900})
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.add_init_script("sessionStorage.setItem('hicore-session','jason@sem.example')")
 page.set_default_timeout(6000)
 origin='http://127.0.0.1:'+str(server.server_port)
 row=fixture['live']
 row['vibration_rms_mms']=4.21
 now=row['ts_epoch_ms']
 trained=dict(prediction,model_version='hicore-7-xgb-lstm-check',observed_ms=now,
   stream=row['source']+'/'+row['fw_version'],thresholds_hash=row['thresholds_hash'],
   components={key:dict(status='warning' if key=='pump' else 'healthy',rul_h=100,
      probabilities={'8':0,'50':0,'250':0,'1000':1}) for key in ['pump','filter','oil']},
   events={**fixture['hydraulic_outlook']['events'],'pump_wear':{'state':'indicated','hours':250}},
   patterns={'pump':[dict(field='vibration_rms_mms',current=row['vibration_rms_mms'],limit=4.5,
      extreme=5.8,hits=7,episodes=1,longest_s=30,total_s=30,window_s=90,active=False,persistent=True)]})
 bundle=dict(fixture,history=[row],prediction=trained)
 def owner_data(route):
  url=route.request.url
  data=[] if 'source=demo' in url else [bundle] if 'kind=fleet' in url else bundle if 'kind=status' in url else []
  route.fulfill(json=data,headers={'X-HICORE-Server-Time':str(now)})
 page.route('**/api/data?*',owner_data)
 def clean():
  assert not re.search(r'(?i)\b(demo|sample|test rigs?|lab|simulat\w*|synthetic|parts ok)\b',page.inner_text('body'))
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 page.goto(origin+'/#today')
 page.wait_for_selector('#tc .hydraulic-focus')
 assert page.locator('#tc .hydraulic-readings dt').count()==7
 assert not page.locator('#tc .oil-loop, #ex-fleet').count()
 assert page.locator('#tc .card-health .ring').first.locator('text').all_text_contents()==['50','Score / 100']
 assert 'Signs of pump wear' in page.inner_text('#tc')
 assert 'Elevated risk of pump failure within 250 operating hours' in page.inner_text('#tc')
 assert 'Plan a pump inspection' in page.inner_text('#tc')
 assert not page.locator('.owner-board .machine-trend').count()
 clean()
 page.goto(origin+'/#m-hicore-node-2')
 page.click('#tab-parts')
 page.wait_for_selector('#rig-cards .pf-risk')
 assert page.evaluate('''() => {
  const h=Hydraulics
  const x=[8,50,250,1000].map(t=>h.hourX(t,1000,100,600))
  return x.join() === '104,125,225,600'
 }''')
 for node in range(1,6):
  values=page.evaluate('''node=>{
   const h=Hydraulics
   const pump={status:'warning',rul_h:67.48,rul:{q10:7.5,q50:67.48,q90:607},
     evidence:{service:{basis:'inspection',hours:7.6758,target_h:1000}},
     probabilities:{8:.11,50:.43,250:.79,1000:.94}}
   const p={asset_id:'hicore-node-'+node,stream:'test',model_version:'test',profile_hash:'a',
     thresholds_hash:'b',observed_ms:1000,trained:true,components:{pump},
     events:{pump_failure:{state:'elevated',by_horizon_score:.72,hours:250}}}
   const card=document.createElement('div')
   card.innerHTML=h.render(h.serviceTime(p,pump),pump,1,false,'pump')
   h.lifeHistory(p)
   p.observed_ms+=5000
   pump.rul_h=60
   pump.rul.q50=60
   return [Array.from(card.querySelectorAll('dd'),d=>d.textContent),h.lifeHistory(p).map(r=>r.v.pump),
     h.eventView(p,'pump_failure').when]
  }''',node)
  assert values==[['67 h','7 h 41 min','11%','43%','79%','94%'],[67.48,60],'Next 250 h · risk score 72/100'],values
 assert page.locator('#rig-cards .pf-risk .pf-tile').count()==12
 assert page.locator('#rig-cards .pf-estimates .pf-tile').count()==6
 assert not page.locator('#rig-cards .ccb svg').count()
 assert page.locator('#rig-cards .ring').count()==3
 assert page.locator('#machine-summary .ring').count()==1
 assert page.locator('.life-point').count()==3
 assert page.locator('#event-outlook .flowing .loop-part').count()==3
 page.click('#tab-early')
 loop=page.locator('#event-outlook .oil-loop')
 assert loop.locator('.loop-part.plan[data-part=pump]').count()==1
 assert loop.locator('.loop-part.ok').count()==2
 loop.locator('button').click()
 assert loop.locator('button').get_attribute('aria-pressed')=='true'
 loop.locator('button').click()
 page.click('#tab-readings')
 page.wait_for_selector('#hc .signal')
 assert page.locator('#hc .signal').count()==7
 assert page.locator('#hc .signal path[stroke-dasharray]').count()==7
 assert page.locator('#hc .signal').evaluate_all('els=>new Set(els.map(e=>getComputedStyle(e).color)).size')==7
 page.focus('#hc')
 page.keyboard.press('Home')
 assert page.locator('#tip .signal-value').count()==7
 page.keyboard.press('Escape')
 assert not page.is_visible('#tip')
 def top(selector):return page.locator(selector).bounding_box()['y']
 assert top('#machine-summary')<top('#machine-tabs')<top('#rig-values')
 page.click('#tab-parts')
 assert page.is_visible('#rig-cards') and not page.is_visible('#rig-values')
 assert page.locator('#rig-cards .ring text').all_text_contents()==['50','95','95']
 assert 'Health / 100' in page.inner_text('#machine-summary')
 assert page.locator('#machine-summary .ring text').text_content()=='50'
 assert 'High pump vibration for 30 s · now back in range' in page.inner_text('#machine-summary')
 assert 'Signs now' in page.inner_text('#event-outlook .indicated')
 assert 'A breakdown could cost' in page.inner_text('#rig-cards')
 assert 'Plan a pump inspection' in page.inner_text('#rig-cards')
 for key in ['pump','filter','oil']:
  page.click('[data-cv="'+key+':why"]')
 assert page.locator('#rig-cards .pf-reading').count()==9
 assert 'Expected' in page.inner_text('#rig-cards')
 assert 'Limit' in page.inner_text('#rig-cards')
 # Focus, the selected tab and its content must survive actual new sensor values.
 for view in ['why','pred']:
  selector='[data-cv="pump:'+view+'"]'
  page.click(selector)
  tab=page.query_selector(selector)
  panel=page.query_selector('#rig-cards .ccb')
  for i in range(2):
   now+=1000
   row.update(ts_epoch_ms=now,vibration_rms_mms=4.21+i)
   trained.update(observed_ms=now)
   trained['patterns']['pump'][0].update(current=row['vibration_rms_mms'],active=i==1)
   trained['components']['pump']['rul_h']=95-i
   page.eval_on_selector('#rf','b=>b.click()')
   page.wait_for_function("!document.getElementById('rf').disabled")
   assert tab.evaluate("e=>e===document.activeElement && e.getAttribute('aria-pressed')==='true'")
   assert panel.evaluate("e=>e.isConnected && getComputedStyle(e).animationName==='none' && getComputedStyle(e).opacity==='1'")
   assert (str(95-i)+' h' if view=='pred' else ('%.2f'%(4.21+i))) in panel.inner_text(),panel.inner_text()
 clean()
 page.click('#rig-cards [data-channel="5"]')
 assert page.is_visible('#rig-sensor') and page.input_value('#rig-sensor')=='5'
 now+=121000
 page.reload()
 page.click('#tab-parts')
 page.wait_for_selector('#rig-cards .pf-risk')
 assert 'Last saved forecast' in page.inner_text('#event-outlook')
 assert 'Signs recorded' in page.inner_text('#event-outlook .indicated')
 assert not page.locator('#rig-cards .pf-action, #rig-cards .pf-footer small').count()
 assert not page.locator('.oil-loop.flowing').count()
 assert page.locator('#event-outlook .loop-part').count()==3 and 'Last ' in page.inner_text('#event-outlook .oil-loop')
 assert page.locator('.life-point').count()==3
 assert 'Offline' in page.inner_text('#mh') and page.locator('#hc polygon').count()==0
 page.goto(origin+'/#alerts')
 alert=page.locator('#al .al').filter(has_text='Excavator 2')
 alert.get_by_role('link', name='Check the unit').click()
 page.wait_for_url(origin+'/#m-hicore-node-2')
 assert 'Excavator 2' in page.inner_text('#machine-heading')
 page.locator('#machine-summary').get_by_role('button', name='Check the unit').click()
 assert page.is_visible('#mcx') and 'Excavator 2' in page.inner_text('#mcx')
 page.click('#tab-parts')
 page.click('#hydraulic-link')
 page.wait_for_selector('#cards .pf-risk')
 assert 'Last saved forecast' in page.inner_text('#status')
 assert 'Signs recorded' in page.inner_text('#events .event:has-text("Pump wear")')
 assert not page.locator('#cards .pf-action').count()
 assert page.locator('#plot .signal').count()==7
 assert page.locator('#hydraulic-summary .loop-part').count()==3 and not page.locator('#hydraulic-summary .oil-loop.flowing').count()
 assert page.locator('#hydraulic-summary .life-point').count()==3
 page.click('#signals button:first-child')
 assert not page.locator('#plot .signal').count()
 page.click('#all-signals')
 assert page.locator('#plot .signal').count()==7
 assert top('#events')<top('#cards')<top('#signals')
 page.click('[data-view="pump:why"]')
 assert 'Recorded' in page.inner_text('#cards') and page.locator('#cards .pf-reading').count()==3
 tab=page.query_selector('[data-view="pump:why"]')
 page.evaluate('async()=>{await update();await update()}')
 assert tab.evaluate("e=>e===document.activeElement && e.getAttribute('aria-pressed')==='true'")
 clean()
 page.click('[data-view="pump:pred"]')
 long_life={k:dict(status='healthy',rul_h=h,rul={'q10':lo,'q90':hi},probabilities={'8':0,'50':0,'250':0,'1000':0})
            for k,h,lo,hi in [('pump',7521,6056,9099),('filter',563,334,856),('oil',1668,1214,2120)]}
 long_forecast=dict(trained,components=long_life,status='healthy',events={},patterns={})
 page.evaluate('d=>show(d,true)',dict(bundle,live=dict(row,vibration_rms_mms=1.7),prediction=long_forecast))
 estimates=['7,521 h','563 h','1,668 h']
 assert page.locator('#cards .pf-hours').all_text_contents()==estimates
 assert page.locator('#hydraulic-summary .life-value b').all_text_contents()==estimates
 assert page.locator('#hydraulic-summary .life-point').count()==3
 assert '334–856 h' in page.inner_text('#cards') and '7,521' in page.inner_text('main')
 assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
 page.click('[data-view="pump:why"]')
 # A sensor fault must not turn an earlier valid row into a "latest" reading.
 page.evaluate('d=>show(d,true)',dict(bundle,live=dict(row,can_fault=True)))
 assert not page.locator('#cards .pf-reading').count()
 assert 'No valid readings' in page.inner_text('#cards')
 trained['stream']='other/device'
 page.goto(origin+'/#m-hicore-node-2')
 page.click('#tab-parts')
 page.wait_for_selector('#rig-cards .cc')
 assert page.locator('#rig-cards .ring text').all_text_contents()==['—']*3
 assert 'Last saved forecast' not in page.inner_text('#event-outlook')
 assert not errors,errors
 page.close()
 page=b.new_page(reduced_motion='reduce')
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.route('**/api/data?*',mock)
 page.add_init_script("localStorage.setItem('hicore-dashboard-v2',JSON.stringify({showSample:true}))")
 page.goto('http://127.0.0.1:'+str(server.server_port)+'/')
 def sign_in(email,view):
  page.click('[data-lu="'+email+'"]')
  page.click('#lf button')
  page.wait_for_selector('.view.on[data-v="'+view+'"]')
  for width in [360,1440]:
   page.set_viewport_size({'width':width,'height':900})
   for theme in ['dark','light']:
    page.evaluate('(theme)=>document.documentElement.dataset.theme=theme',theme)
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),(email,width,theme)
 def sign_out():
  page.click('#acb')
  page.click('#so-btn')
  page.wait_for_selector('.view.on[data-v="login"]')
 def refresh_while_typing():
  # Trigger the same fleet refresh as polling without moving focus to a button.
  page.eval_on_selector('#rf', 'button => button.click()')
  page.wait_for_function("!document.getElementById('rf').disabled")
 sign_in('jason@sem.example','today')
 page.wait_for_selector('#tc [data-go="m-hicore-node-2"]')
 assert 'Check the pump' in page.inner_text('#tc') and 'Check the oil filter' in page.inner_text('#tc')
 assert '9 h' in page.inner_text('#tc [data-go="m-hicore-node-2"]')
 assert page.locator('#tc .hydraulic-readings dt').count()>=7
 assert page.locator('#tc .card-health .ring').count()>=1
 assert not page.locator('#tc .machine-trend, .owner-board .owner-spark').count()
 assert not page.locator('#offline-list .machine-score').count()
 assert 'hicore-node-' not in page.inner_text('.view.on')
 page.select_option('#si','lab')
 page.click('#tk [data-f="nd"]')
 assert page.locator('#tc .machine-card').count()==4
 assert page.locator('#tc .machine-card').first.bounding_box()['height'] < 240
 page.click('#reset-cards')
 page.select_option('#si','')
 page.click('#tk [data-f="act"]')
 assert 'SEM-0003' in page.inner_text('#tc') and 'SEM-0005' not in page.inner_text('#tc')
 assert not page.locator('#tc .oil-loop').count()
 page.click('#tc [data-go="m-sem-0003"] .machine-title a')
 page.wait_for_selector('#event-outlook .loop-part.act[data-part=pump]')
 assert page.locator('#event-outlook .hydraulic-values strong').count()==7
 assert '90 L/min' in page.inner_text('#event-outlook')
 page.goto(origin+'/#today')
 page.wait_for_selector('#tc .machine-card')
 if not page.is_visible('#reset-cards'): page.click('#tk [data-f="act"]')
 page.click('#reset-cards')
 page.select_option('#si','mum')
 assert page.locator('#tc .machine-card').count()==1
 page.click('#tc [data-bk]')
 page.wait_for_selector('button[data-pick]')
 page.locator('button[data-pick]').first.click()
 page.fill('#bk-note','Check the return line')
 refresh_while_typing()
 assert page.input_value('#bk-note')=='Check the return line'
 page.click('[data-bkx]')
 page.click('#msvc [data-jd]')
 page.fill('#jd-name','Test mechanic')
 page.uncheck('#jd-out')
 page.fill('#jd-found','Unsaved draft')
 refresh_while_typing()
 assert page.input_value('#jd-name')=='Test mechanic' and not page.is_checked('#jd-out')
 page.click('[data-jdx]')
 page.click('#msvc [data-jd]')
 assert page.input_value('#jd-found')=='' and page.input_value('#jd-name')==''
 sign_out()
 sign_in('driver@sem.example','shift')
 assert 'SEM-0005' in page.inner_text('#shift-board') and not page.locator('#shift-board [data-bk]').count()
 page.evaluate("location.hash='m-sem-0003'")
 page.wait_for_function("location.hash==='#m-sem-0003'")
 assert page.is_visible('.view.on[data-v="shift"]') and 'SEM-0003' not in page.inner_text('.view.on')
 sign_out()
 sign_in('admin@hicore.example','customers')
 assert 'SEM-0003' in page.inner_text('#customer-grid') and 'SMN-0003' in page.inner_text('#customer-grid')
 sign_out()
 sign_in('aravind@smn.example','today')
 page.click('#tk [data-f="sc"]')
 assert 'Oil flow sensor' in page.inner_text('#tc') and 'SEM-' not in page.inner_text('.view.on')
 sign_out()
 sign_in('shyam@mech.hicore.example','jobs')
 assert 'Pump wearing out' in page.inner_text('#jl')
 page.click('#jl [data-jdgo="JB-104"]')
 page.fill('#jd-date','2025-01-02')
 page.select_option('#jd-fault','filter')
 page.fill('#jd-parts','Seal')
 page.click('[data-jdf="JB-104"] button[type=submit]')
 refresh_while_typing()
 assert page.is_visible('#jd-err')
 page.fill('#jd-did','Replaced seal')
 page.fill('#jd-found','Leak pump')
 page.eval_on_selector('#jd-found','field => field.setSelectionRange(5,5)')
 refresh_while_typing()
 page.keyboard.type('at ')
 assert page.input_value('#jd-found')=='Leak at pump'
 page.click('#msvc [data-cf="JB-104"]')
 assert 'Confirmed' in page.inner_text('#msvc')
 page.click('[data-jdf="JB-104"] button[type=submit]')
 assert 'Found: Leak at pump · Done: Replaced seal · Parts: Seal' in page.inner_text('#msvc .jdl')
 job=page.evaluate("""Object.keys(localStorage).filter(k=>k.startsWith('hicore-maintenance-pending:'))
   .map(k=>JSON.parse(localStorage.getItem(k)).value).find(j=>j.id==='JB-104' && j.s==='done')""")
 assert job['done']=='2025-01-02' and job['rep']['fault']=='filter'
 page.click('.back')
 page.wait_for_selector('.view.on[data-v="jobs"]')
 assert 'Leak at pump' in page.inner_text('#jl')
 sign_out()
 assert not errors,errors
 b.close()
server.shutdown()
