"""Local fictional payout pilot. No model-generated commands, paths or amounts."""
import json
import math
import os
import time
import urllib.request

MODEL = 'jev-1.16.0'
STORE = 'e-commerce-and-wholesale-marketplace-payout-reconciliation'
CREATOR = 'marketing-media-and-agencies-influencer-and-creator-payouts'
QUESTION = 'Check my December payouts'
ANSWER = 'For my online store. Match store orders to deposits.'
MEMO = '4827 • net settlement • card acceptance cost retained at source • ref F17'
ORDERS = {4827:18500, 6931:71200, 8142:24000}
DEPOSITS = {4827:17945, 6931:71200}
FEE = ('F17', 4827, 555)
TYPES = {'processing_fee':'Card processing cost withheld from a merchant settlement',
         'refund':'Customer refund or reversal of a purchase',
         'unknown':'The adjustment is unclear or unrelated to card processing or refunds'}

class Pause(Exception):
    pass

def check(ok):
    if not ok:
        raise Pause('Manual review required')

def probability(v):
    return type(v) in (float,int) and math.isfinite(v) and 0 <= v <= 1

def validate(data, choices):
    check(data['model'] == MODEL)
    a = data['answers']
    f, m = a['fits'], a['match']
    check(f['type']=='noul' and m['type']=='choice' and probability(f['noul']))
    probs = m['probabilities']
    check(set(probs)==set(choices) and all(map(probability,probs.values())))
    winner = m['choice']
    check(winner in choices)
    gap = probs[winner] - max(v for k,v in probs.items() if k != winner)
    usage = data['usage']
    check(type(usage['input_tokens']) is int and 0 <= usage['input_tokens'] <= 65536)
    return dict(model=MODEL,choice=winner,fit=f['noul'],p=probs[winner],gap=gap,
                tokens=usage['input_tokens'],scores=probs)

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args):
        raise Pause('Redirect refused')

def decide(task, choices, emit, ask=None):
    results=[]
    for order in (choices,dict(reversed(list(choices.items())))):
        body=dict(model=MODEL,state={'task':task},questions={
            'fits':dict(type='noul',instructions='Does at least one option directly match the described task or memo?',
                        criteria={'true':{'options':order,'rule':'A specific option matches the stated meaning.'},
                                  'false':'No option directly applies.'}),
            'match':dict(type='choice',instructions='Select the option most directly supported by the text.',criteria=order)})
        start=time.monotonic()
        if ask:
            data=ask(body)
        else:
            request=urllib.request.Request('https://api.typesafe.ai/v1/systemone',json.dumps(body).encode(),
                    {'Authorization':'Bearer '+os.environ['TYPESAFE_API_KEY'],'Content-Type':'application/json'})
            with urllib.request.build_opener(NoRedirect).open(request,timeout=12) as response:
                data=json.load(response)
        r=validate(data,order)
        r.update(ms=round(1000*(time.monotonic()-start)),order=list(order))
        emit(r)
        results.append(r)
    check(results[0]['choice']==results[1]['choice'] and
          all(r['fit']>=.8 and r['p']>=.65 and r['gap']>=.25 for r in results))
    return results[0]['choice']

def select(items,emit,ask=None):
    choices={i['id']:i['description'] for i in items}
    check(set(choices)=={STORE,CREATOR} and len(items)==2)
    return decide(QUESTION+' — '+ANSWER,choices,emit,ask)

def reconcile(kind,fee):
    rows=[]
    for sale,gross in ORDERS.items():
        paid=DEPOSITS.get(sale)
        diff=gross-(paid or 0)
        verified=(kind=='processing_fee' and fee==('F17',sale,diff) and sale==4827 and diff>0)
        status=('missing' if paid is None else 'matched' if diff==0 else
                'fee_verified' if verified else 'unresolved')
        rows.append([sale,gross,paid if paid is not None else '',diff if verified else 0,
                     'F17' if verified else '',status])
    return rows

def desktop(emit):
    kind=decide(MEMO,TYPES,emit)
    check(kind=='processing_fee')
    rows=reconcile(kind,FEE)
    check(rows[0][-1]=='fee_verified' and reconcile(kind,None)[0][-1]=='unresolved')
    return rows
