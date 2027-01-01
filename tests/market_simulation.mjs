import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const cases = JSON.parse(read('./market_scenarios.json'));
const sandbox = { window: {} };
for (const file of ['workflows.js', 'guide.js']) {
  runInNewContext(read('../site/' + file), sandbox, { filename: file });
}
const { listings, search } = sandbox.window.EvilGuide;
const ids = new Set(listings.map(item => item.id));
for (const { panel, persona, query, acceptable } of cases) {
  assert.ok(panel && persona && query && Array.isArray(acceptable), 'Invalid scenario');
  for (const id of acceptable) assert.ok(ids.has(id), 'Unknown fixture listing ID: ' + id);
}

const seed = 20270102;
const sessions = 24000;
const noiseRates = { clean: 0.65, typo: 0.20, transpose: 0.15 };
const patienceRates = { 1: 0.40, 3: 0.40, 5: 0.20 };
let state = seed;
function random() {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state / 2 ** 32;
}
const pick = list => list[Math.floor(random() * list.length)];
function draw(rates) {
  let remaining = random();
  for (const [value, probability] of Object.entries(rates)) {
    remaining -= probability;
    if (remaining < 0) return value;
  }
  throw new Error('Probability table must sum to one');
}

function perturb(query, noise) {
  if (noise === 'clean') return query;
  const domain = noise === 'typo' ? /[a-zA-Z]/ : /[a-zA-Z]{2}/;
  const positions = Array.from({ length: query.length }, (_, index) => index)
    .filter(index => domain.test(query.slice(index, index + (noise === 'typo' ? 1 : 2)))
      && (noise === 'typo' || query[index].toLowerCase() !== query[index + 1].toLowerCase()));
  if (!positions.length) return query;
  const index = pick(positions);
  if (noise === 'transpose') {
    return query.slice(0, index) + query[index + 1] + query[index] + query.slice(index + 2);
  }
  const choices = [...'abcdefghijklmnopqrstuvwxyz'].filter(char => char !== query[index].toLowerCase());
  return query.slice(0, index) + pick(choices) + query.slice(index + 1);
}

// Freeze the original county card vocabulary so the baseline stays comparable.
const originalCounty = ['County file reconciliation',
  'Compare expected deed or mortgage file counts with your download folder tally. Find missing and extra files before handoff.'];
const baselineIndex = [...listings.filter(item => item.kind === 'tool'),
  ...listings.filter(item => item.kind !== 'tool')].map(item => ({
  item, text: [item.industry, ...(item.id === 'county-files' ? originalCounty : [item.title, item.description]), item.portals].join(' ').toLowerCase(),
}));
const cache = new Map();
function compare(query) {
  if (!cache.has(query)) {
    const terms = query.trim().toLowerCase().split(/\s+/);
    const items = baselineIndex.filter(row => terms.every(term => row.text.includes(term)))
      .map(row => row.item);
    cache.set(query, { baseline: { items, recommend: false }, guided: search(query) });
  }
  return cache.get(query);
}

const counts = {};
const misses = [];
function tally(group, method, listing, acceptable, patience) {
  const result = (counts[group] ??= {})[method] ??= {
    fit: 0, noFit: 0, first: 0, top3: 0, withinBudget: 0, falseDirect: 0, anyVisible: 0,
  };
  if (acceptable.length) {
    result.fit++;
    const rank = listing.items.findIndex(item => acceptable.includes(item.id)) + 1;
    result.first += Number(rank === 1);
    result.top3 += Number(rank > 0 && rank <= 3);
    result.withinBudget += Number(rank > 0 && rank <= patience);
  } else {
    result.noFit++;
    result.falseDirect += Number(listing.recommend && listing.items.length > 0);
    result.anyVisible += Number(listing.items.length > 0);
  }
}

for (const scenario of cases) {
  const results = compare(scenario.query);
  for (const [method, listing] of Object.entries(results)) {
    tally('cleanExhaustive', method, listing, scenario.acceptable, 3);
    tally('cleanExhaustive/' + scenario.panel, method, listing, scenario.acceptable, 3);
    if (process.argv.includes('--misses') && (scenario.acceptable.length
      ? !listing.items.slice(0, 3).some(item => scenario.acceptable.includes(item.id))
      : listing.items.length > 0)) {
      misses.push({ ...scenario, method, recommend: listing.recommend,
        top3: listing.items.slice(0, 3).map(item => item.id) });
    }
  }
}

let unchangedPerturbations = 0;
for (let session = 0; session < sessions; session++) {
  const scenario = pick(cases);
  const patience = Number(draw(patienceRates));
  const noise = draw(noiseRates);
  const query = perturb(scenario.query, noise);
  if (noise !== 'clean' && query === scenario.query) unchangedPerturbations++;
  for (const [method, listing] of Object.entries(compare(query))) {
    for (const group of ['all', 'panel/' + scenario.panel, 'noise/' + noise,
      'patience/' + patience, 'noise-patience/' + noise + '/' + patience]) {
      tally(group, method, listing, scenario.acceptable, patience);
    }
  }
}

const rate = (hits, total) => total ? hits / total : null;
const results = Object.fromEntries(Object.entries(counts).map(([group, methods]) => [
  group, Object.fromEntries(Object.entries(methods).map(([method, c]) => [method, {
    ...c, rates: {
      first: rate(c.first, c.fit), top3: rate(c.top3, c.fit),
      withinBudget: rate(c.withinBudget, c.fit), falseDirect: rate(c.falseDirect, c.noFit),
      anyVisible: rate(c.anyVisible, c.noFit),
    },
  }])),
]));
console.log(JSON.stringify({
  scope: 'Synthetic paired ranking sessions. No customer or conversion measurement.',
  direct: 'An explicit recommendation. The shipped baseline only lists matches.',
  cleanExhaustiveBudget: 3,
  seed, sessions, cases: cases.length, noiseRates, patienceRates, unchangedPerturbations, results,
  ...(process.argv.includes('--misses') && { cleanMisses: misses }),
}, null, 2));
