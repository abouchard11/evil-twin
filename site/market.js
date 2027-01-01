'use strict';

const byId = id => document.getElementById(id);
const groups = window.EVILTWIN_WORKFLOWS;
const slug = text => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const ideas = groups.flatMap(({c, w}) => w.map(([title, description, portals]) => ({
  id: slug(c + '-' + title), industry: c, title, description, portals, kind: 'idea'
})));

function isoDay(value) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return NaN;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(value) ? time : NaN;
}

const tools = [
  {
    id: 'freight-expiry', industry: 'Freight and trucking', title: 'Carrier expiry watchlist',
    description: 'Compare insurance expiry dates with planned pickup dates. Flag earlier dates and renewals within 14 days for review.',
    instructions: 'One line per carrier. Enter reference, expiry, pickup (YYYY-MM-DD).',
    sample: 'TR-01,2027-01-05,2027-01-08\nTR-02,2027-01-15,2027-01-08\nTR-03,2027-04-30,2027-01-08',
    extra: 'TR-04,2028-02-29,2028-02-15\nTR-05,2027-02-29,2027-02-15\nTR-06,2027-05-15,2027-04-30',
    expected: 'review review clear review review clear'.split(' '),
    check([expiry, pickup]) {
      const days = (isoDay(expiry) - isoDay(pickup)) / 86400000;
      if (!Number.isFinite(days)) return 'Invalid date';
      if (days < 0) return 'Expiry before pickup';
      if (days <= 14) return 'Expiry within ' + days + ' days of pickup';
    }
  },
  {
    id: 'dental-recheck', industry: 'Dental practices', title: 'Next-day re-check queue',
    description: 'Compare two eligibility status exports by appointment reference. Surface changes, missing checks and unresolved statuses.',
    instructions: 'Enter reference, previous status, latest status. Use active, inactive or unknown. Leave missing statuses blank.',
    sample: 'A01,active,active\nA02,active,inactive\nA03,active,\nA04,unknown,active',
    extra: 'A05,inactive,inactive\nA06,unknown,unknown',
    expected: 'clear review review review review review'.split(' '),
    check([before, after]) {
      if (!before || !after) return 'Missing check';
      if (![before, after].every(v => ['active','inactive','unknown'].includes(v))) return 'Invalid status';
      if (before !== after) return before + ' → ' + after;
      if (after !== 'active') return 'Still ' + after;
    }
  },
  {
    id: 'county-files', industry: 'Real estate and investing', title: 'County file reconciliation',
    description: 'Compare expected deed or mortgage file counts with your download folder tally. Find missing and extra files before handoff.',
    instructions: 'Enter reference, expected count, downloaded count. Use whole numbers from 0 to 999999.',
    sample: 'REC-01,3,2\nREC-02,1,2\nREC-03,4,4',
    extra: 'REC-04,0,0\nREC-05,1,-1\nREC-06,2,',
    expected: 'review review clear clear review review'.split(' '),
    check(values) {
      if (!values.every(v => /^\d{1,6}$/.test(v))) return 'Invalid count';
      const delta = Number(values[1]) - Number(values[0]);
      if (delta) return delta > 0 ? delta + ' extra' : -delta + ' missing';
    }
  }
].map(tool => ({...tool, kind: 'tool'}));
const listings = [...tools, ...ideas];
const dialog = document.querySelector('dialog');
let current;
let limit = 12;

for (const group of groups) byId('industry').add(new Option(group.c, group.c));

function render() {
  const terms = byId('search').value.trim().toLowerCase().split(/\s+/);
  const industry = byId('industry').value;
  const kind = byId('kind').value;
  const matches = listings.filter(item =>
    (!industry || industry === item.industry) && (!kind || kind === item.kind) &&
    terms.every(term => [item.industry,item.title,item.description,item.portals].join(' ').toLowerCase().includes(term)));
  byId('status').textContent = matches.length
    ? 'Showing ' + Math.min(limit, matches.length) + ' of ' + matches.length + ' listings'
    : 'No matches. Try a portal name or clear filters.';
  byId('more').hidden = matches.length <= limit;
  byId('cards').replaceChildren(...matches.slice(0,limit).map(item => {
    const card = document.createElement('button');
    card.className = item.kind;
    const tool = item.kind === 'tool';
    for (const [tag, text] of [['small',item.industry], ['strong',item.title],
      ['span',tool ? item.description : 'Proposed scope · ' + item.description], ['b',tool ? 'Free · Try local tool →' : 'Custom · Scope a build →']]) {
      const element = document.createElement(tag);
      element.textContent = text;
      card.append(element);
    }
    card.onclick = () => { location.hash = item.id; };
    return card;
  }));
}
for (const input of document.querySelectorAll('.filters > *')) {
  input.oninput = () => { limit = 12; render(); };
}
byId('reset').onclick = () => {
  for (const input of document.querySelectorAll('.filters > *')) input.value = '';
  limit = 12;
  render();
};
byId('more').onclick = () => { limit += 12; render(); };

function download(id, text) {
  byId(id).href = 'data:text/plain;charset=utf-8,' + encodeURIComponent(text);
}

