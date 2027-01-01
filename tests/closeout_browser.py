"""Fictional, offline browser acceptance. python3 tests/closeout_browser.py [webkit]"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
engine = sys.argv[1] if len(sys.argv) > 1 else 'chromium'
due = 'id,period,currency,gross,fee\nA,2026-12,USD,109,9\nB,2026-12,USD,100,0'
bank = 'id,deposit_id,period,currency,amount\nA,D1,2026-12,USD,100\nA,D2,2026-12,USD,100'
fixed = bank.replace('A,D2','B,D2')
claim = 'id,status\nA,matched\nB,matched'
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
    folder = Path(tmp)
    portable = folder / 'review.html'
    subprocess.run(['node', 'scripts/closeout-offline.mjs', str(portable)], cwd=root, check=True)
    browser = getattr(p,engine).launch()
    page = browser.new_page(accept_downloads=True)
    page.set_default_timeout(4000)
    errors = []
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('request',lambda r: errors.append(r.url) if r.url.startswith('http') else None)
    def el(name):
        return page.locator('#'+name)
    def put(name, text, filename='file.csv'):
        el(name).set_input_files({'name':filename, 'mimeType':'text/csv','buffer':text.encode()})
    def download(name):
        with page.expect_download() as info:
            el(name).click()
        return info.value.path().read_text()
    def fits():
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),page.viewport_size
    page.goto((root/'deploy/market/e-commerce-and-wholesale-marketplace-payout-reconciliation.html').as_uri())
    el('closeoutLink').locator('a').click()
    expect(el('verdict')).to_contain_text('Totals match')
    for path in [root/'site/closeout/index.html',root/'deploy/closeout/index.html',portable]:
        page.goto(path.resolve().as_uri())
        expect(el('verdict')).to_contain_text('Totals match')
        for width in [320,375,390,430,768,1024,1440]:
            page.set_viewport_size({'width':width,'height':840})
            fits()
        page.set_viewport_size({'width':375,'height':812})
        el('all').click()
        expect(page.locator('.item')).to_have_count(4)
        el('search').fill('8142')
        expect(page.locator('.item')).to_have_count(1)
        el('fix').click()
        expect(el('verdict')).to_contain_text('Every reference matched')
        assert json.loads(download('receipt'))['example']
        el('start').click()
        el('period').fill('2026-12')
        put('file0',due)
        put('file1',bank)
        put('file2',claim)
        fits()
        el('run').click()
        expect(el('verdict')).to_contain_text('Totals match')
        assert 'repeated entry' in download('handoff')
        receipt = download('receipt')
        assert not json.loads(receipt)['example']
        put('previous',receipt,'check.json')
        expect(el('verification')).to_contain_text('Same inputs')
        el('replace').click()
        expect(el('file0')).to_be_disabled()
        put('file1',fixed.replace('D1,2026-12,USD,100','D1,2026-12,USD,99'))
        el('run').click()
        expect(el('status')).to_contain_text('Hold')
        expect(el('finding')).to_contain_text('1 previous')
        el('fix').click()
        put('file1',fixed)
        el('run').click()
        expect(el('verdict')).to_contain_text('Every reference matched')
        put('previous',receipt,'check.json')
        expect(el('verification')).to_contain_text('Different')
        el('start').click()
        el('period').fill('2026-12')
        put('file0',due+'\n')
        put('file1',fixed)
        put('file2',claim)
        put('prior',receipt,'receipt.json')
        el('run').click()
        expect(el('error')).to_contain_text('original payout list changed')
        expect(el('results')).to_be_hidden()
        put('file0',due)
        el('run').click()
        expect(el('verdict')).to_contain_text('Every reference matched')
        el('clear').click()
        assert 'D1' not in page.locator('body').inner_text()
        expect(el('results')).to_be_hidden()
        expect(el('inputs')).to_be_hidden()
        fits()
        print(engine,path.name,'passed')
    assert not errors,errors
    browser.close()
