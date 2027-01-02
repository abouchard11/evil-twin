"""Local scripted marketplace and native Mac trial. Explicit opt-in to four model requests."""
import argparse
import csv
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'scripts'))
import jev_payout as j  # noqa: E402

def verify(d,physical):
    record,=(d/'runs').glob('*.json')
    run=json.loads(record.read_text())
    proof=json.loads((d/'verified.json').read_text())
    market=json.loads((d/'market.json').read_text())
    assert run['ok'] and proof['run']==run['id'] and len(run['steps'])==3
    assert market['approved']==j.STORE
    for decisions, expected in [(market['decisions'],j.STORE),(proof['decisions'],'processing_fee')]:
        assert len(decisions)==2 and decisions[0]['order']==decisions[1]['order'][::-1]
        assert all(x['model']==j.MODEL and x['choice']==expected and x['fit']>=.8 and
                   x['p']>=.65 and x['gap']>=.25 for x in decisions)
    events=(d/'events').read_text()
    trace=(d/'trace').read_text()
    code,=re.findall(r'code (\d{6}) displays',events)
    assert re.findall(r'action (.*)',events)==['Select 4827','Export '+code]
    assert trace.index('rejected stale target')<trace.index('press Select 4827 result=0')
    assert trace.count('OCR=1 AX=0')>=3 and not (d/'failed').exists()
    if physical:
        ids=re.findall(r'scene \[([^\]]+)\]',trace)
        assert ',' in ids[0] and ',' not in ids[-1]
        assert trace.rindex('scene ')<trace.index('candidate Export '+code)
        assert re.search('code '+code+r' displays \[\d+\]',events)
    with (d/'payouts.csv').open() as f:
        assert list(csv.reader(f))==[
          ['id','gross_cents','paid_cents','fee_cents','source','status','code'],
          ['4827','18500','17945','555','F17','fee_verified',code],
          ['6931','71200','71200','0','','matched',code],
          ['8142','24000','','0','','missing',code]]
    assert j.reconcile('processing_fee',None)[0][-1]=='unresolved'
    return {'run':run['id'],'code':code}

def mac(d,physical):
    recipe={'name':'salestrial','target':{},'steps':[
        {'guarded_press':{'label':'Select 4827','seconds':25}},
        {'jev_payout_demo':{}},
        {'guarded_press':{'label':'Export','six_digit_suffix':True,'seconds':240 if physical else 25}}]}
    (d/'recipe.json').write_text(json.dumps(recipe))
    with (d/'events').open('w') as events,(d/'trace').open('w') as trace:
        clean={k:v for k,v in os.environ.items() if k!='TYPESAFE_API_KEY'}
        app=subprocess.Popen([d/'SalesTrial',d,'--payout']+([] if physical else ['--simulate']),stdout=events,env=clean)
        try:
            for _ in range(100):
                if (d/'wid').exists():
                    break
                time.sleep(.1)
            subprocess.run([ROOT/'bin/eviltwin','run',d/'recipe.json','--pid',str(app.pid),
               '--window-id',(d/'wid').read_text()],env=dict(os.environ,EVILTWIN_STATE=str(d),
               EVILTWIN_PAYOUT_TRIAL=str(d)),stdout=trace,check=True)
            time.sleep(2)
        finally:
            (d/'stop').touch()
            app.wait(timeout=10)
    return verify(d,physical)

def run(d,physical):
    d.mkdir(mode=0o700,parents=True)
    subprocess.run(['swiftc',ROOT/'demo/SalesTrial.swift','-o',d/'SalesTrial'],check=True)
    receipts=[]
    def choose(items):
        j.check(not receipts)
        result=j.select(items,receipts.append)
        j.check(result==j.STORE)
        return result
    def approve(choice):
        j.check(choice==j.STORE and len(receipts)==2 and all(x['choice']==choice for x in receipts))
        with (d/'market.json').open('x') as f:
            json.dump({'approved':choice,'operator':'scripted local trial','decisions':receipts},f)
    with sync_playwright() as pw:
        b=pw.chromium.launch(env={k:v for k,v in os.environ.items() if k!='TYPESAFE_API_KEY'})
        page=b.new_page(viewport={'width':920,'height':570})
        page.route('http**/*',lambda route:route.abort())
        page.expose_function('choose',choose)
        page.expose_function('approve',approve)
        page.goto((ROOT/'demo/payout.html').as_uri())
        def shot(name):
            page.screenshot(path=d/(name+'.png'))
        page.fill('#query',j.QUESTION)
        shot('01')
        page.click('#search')
        shot('02')
        page.click('#store')
        page.wait_for_selector('#run',timeout=30000)
        shot('03')
        page.click('#run')
        j.check((d/'market.json').exists())
        result=mac(d,physical)
        page.evaluate('data=>finish(data)',result)
        shot('04')
        b.close()
        print(result)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder',type=Path)
    parser.add_argument('--physical',action='store_true')
    parser.add_argument('--verify-only',action='store_true')
    parser.add_argument('--live-jev',action='store_true')
    a=parser.parse_args()
    if a.verify_only:
        print(verify(a.folder, a.physical))
    elif a.live_jev and os.getenv('TYPESAFE_API_KEY'):
        run(a.folder.resolve(), a.physical)
    else:
        parser.error('Set TYPESAFE_API_KEY and pass --live-jev for four billable calls')