function clearReview() {
  byId('result').textContent = '';
  byId('save').hidden = true;
  byId('save').removeAttribute('href');
}
byId('rows').oninput = clearReview;
byId('sample').onclick = () => {
  clearReview();
  byId('rows').value = current.sample;
};
function review(tool, input) {
  if (input.length > 100000) return null;
  const lines = input.split('\n');
  if (lines.length > 1000 || !input.trim()) {
    return null;
  }
  const seen = new Set();
  const report = [];
  let flagged = 0;
  lines.forEach((line, i) => {
    if (!line.trim()) return;
    const [ref,...values] = line.split(',').map(v => v.trim());
    let issue;
    if (!/^[a-z0-9_-]{1,40}$/i.test(ref) || values.length !== 2) {
      issue = 'Use a short reference (letters, digits, - or _) and two comma-separated fields';
    } else if (seen.has(ref)) {
      issue = 'Duplicate reference';
    } else {
      seen.add(ref);
      issue = tool.check(values.map(v => v.toLowerCase()));
    }
    if (issue) flagged++;
    report.push('Line ' + (i+1) + ' · ' + ref.slice(0,40) + ' · ' + (issue || 'No flag'));
  });
  return flagged + ' of ' + report.length + ' need review\n' + report.join('\n');
}

byId('run').onclick = () => {
  clearReview();
  const summary = review(current, byId('rows').value);
  byId('result').textContent = summary || 'Enter 1 to 1,000 lines, up to 100,000 characters.';
  if (!summary) return;
  download('save', current.title + '\nLocal comparison only. Verify against original records.\n' + summary);
  byId('save').hidden = false;
};

// These expected decisions are fixed independently of the batch checker.
function fixture(tool) {
  return (tool.sample + '\n' + tool.extra).split('\n').map((line, index) => ({
    input: line, reference: line.split(',')[0], expected: tool.expected[index]
  }));
}

byId('decisions').oninput = () => { byId('score').textContent = ''; };
byId('compare').onclick = () => {
  if (byId('decisions').value.length > 1200) {
    byId('score').textContent = 'Use six decisions, up to 1,200 characters.';
    return;
  }
  const cases = fixture(current);
  const received = new Map();
  const errors = [];
  for (const row of byId('decisions').value.trim().split('\n')) {
    const [ref, decision, ...extra] = row.split(',').map(value => value.trim());
    if (extra.length || !cases.some(test => test.reference === ref) ||
        received.has(ref) || !['review','clear'].includes(decision)) {
      errors.push('Invalid, duplicate or unknown row · ' + row.slice(0,60));
      continue;
    }
    received.set(ref, decision);
  }
  for (const test of cases) {
    if (received.get(test.reference) !== test.expected) {
      errors.push(test.reference + ' · expected ' + test.expected + ', got ' +
        (received.get(test.reference) || 'no decision'));
    }
  }
  byId('score').textContent = errors.length ? errors.join('\n')
    : 'All six sample decisions match. This checks fictional results only.';
};

function draft() {
  const offer = byId('role').value === 'offer';
  byId('buyer').hidden = offer;
  const cases = byId('cases'), minutes = byId('minutes');
  const valid = [cases,minutes].every(el => el.value && el.validity.valid);
  const workload = valid ? cases.value + ' cases/week × ' + minutes.value + ' min = ' +
    (cases.valueAsNumber * minutes.valueAsNumber / 60).toFixed(1) + ' hours/week of current work' : '';
  byId('load').textContent = workload || 'Enter positive whole numbers up to 100,000 cases and 1,440 minutes.';
  const guidance = offer ? 'Describe your approach, test evidence, limitations and maintenance plan.'
    : 'Describe the input, expected output and where a person must approve the work.';
  byId('guidance').textContent = guidance;
  const subject = (offer ? 'Builder offer' : 'Build request') + ' — ' + current.title;
  const acceptance = current.kind === 'tool'
    ? 'Example test (fictional)\n' + current.sample + '\nExpected review\n' + review(current, current.sample)
    : 'Before a pilot, agree on one normal case, one exception and one case that must stop for human review. Compare each result with a manual check.';
  const body = [subject, current.industry, 'Listing ID ' + current.id,
    offer ? '' : workload, byId('notes').value.trim() || '[' + guidance + ']', acceptance].filter(Boolean).join('\n');
  download('brief', body);
  byId('email').href = 'mailto:alex@midnightdev.dev?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
}
for (const id of ['cases','minutes']) byId(id).oninput = draft;
const notesByRole = new Map();
byId('notes').oninput = () => {
  notesByRole.set(byId('role').value, byId('notes').value);
  draft();
};
byId('role').oninput = () => {
  byId('notes').value = notesByRole.get(byId('role').value) || '';
  draft();
};

function route() {
  notesByRole.clear();
  current = listings.find(item => item.id === location.hash.slice(1));
  clearReview();
  byId('challenge').open = false;
  byId('score').textContent = byId('decisions').value = '';
  byId('rows').value = byId('notes').value = '';
  byId('brief').removeAttribute('href');
  byId('email').removeAttribute('href');
  if (!current) return dialog.close();
  const tool = current.kind === 'tool';
  byId('local').hidden = !tool;
  byId('custom').hidden = tool;
  byId('category').textContent = current.industry;
  byId('title').textContent = current.title;
  byId('description').textContent = (tool ? '' : 'Proposed scope · ') + current.description;
  byId('portals').textContent = 'Example portals · ' + (current.portals || 'To discuss');
  byId('instructions').textContent = current.instructions || '';
  if (tool) {
    byId('sample').click();
    byId('fixture').download = current.id + '-v1.json';
    download('fixture', JSON.stringify({listing: current.id, version: 1, cases: fixture(current)}, null, 2));
  }
  byId('role').value = 'request';
  for (const id of ['cases','minutes']) byId(id).value = byId(id).defaultValue;
  draft();
  dialog.showModal();
  dialog.scrollTop = 0;
}
function closeListing() {
  history.replaceState(null, '', location.pathname + location.search);
  route();
}
byId('close').onclick = closeListing;
dialog.oncancel = event => { event.preventDefault(); closeListing(); };
window.onhashchange = route;
render();
route();
