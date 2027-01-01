'use strict';

// The browser, the static page builder and the simulation share this catalog.
(() => {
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
    id: 'county-files', industry: 'Real estate and investing', title: 'Check for missing county PDFs',
    description: 'Find missing, duplicate or unexpected PDF names in a download. You can also compare counts.',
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
const harris = {
  id: 'harris-county', industry: 'Real estate and investing', kind: 'tool', runtime: 'mac',
  title: 'Harris County filing watch',
  description: 'Check the public property index for new filings on your lots. Update one local spreadsheet and flag records that need a closer look.',
  guide: 'https://github.com/abouchard11/evil-twin/blob/main/docs/CLI.md#harris-county'
};
const listings = [...tools, harris, ...ideas];

// One starting point per goal. Link by title, never by the position in a feed.
const paths = [
  ['Dental practices','Dental','Get ready for tomorrow’s visits and follow up on claims.',
    'Verify benefits|Insurance verification','Compare two lists|dental-recheck','Track a claim|Claim status checks'],
  ['Medical and specialty clinics','Clinics','Organize referrals, authorizations and benefit checks.',
    'Check benefits|Eligibility and benefits checks','Submit a request|Prior authorization submission','Track a request|Prior auth status tracking'],
  ['Insurance agencies','Insurance','Prepare certificates, compare policies and manage renewals.',
    'Issue a certificate|Certificates of insurance (ACORD 25)','Compare a quote|Policy checking against the quote','Prepare renewals|Renewal packet preparation'],
  ['Freight and trucking','Freight','Set up carriers, check dates and collect delivery paperwork.',
    'Set up a carrier|Carrier onboarding','Compare dates|freight-expiry','Collect proof of delivery|POD and invoice collection'],
  ['Real estate and investing','Real estate','Find properties, identify owners and collect county records.',
    'Who owns this property?|Assessor parcel records','I need copies of deeds|Recorder deed and mortgage pulls','Are my files complete?|county-files'],
  ['Mortgage, title and escrow','Title & escrow','Collect documents and prepare for closing.',
    'Research title|Title search and recorder pulls','Look for liens|Lien and judgment checks','Organize closing files|Closing package download and indexing'],
  ['Legal practices','Legal','Track cases, dates and filing receipts.',
    'Check a docket|Court docket checks','Follow a case|Case status monitoring','Confirm a filing|E-filing confirmations'],
  ['Government contracting','Government bids','Find bids and organize submission requirements.',
    'Find opportunities|Bid opportunity monitoring','Get documents|Solicitation and amendment downloads','Track deadlines|Deadline and amendment tracking'],
  ['Accounting, bookkeeping and tax','Accounting','Gather statements, chase missing documents and enter expenses.',
    'Get statements|Bank and card statement downloads','Get missing records|Client document chase','Enter receipts|Expense and receipt entry'],
  ['Property management','Property management','Track repairs, vendor paperwork and owner reports.',
    'Sort repairs|Work-order portal triage','Get vendor paperwork|Vendor W-9 and COI collection','Get statements|Owner statement downloads'],
  ['HR, recruiting and staffing','Hiring & HR','Find candidates and prepare new hires.',
    'Post a job|Multi-board job posting','Find resumes|Candidate sourcing and resume downloads','Set up interviews|Interview scheduling'],
  ['E-commerce and wholesale','E-commerce','Update product listings, reconcile payouts and handle returns.',
    'Update products|Listing updates','Compare payouts|Marketplace payout reconciliation','Manage returns|Returns and chargeback submissions'],
  ['Automotive and dealerships','Automotive','Gather vehicle records and handle dealership paperwork.',
    'Check a vehicle|Title and history checks','Register a vehicle|DMV title and registration','Prepare a claim|Manufacturer warranty claims'],
  ['Veterinary and pharmacy','Vet & pharmacy','Handle pet insurance, prescription queues and reminders.',
    'Prepare a pet claim|Vet insurance claim submission','Manage refills|Prescription refill portals','Send reminders|Patient reminder messages'],
  ['Utilities, telecom and local government','Utilities & city services','Collect bills and request local records or permits.',
    'Download bills|Utility bill downloads','Apply for permits|Permit applications','Request records|Public records requests'],
  ['Education and nonprofits','Education & nonprofits','Organize grades, transcripts and funding applications.',
    'Upload grades|LMS gradebook uploads','Get transcripts|Transcript requests','Apply for grants|Grant submission portals'],
  ['Hospitality, travel and venues','Hospitality','Coordinate bookings, rates and guest requests.',
    'Update rates|Booking calendar and rate updates','Reply to guests|Guest messaging','Book events|Event and venue booking portals'],
  ['Manufacturing and field services','Manufacturing','Follow purchasing, dispatch and inspection work.',
    'Manage suppliers|Supplier and procurement portals','Assign jobs|Dispatch and work-order entry','Book inspections|Building permit and inspection portals'],
  ['Marketing, media and agencies','Marketing','Collect advertising results, client reports and reviews.',
    'Get ad reports|Ad platform reporting pulls','Download reports|Client report downloads','Check reviews|Social account and review checks'],
  ['Small office and personal admin','Office admin','Manage subscriptions, appointments and expenses.',
    'Check subscriptions|Subscription management','Schedule a visit|Appointment scheduling','Submit expenses|Expense report entry']
];

const industries = paths.map(([name,short,summary,...goals], index) => {
  const entries = listings.filter(item => item.industry === name);
  const starts = goals.map(goal => {
    const [label,key] = goal.split('|');
    const item = entries.find(i => i.title === key || i.id === key);
    if (!item) throw Error('Missing start: ' + goal);
    return {...item,label};
  });
  return {id:slug(name),name,short,summary,index,entries,starts};
});

// Only suggest handoffs where the first result can support the next job.
const links = new Map([
  [harris.title, ['county-files','Have the PDFs? Paste the list from expected-pdfs.txt and check which files are still missing.']],
  ['Recorder deed and mortgage pulls', ['county-files','Have expected PDF names or counts? Check the download for missing files, free.']],
  ['Assessor parcel records', ['Recorder deed and mortgage pulls','Need the underlying deed? Use the parcel references to request recorded documents.']],
  ['County tax-delinquent list pulls', ['Assessor parcel records','Use the parcel IDs on the list to look up owners and assessed values.']],
  ['Sheriff and tax sale lists', ['Assessor parcel records','Look up parcel details for the properties you shortlisted.']],
  ['Absentee and vacancy lists', ['Assessor parcel records','Check the assessor’s records for the properties you selected.']],
  ['Insurance verification', ['dental-recheck','Have two status exports? Compare them before tomorrow’s appointments for free.']],
  ['COI collection and verification',['freight-expiry','Already have certificate expiry and pickup dates? Flag renewals for free.']],
  ['Prior authorization submission',['Prior auth status tracking','Follow the request using its confirmation number.']],
  ['Bid opportunity monitoring',['Solicitation and amendment downloads','Collect the bid documents for opportunities you selected.']],
  ['Work-order portal triage',['Maintenance bid collection','Get quotes for repairs you decide to outsource.']],
  ['Candidate sourcing and resume downloads',['Interview scheduling','Coordinate interviews after you select candidates.']]
]);
function related(item) {
  const next = links.get(item.title);
  if (!next) return null;
  return {item:listings.find(i => i.title === next[0] || i.id === next[0]), reason:next[1]};
}

const detail = {
  'harris-county':['A saved list of subdivisions, lots and blocks in Harris County, Texas','A filing history, index extracts and a review list','The Mac checks the public index only. Review uncertain matches and obtain original PDFs separately. Nothing is ordered or charged.'],
  'Assessor parcel records':['An address or parcel number and the county','An owner and assessed-value sheet with the source record for each property','Check the parcel match and any outdated records before relying on the sheet.'],
  'County tax-delinquent list pulls':['A county and the tax year to review','A spreadsheet of delinquent properties with parcel IDs where available','Confirm the list date and check for updates before using it.'],
  'Recorder deed and mortgage pulls':['A county, parcel references or party names, and a date range','A folder of matching deed or mortgage files and an index of downloads','Approve any document fees and review uncertain matches before filing.'],
  'Comps and CMA pulls':['A subject property, search area and date range','A comparison sheet of nearby sales and listings','Decide which properties are comparable.'],
  'Insurance verification':['Authorized access and a list of visits in your own system','A review sheet with reported eligibility, benefits and unresolved fields','Check exceptions with the payer before using the results.'],
  'Carrier onboarding':['A carrier reference and the documents you require','An organized packet and a list of missing items','A person approves the carrier before any load is assigned.'],
  'county-files':['Expected PDF names and the downloaded files, or two counts per reference','A list of discrepancies to review and retry','Names and counts only. Check the document contents separately.'],
  'dental-recheck':['Anonymous references and two statuses per row','Changed, missing and unresolved statuses','This compares lists. It does not confirm coverage with a payer.'],
  'freight-expiry':['An anonymous reference, expiry date and pickup date','Dates before pickup or within 14 days, and invalid entries','This compares dates only. Confirm coverage separately.']
};
for (const item of listings) {
  const [input,output,approval] = detail[item.id] || detail[item.title] || [
    'An example of the task and the sources you’re allowed to use',
    item.description,
    'Agree on a sample result and where a person must approve changes before the build starts.'
  ];
  Object.assign(item,{input,output,approval});
}

// Match everyday language to catalog terms. No queries leave this page.
const hints = {
  'harris-county':'monitor recording recorded watchlist weekly changes subdivision parcel clerk new documents filings',
  'Assessor parcel records':'who owns owner owned by property land house address valuation appraisal APN tax roll parcel ID',
  'Recorder deed and mortgage pulls':'get copy deed mortgage recorded instruments download retrieve property records PDF land documents',
  'County tax-delinquent list pulls':'overdue unpaid taxes back taxes behind owe taxes houses find properties delinquency',
  'Sheriff and tax sale lists':'foreclosure auctions tax lien sales dates',
  'Absentee and vacancy lists':'vacant empty abandoned homes out of state landlords absentee owners',
  'GIS and parcel map downloads':'plot property lines boundaries lot zoning shape land maps',
  'Comps and CMA pulls':'similar homes comparable sales prices sold nearby market analysis',
  'MLS listing entry':'publish house property photos list homes sale realtor',
  'Property tax appeal filing':'protest valuation assessment challenge taxes',
  'Showing scheduling':'book tours visit house buyers showings',
  'Title search and recorder pulls':'chain ownership title history search',
  'county-files':'miss missing extra duplicate unexpected wrong incomplete complete completeness files filenames compare folder counts PDFs downloaded already tally received',
  'dental-recheck':'dentist changed changes compare two exports lists tomorrow patient statuses inactive lapse recheck',
  'Insurance verification':'dentist verify coverage patients benefits copay deductible check payer insurance dental',
  'Patient recall and reminders':'remind text appointments overdue dentist follow ups cleanings',
  'Eligibility and benefits checks':'doctor clinic coverage patient verify insurance',
  'Prior authorization submission':'medical request submit preapproval prior auth',
  'Prior auth status tracking':'pending approvals follow up prior authorizations',
  'freight-expiry':'insurance expiration expires expired expiring dates load pickup delivery truck compare certificate due COI',
  'Insurance expiry monitoring':'ongoing watch policy expirations expired carrier tracking alerts',
  'COI collection and verification':'collect truck insurance certificates proof carriers',
  'Carrier onboarding':'onboard new trucks setup trucking drivers DOT MC carriers',
  'POD and invoice collection':'proof delivery signed receipts missing loads',
  'Certificates of insurance (ACORD 25)':'issue create send coi insurance certificate',
  'Vendor W-9 and COI collection':'get w9 contractor vendor forms paperwork tax identification collect',
  'Work-order portal triage':'tenant repair maintenance requests broken things landlord sort tickets',
  'Client document chase':'missing paperwork follow up clients reminders tax forms',
  'Multi-board job posting':'advertise opening publish jobs hiring recruitment',
  'Marketplace payout reconciliation':'compare money deposits fees seller payments',
  'Booking calendar and rate updates':'hotel airbnb prices rooms availability',
  'Bank and card statement downloads':'monthly statements bank credit cards accountant pdf',
  'Bid opportunity monitoring':'find contracts federal tenders bids',
  'Court docket checks':'new filings docket court cases',
  'Ad platform reporting pulls':'campaign spend ads performance agency statistics',
  'Prescription refill portals':'pharmacist prescription refill requests medication',
  'Vet insurance claim submission':'veterinarian pet insurance claims dog cat',
  'LMS gradebook uploads':'teacher student grades scores class school',
  'Grant submission portals':'nonprofit apply grants applications funding'
};
const skip = new Set(('a about all already am an and any are as at automatically automate automation be been by can could do does doing done each every for from get give go have help how i if in into is it its just like look looking me my need of on or our out please show so some something that stuff the their them there these they this to want we what when where which with work would you your').split(' '));
function words(text) {
  const clean = text.toLowerCase().replace(/[’']/g,'').replace(/-(?=\d)/g,'');
  return [...new Set((clean.match(/[a-z0-9]+/g)||[])
    .filter(w => w.length > 1 && !skip.has(w))
    .map(w => w.replace(/ies$/, 'y').replace(/([^s])s$/, '$1')))];
}
const freq = new Map();
const index = listings.map(item => {
  const weights = new Map();
  for (const [field,weight] of [[item.industry,1.2],[item.description,2],[item.portals||'',3],
    [hints[item.id] || hints[item.title] || '',4],[item.title,5]]) {
    for (const w of words(field)) weights.set(w, weight);
  }
  for (const w of weights.keys()) freq.set(w,(freq.get(w)||0)+1);
  return {item,weights};
});

// Allow a single insertion, deletion, substitution or adjacent transposition.
function near(a,b) {
  if (a.length < b.length) return near(b,a);
  if (a.length - b.length > 1) return false;
  let i = 0;
  while (i < b.length && a[i] === b[i]) i++;
  if (a.length !== b.length) return a.slice(i+1) === b.slice(i);
  return a.slice(i+1) === b.slice(i+1) ||
    (a[i] === b[i+1] && a[i+1] === b[i] && a.slice(i+2) === b.slice(i+2));
}
function correct(w) {
  if (freq.has(w) || w.length < 5 || w.length > 30) return w;
  const matches = [...freq.keys()].filter(term => term.length >= 4 && near(w,term));
  return matches.length === 1 ? matches[0] : w;
}
const broad = new Set(words('real estate insurance status portal check download file record find list data entry pull request report invoice application compare document tax upload property online verify form company service pay payment account business'));
function search(query, industry='', kind='') {
  const raw = query.trim().toLowerCase().slice(0,200);
  const terms = [...new Set(words(raw).slice(0,18).map(correct))];
  const relevant = terms.filter(w=>freq.has(w));
  const has = (...keys) => keys.some(k=>terms.includes(k));
  const fileContext = /\b(folder|downloaded|received|mismatch|twice|didn.t|didnt|all (?:of )?(?:the |my )?(?:files|pdfs|deeds)|get them all)\b/.test(raw) ||
    /\bdid (?:my|the)\b.*\bdownload\b/.test(raw);
  const fileWords = has('file','download','downloaded','pdf','folder','filename','document','doc','deed','receipt');
  const unavailable = (fileWords && /\b(merge|split|repair|corrupt(ed)?|compress|convert|edit|encrypt|unlock|open|extract(ion)?|ocr|summari[zs]e|translate|page|pages|content|contents)\b/.test(raw)) ||
    /\b(into|to|out of) (?:a |an )?(?:pdf|spreadsheet|excel)\b/.test(raw) && has('pdf') ||
    has('form') && has('mortgage','deed') || has('photo','image') && has('erase','remove','background');
  if (unavailable) return {items:[], recommend:false};
  const fileCheck = fileWords && (fileContext ||
    has('miss','missing','duplicate','extra','complete','completeness','incomplete','count','tally','unexpected','reconciliation') ||
    (has('compare','match','against','wrong') && has('file','filename','name','folder','download')));
  const ownership = !has('absentee','vacant','empty','vacancy') && has('own','owner','ownership','owned') && has('who','parcel','land','house','address','property','home');
  const countyWatch = /\bharris\b/.test(raw) && !fileCheck && !ownership &&
    (has('filing','recording','watchlist','index') || has('property','parcel','deed','lot','record','mortgage') &&
      has('monitor','watch','new','record','weekly','recorded','track')) &&
    !has('copy','download','pdf','tax','court','permit','criminal','marriage','probate');
  const ranked = [];
  for (const {item,weights} of index) {
    if (industry && industry !== item.industry || kind && kind !== item.kind) continue;
    if (!raw) { ranked.push({item,score:0}); continue; }
    let score = 0, hits = 0, strong = 0;
    const exact = item.title.toLowerCase() === raw;
    if (item === harris && !exact && !countyWatch && raw !== 'harris county' && raw !== 'harris') continue;
    for (const term of relevant) {
      const strength = weights.get(term);
      if (!strength) continue;
      const weight = 1 + Math.log(listings.length / freq.get(term));
      score += strength * weight * (broad.has(term) ? 0.55 : 1);
      hits++;
      if (strength >= 3 && !broad.has(term)) strong++;
    }
    if (exact) score += 200;
    if (item === harris && countyWatch) { score += 90; hits = Math.max(hits,2); strong = 1; }
    if (fileCheck && item.id === 'county-files') score += 90;
    if (ownership && item.title === 'Assessor parcel records') score += 90;
    if ((has('deed') || (has('mortgage') && has('recorder','county','recorded','record'))) && !fileCheck && item.title === 'Recorder deed and mortgage pulls') score += 26;
    if (item.id === 'county-files' && !fileCheck && !exact && !has('filename','folder','reconciliation')) continue;
    if (fileCheck && item.id === 'county-files') { hits = Math.max(2,hits); strong = 1; }
    if (item.id === 'dental-recheck' && !exact && !has('compare','change','changed','tomorrow','export','recheck','inactive','two','next','lapse')) continue;
    if (item.id === 'freight-expiry' && !exact && !has('expiry','expire','expired','expiration','pickup','expiring','date')) continue;
    if (!exact && (!hits || (terms.length >= 3 && hits < 2 && strong === 0) || (hits === 1 && terms.length > 4))) continue;
    ranked.push({item,score,hits,strong,exact});
  }
  ranked.sort((a,b)=>b.score-a.score);
  const [first, second] = ranked;
  const vague = !fileCheck && (terms.every(term=>broad.has(term)) ||
    raw==='harris' || raw==='harris county' ||
    (has('return') && has('tax')) ||
    (terms.length>1 && relevant.length===1 && terms.length>relevant.length) ||
    (has('deed') && has('right','correct','valid','legal')));
  const recommend = !vague && Boolean(raw && first && (first.exact || (
    first.strong && first.hits >= terms.length * 0.45 &&
    (!second || first.score > second.score * 1.22) && first.score >= 14
  )));
  const items = ranked.filter(row=>row.score >= first.score*0.18).map(row=>row.item);
  return {items,recommend};
}
window.EvilGuide = {listings,industries,search,related};
})();
