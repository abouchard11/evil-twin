// Explicit, billable offline evaluation. No user input, tracking, or live site dependency.
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const read = name => readFileSync(new URL('../'+name, import.meta.url),'utf8');
const env = {window:{}};
for (const file of ['workflows','guide']) runInNewContext(read('site/'+file+'.js'),env);
const {listings,search} = env.window.EvilGuide;
const tests = JSON.parse(read('tests/market_scenarios.json'));
const model = 'jev-1.16.0';
const rate = 0.042 / 1_000_000;
const cap = 2;
const live = process.argv.includes('--live');
if (live && !process.env.TYPESAFE_API_KEY) throw Error('Set TYPESAFE_API_KEY for the billable test.');
const probability = p => Number.isFinite(p) && p >= 0 && p <= 1;
const counters = {requests:0,input:0,output:0};
const elapsed = [];
async function ask(query, candidates) {
  const choices = Object.fromEntries(candidates.map(i=>[i.id,i.description]));
  const request = {model, state:{task:query}, questions:{
    fits:{type:'noul',instructions:'Does at least one of these services address the specific outcome requested in task?',
      criteria:{true:{services:choices,rule:'One service directly meets the stated need.'},
        false:'The task is unspecified, unrelated, or needs a different capability. Sharing an industry or a file type is insufficient.'}},
    match:{type:'choice',instructions:'Which service most directly addresses task? Match the expected output and the starting material.',criteria:choices}
  }};
  // At most two normal-context calls per fixed scenario, no automatic retries.
  if ((counters.requests+1)*65536*rate > cap) throw Error('Budget exhausted');
  counters.requests++;
  if (!live) return null;
  const started=performance.now();
  const response=await fetch('https://api.typesafe.ai/v1/systemone',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+process.env.TYPESAFE_API_KEY},
    body:JSON.stringify(request)
  });
  elapsed.push(Math.round(performance.now()-started));
  if (!response.ok) throw Error('TypeSafe HTTP '+response.status);
  const data=await response.json();
  assert.equal(data.model,model);
  const {fits,match}=data.answers;
  assert(fits.type==='noul' && probability(fits.noul));
  assert(match.type==='choice' && Object.hasOwn(choices,match.choice));
  const scores=Object.keys(choices).map(k=>match.probabilities[k]);
  assert(scores.every(probability));
  assert(Number.isInteger(data.usage.input_tokens));
  counters.input+=data.usage.input_tokens;
  counters.output+=data.usage.output_tokens || 0;
  const [first,second]=scores.sort((a,b)=>b-a);
  assert.equal(first,match.probabilities[match.choice]);
  return {id:match.choice, fit:fits.noul, p:first, gap:first-second};
}
const results=[];
for (const test of tests.slice(0,process.argv.includes('--smoke') ? 1 : tests.length)) {
  const {items,recommend}=search(test.query);
  // Identical candidate set across both passes, broad fallback if fewer than two.
  const candidates=[...new Set([...items.slice(0,5),...listings.slice(0,3)])].slice(0,5);
  const a=await ask(test.query,candidates);
  const b=await ask(test.query,[...candidates].reverse());
  if (!live) continue;
  const confident = result=>result.fit>=0.8 && result.p>=0.65 && result.gap>=0.25;
  const pick = a.id===b.id && confident(a) && confident(b) ? a.id : null;
  results.push({local:recommend?items[0].id:null,expected:test.acceptable,pick,a,b});
  await new Promise(resolve=>setTimeout(resolve,180));
}
function tally(key) {
  const chosen=results.filter(r=>r[key]);
  return {correct:chosen.filter(r=>r.expected.includes(r[key])).length,
    wrong:chosen.filter(r=>!r.expected.includes(r[key])).length,
    noFitRecommended:chosen.filter(r=>!r.expected.length).length,
    abstained:results.length-chosen.length};
}
elapsed.sort((a,b)=>a-b);
console.log(JSON.stringify({live,model,counters,maximumUSD:counters.requests*65536*rate,
  estimatedUSD:counters.input*rate,medianMs:elapsed[Math.floor(elapsed.length/2)],
  local:tally('local'),jev:tally('pick'),orderDisagreements:results.filter(r=>r.a.id!==r.b.id).length,results},null,2));
