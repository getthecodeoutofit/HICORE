"""Exercise the built UI with the fixture created by test_system.test_pipeline."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
from threading import Thread
from urllib.parse import parse_qs, urlsplit
from playwright.sync_api import sync_playwright, expect

fixture = json.loads(Path('build/fixture.json').read_text())
asset = fixture['asset_id']
stamp = fixture['live']['ts_epoch_ms']
nodes = {'hicore-node-'+str(i): dict(asset_id='hicore-node-'+str(i), live=None,
                                    history=[], prediction=None) for i in range(1, 6)}
nodes[asset] = fixture
disconnected = False


def mock(route):
    url = urlsplit(route.request.url)
    q = parse_qs(url.query)
    kind = q.get('kind', [''])[0]
    if url.path != '/api/data' or disconnected:
        return route.fulfill(status=503, json={})
    if kind == 'fleet':
        body = [dict(x, history=[]) for x in nodes.values()]
    elif kind == 'status':
        body = nodes[q['machine'][0]]
    elif kind == 'history':
        body = nodes[q['machine'][0]]['history']
    else:
        return route.fulfill(status=503, json={})
    route.fulfill(json=body, headers={'X-HICORE-Server-Time': str(stamp)})


with ThreadingHTTPServer(('127.0.0.1', 0), partial(SimpleHTTPRequestHandler, directory='dist')) as server:
    Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.getenv('CHROME'))
        page = browser.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.add_init_script("sessionStorage.setItem('hicore-session','admin@hicore.example')")
        page.route('**/api/**', mock)
        page.goto(f'http://127.0.0.1:{server.server_port}/#m-{asset}')
        expect(page.locator('#conn')).to_contain_text('1 of 5 reporting')
        page.click('[data-mt="read"]')
        expect(page.locator('[data-rd]')).to_have_count(7)
        for signal in ['temp', 'flow', 'dp', 'rise', 'level', 'part', 'vib']:
            page.click(f'[data-rd="{signal}"]')
        expect(page.locator('#mtd')).to_contain_text('31 readings')
        expect(page.locator('#mtd')).not_to_contain_text('Forecast range')
        with page.expect_download() as export:
            page.click('#rdcsv')
        assert len(export.value.path().read_text().splitlines()) >= 32
        disconnected = True
        page.locator('#rf').evaluate('button => button.click()')
        expect(page.locator('#conn')).to_have_text('Not connected')
        expect(page.locator('#mtd')).to_contain_text('Last recorded')
        disconnected = False
        page.locator('#rf').evaluate('button => button.click()')
        expect(page.locator('#conn')).to_contain_text('1 of 5 reporting')
        page.evaluate("location.hash='history'")
        page.select_option('#history-type', 'history')
        page.select_option('#hm', asset)
        expect(page.locator('#hs')).to_contain_text('31 records')
        page.set_viewport_size(dict(width=390, height=844))
        page.evaluate("location.hash='flow'")
        expect(page.locator('#flow-summary')).to_contain_text('1 of 5 reporting')
        expect(page.locator('#flow-machine option')).to_have_count(5)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert not errors, errors
        browser.close()
    server.shutdown()
