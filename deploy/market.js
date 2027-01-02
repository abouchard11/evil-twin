'use strict';

const byId = id => document.getElementById(id);
const views = byId('views');
if (views) {
  byId('initialPage').remove();
  views.replaceWith(views.content);
}
const {industries, listings, search, related} = window.EvilGuide;
let current;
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

// Real landing URLs in production. The same catalog also runs directly from disk.
const home = new URL(document.querySelector('a.marketLink').href);
const disk = home.protocol === 'file:';
const itemById = new Map(listings.map(item=>[item.id,item]));
const groupByName = new Map(industries.map(group=>[group.name,group]));
const element = (type, text='', className='') => {
  const node = document.createElement(type);
  node.className = className;
  node.textContent = text;
  return node;
};
function href(id) {
  if (!id) return home.href;
  if (disk || ['plan','other'].includes(id)) return home.href+'#'+id;
  return new URL('market/'+id+'.html',home).href;
}
function link(id,text,style) {
  const a = element('a',text,style);
  a.href = href(id);
  a.dataset.id = id;
  return a;
}
for (const a of document.querySelectorAll('a[href]')) {
  a.href = a.hasAttribute('data-id') ? href(a.dataset.id) : a.href;
}
const currentId = () => location.hash.slice(1) || location.pathname.match(/\/market\/([a-z0-9-]+)\.html$/)?.[1] || '';
const viewState = new Map();
let sequence = 0;
let view = 0;
let group, limit, showAll, expanded, disposeFiles;
const query = byId('search');
const filter = byId('industry');
const kind = byId('kind');
const defaultTitle = 'Workflow marketplace · Evil Twin';
const price = 'Custom Mac build · $1,500 pilot';
const cost = item => item.runtime==='mac' ? 'Free Mac tool' : item.kind==='tool' ? 'Free browser tool' : price;
const studio = 'Studio reviews your request first. The $1,500 pilot covers one workflow on a Mac for 30 days, subject to feasibility and permission.';
const deeds = listings.find(i=>i.title==='Recorder deed and mortgage pulls');
let requestCount = '';
function offerRecovery(count) {
  byId('recovery').hidden = !count;
  const button=byId('missingPlan');
  if (!count) { button.onclick=null; return; }
  const amount=count+' missing PDF'+(count===1?'':'s');
  button.textContent='Plan a request for '+amount+' →';
  button.onclick=()=>{
    requestCount=amount;
    if (!plan.includes(deeds.id)) plan.push(deeds.id);
    dismissed.delete(deeds.id);
    removed=null;
    savePlan();
    navigate('plan');
  };
}
const storageKey = 'evil-twin.plan.v1';
let plan = [];
let persisted = true;
try {
  const stored = JSON.parse(localStorage.getItem(storageKey) || '[]');
  if (Array.isArray(stored)) plan = [...new Set(stored.filter(id=>itemById.has(id)))];
} catch { persisted=false; }
let removed;
const dismissed = new Set();
function updatePlan() {
  byId('count').textContent = plan.length;
  byId('storage').textContent = persisted
    ? 'This browser remembers only the jobs you add. Remove any step to change your plan.'
    : 'Storage is unavailable. Download the plan to keep it after leaving this page.';
}
function savePlan() {
  try {
    if (plan.length) localStorage.setItem(storageKey,JSON.stringify(plan));
    else localStorage.removeItem(storageKey);
  } catch { persisted=false; }
  updatePlan();
}
updatePlan();

const glyphs = [
  'M12 5C3-1 2 7 5 12S6 22 8 21S9 14 12 14S14 20 16 21S17 17 19 12S21-1 12 5ZM12 5L15 7',
  'M9 3H15V9H21V15H15V21H9V15H3V9H9Z',
  'M12 2L21 6V12Q21 18 12 22Q3 18 3 12V6ZM8 12L11 15L16 9',
  'M2 17V5H15V17H9M15 9H19L22 13V17H20M15 17H16M2 17H4M8 17A2 2 0 1 1 4 17A2 2 0 1 1 8 17M20 17A2 2 0 1 1 16 17A2 2 0 1 1 20 17',
  'M2 11L12 3L22 11M5 9V21H19V9M10 21V14H14V21',
  'M3 21H21M5 18V10M12 18V10M19 18V10M2 7L12 2L22 7Z',
  'M3 7L21 4M12 3V20M7 21H17M5 7L2 14Q5 17 8 14ZM19 5L16 12Q19 15 22 12Z',
  'M5 4H19V21H5ZM9 8H15M9 12H15M9 16H12',
  'M4 2H20V22H4ZM8 6H16M8 11H9M15 11H16M8 16H9M15 16H16',
  'M4 21V3H15V21M15 10H21V21ZM8 7H11M8 12H11M8 17H11M2 21H22',
  'M4 21V18Q4 13 10 13T16 18V21M14 7A4 4 0 1 1 6 7A4 4 0 1 1 14 7M18 5Q23 8 18 11M19 14Q22 15 22 20',
  'M4 8H20L22 21H2ZM8 10V7A4 4 0 0 1 16 7V10',
  'M2 17V12L5 6H19L22 12V17ZM3 11H21M6 14H7M17 14H18M5 17V20M19 17V20',
  'M2 12H7L10 4L14 20L17 12H22',
  'M14 2L4 14H11L10 22L20 10H13Z',
  'M2 8L12 3L22 8L12 13ZM6 11V17Q12 21 18 17V11M22 8V15',
  'M2 18H22M4 15A8 8 0 0 1 20 15ZM12 7V4',
  'M3 21V5H7V13L14 8V13L21 8V21ZM7 17H8M12 17H13M17 17H18',
  'M3 10H8L20 4V20L8 14H3ZM6 14L8 21H12L10 15',
  'M3 7H21V21H3ZM8 7V3H16V7M3 12H21M11 11V14H13V11Z'
];
function symbol(i) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  const path = document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d',glyphs[i]);
  svg.append(path);
  return svg;
}
const order = [4,0,3,9,8,11,1,2,5,6,7,10,12,13,14,15,16,17,18,19];
for (const g of [...industries].sort((a,b)=>a.name.localeCompare(b.name))) {
  filter.add(new Option(g.name,g.name));
}
function industryCards() {
  byId('expand').textContent = expanded ? 'Show fewer ↑' : 'All 20 industries ↓';
  byId('expand').setAttribute('aria-expanded',expanded);
  byId('industries').replaceChildren(...order.slice(0,expanded ? 20 : 6).map(i=>{
    const g=industries[i];
    const a=link(g.id,'','industry c'+i);
    const art=element('span','','stack');
    art.append(symbol(i));
    const caption=element('span');
    caption.append(element('strong',g.short),element('span',g.entries.length+' workflows'));
    a.append(art,caption,element('b','→'));
    return a;
  }));
}
function row(item, label) {
  const g=groupByName.get(item.industry);
  const a=link(item.id,'','row c'+g.index);
  const text=element('span');
  text.append(element('small',g.short),element('strong',label || item.title));
  const action=element('span',cost(item),'cost');
  a.append(symbol(g.index),text,action,element('b','→'));
  return a;
}
function showGoals() {
  const top=byId('industryTop');
  top.className='c'+group.index;
  top.replaceChildren(link('','← All industries','quiet'),element('h1',group.short),element('p',group.summary,'lead'));
  const choices=element('div','','grid');
  for (const start of group.starts) {
    const a=link(start.id,'','tile c'+group.index);
    a.append(element('small',cost(start)),element('strong',start.label),
      element('p',start.description),element('b',start.kind==='tool'?'Try it free →':'See the project →'));
    choices.append(a);
  }
  byId('goals').replaceChildren(element('h2','What do you need?'),choices,element('h2','All '+group.short.toLowerCase()+' workflows'));
}

function render() {
  const raw = query.value.trim();
  const browsing = Boolean(raw || showAll || kind.value || filter.value);
  byId('home').hidden = browsing;
  byId('results').hidden = !browsing;
  byId('examples').hidden = Boolean(group || browsing);
  byId('goals').hidden = !group || Boolean(raw || kind.value);
  if (!browsing) return industryCards();
  const {items,recommend} = search(raw,filter.value,kind.value);
  const sector=!filter.value && industries.find(g=>[g.short,g.name].some(name=>name.toLowerCase()===raw.toLowerCase()));
  byId('widen').hidden = !(filter.value && raw);
  byId('status').textContent = !items.length ? 'No close match' :
    (recommend ? 'One suggested start · ' : '') + items.length + (items.length===1?' result':' results');
  const answer = byId('answer');
  answer.replaceChildren();
  if (sector) {
    answer.append(link(sector.id,'Explore '+sector.name+' →','tile c'+sector.index));
  } else if (recommend) {
    const first=items[0];
    const a = row(first);
    a.classList.add('suggested');
    a.children[1].append(element('p',first.description));
    answer.append(a);
  } else if (raw && !items.length) {
    answer.append(element('h2','Let’s narrow it down'),element('p','Try the document or job name, like “deed” or “appointment scheduling”. You can also describe a new job for review.'));
  } else if (raw && items.length) {
    answer.append(element('p','These might fit. Which result do you need?'));
  }
  byId('cards').replaceChildren(...items.slice(recommend && !sector ? 1 : 0,limit).map(item=>row(item)));
  byId('more').hidden = items.length <= limit;
}
function refresh() { limit=8; render(); }
query.oninput = kind.oninput = refresh;
function submitSearch() {
  const {items,recommend}=search(query.value,filter.value,kind.value);
  if (recommend) return navigate(items[0].id);
  if (!query.value.trim()) showAll=true;
  refresh();
  byId('results').scrollIntoView({block:'start'});
  (byId('answer').querySelector('a') || byId('cards').querySelector('a') || byId('reset')).focus({preventScroll:true});
}
query.onkeydown = event=>{
  if (event.key==='Enter' && !event.isComposing) {
    event.preventDefault();
    submitSearch();
  }
};
byId('find').onclick = submitSearch;
byId('expand').onclick=()=>{expanded=!expanded;industryCards();};
byId('catalog').onclick=()=>{ showAll=true;submitSearch(); };
byId('more').onclick=()=>{
  const position=byId('cards').children.length;
  limit+=12;
  render();
  byId('cards').children[position]?.focus();
};
for (const button of byId('examples').querySelectorAll('button')) {
  button.onclick=()=>{query.value=button.textContent;submitSearch();};
}
filter.onchange = () => changeIndustry(filter.value);
byId('widen').onclick=()=>changeIndustry('');
function changeIndustry(name) {
  const id = groupByName.get(name)?.id || '';
  navigate(id,{raw:query.value,mode:kind.value,showAll:true});
}
byId('reset').onclick=()=> {
  query.value=kind.value='';
  filter.value=group?.name || '';
  showAll=false;
  refresh();
  query.focus();
};

function updateStep() {
  const saved=plan.includes(current.id);
  byId('add').textContent=saved?'Review my plan →':'Add to my plan';
  byId('reviewPlan').hidden=saved || !plan.length;
}
byId('add').onclick=()=>{
  if (plan.includes(current.id)) return navigate('plan');
  plan.push(current.id);
  dismissed.delete(current.id);
  removed=null;
  savePlan();
  updateStep();
  byId('notice').textContent=current.title+' added to your plan.';
  if (current.kind==='idea') navigate('plan');
};
function watchCommand() {
  const mode=byId('watchMode').value;
  const own=mode==='own';
  const folder=own?'~/Harris':'~/Harris-demo';
  byId('template').hidden=!own;
  byId('watchInstructions').textContent=own ?
    'Save watchlist.csv in a Harris folder in your home directory. Give each lot a unique label, subdivision and lot number. Add block and section if known. Use this command again to update filings.csv.' :
    mode==='demo' ? 'Start with a new Harris-demo folder. The sample looks up public records from June 2025.' :
    'Check the same dates again. The tool reuses your list and updates the spreadsheet without adding the same filing twice.';
  byId('watchCommand').textContent='.venv/bin/python bin/eviltwin harris --workspace '+folder+
    (mode==='demo'?' --demo':'')+' && open '+folder+'/report.html';
  byId('copyCommand').textContent='Copy command';
}
byId('watchMode').onchange=watchCommand;
byId('copyCommand').onclick=()=>copyText('watchCommand','copyCommand');
download('template','label,subdivision,lot,block,section\r\n');

function showListing(item) {
  const g=groupByName.get(item.industry);
  const tool=item.kind==='tool';
  const mac=item.runtime==='mac';
  const files=item.id==='county-files';
  offerRecovery(0);
  byId('listing').className='c'+g.index;
  byId('category').replaceWith(Object.assign(link(g.id,g.short),{id:'category'}));
  byId('availability').textContent=mac?'Free Mac tool · Harris County, Texas':tool?'Free · Runs in this browser':price;
  byId('title').textContent=item.title;
  byId('description').textContent=mac ? item.description : tool ? item.approval : 'Proposed workflow · '+item.description;
  byId('closeoutLink').hidden=item.title!=='Marketplace payout reconciliation';
  byId('closeoutLink').querySelector('a').href=new URL('closeout/index.html',home).href;
  byId('watchLink').hidden=item!==deeds;
  byId('harris').hidden=!mac;
  if (mac) {
    byId('macGuide').href=item.guide;
    watchCommand();
  }
  byId('custom').hidden=tool;
  byId('local').hidden=!tool || mac;
  byId('requirements').replaceChildren();
  for (const [label,value] of [['Start with',item.input],['Get back',item.output],['Your review',item.approval]]) {
    if (value!==item.description) byId('requirements').append(element('dt',label),element('dd',value));
  }
  byId('portals').textContent=item.portals?'Example sources · '+item.portals:'';
  if (tool && !mac) {
    if (files) disposeFiles=window.FileCheck.mount(byId('fileCheck'),offerRecovery);
    byId('batch').open=!files;
    byId('batchTitle').textContent=files?'Only have counts? Compare totals':'Try a sample or paste your list';
    byId('instructions').textContent=item.instructions;
    byId('sample').click();
    byId('run').click();
    byId('fixture').download=item.id+'-v1.json';
    download('fixture',JSON.stringify({listing:item.id,version:1,cases:fixture(item)},null,2));
  }
  byId('stepTitle').textContent=tool?'Keep this tool handy':'Start with one job';
  byId('terms').textContent=tool?'Save a shortcut to this tool. Your files and rows stay out of the plan.':studio+' Add the job to see a ready-to-use brief.';
  if (mac) byId('terms').textContent='Save this page to your plan. Only a command on your Mac can start or schedule a scan.';
  updateStep();
  const next=related(item);
  const area=byId('next');
  area.replaceChildren();
  if (next && !dismissed.has(next.item.id) && !plan.includes(next.item.id)) {
    area.append(element('small','Optional next step'),element('p',next.reason),
      link(next.item.id,next.item.title+' →'),element('p',next.item.kind==='tool'?'Free in your browser':'Separate custom project · outside this pilot','caption'));
  }
  const offer=element('button','Builder? Offer a solution','quiet');
  offer.onclick=()=>{proposal('builder',[item]);byId('proposalTitle').focus();};
  byId('builder').replaceChildren();
  if (!mac) byId('builder').append(offer);
}
const drafts=new Map();
let mode, scope, draftKey;
function proposal(role,items) {
  mode=role;
  scope=items;
  draftKey=role+'-'+(items[0]?.id || '');
  const state=drafts.get(draftKey) || {};
  const offer=role==='builder';
  byId('proposal').hidden=false;
  byId('proposalTitle').textContent=offer?'Propose a solution':role==='other'?'Request a review':'Your work order';
  byId('proposalTitle').tabIndex=-1;
  byId('proposalInfo').textContent='Review or edit the draft. Use fictional examples only. Never include credentials or private records.';
  byId('buyer').hidden=role!=='buyer';
  byId('guidance').textContent=offer?'Describe your solution, tests and support.':'Anything we should know about the task?';
  byId('edit').open=role!=='buyer';
  for (const field of ['cases','minutes','notes','repeat']) byId(field).value=state[field] || '';
  draft();
}
function draft() {
  const [first,...others]=scope;
  const offer=mode==='builder';
  const cases=byId('cases'),minutes=byId('minutes');
  const workload=mode==='buyer' && [cases,minutes].every(el=>el.value && el.validity.valid)
    ? cases.value+' cases/week × '+minutes.value+' min = '+(cases.valueAsNumber*minutes.valueAsNumber/60).toFixed(1)+' hours/week of current work' : '';
  byId('load').textContent=workload || (cases.value || minutes.value?'Use positive whole numbers in both fields for an estimate.':'Optional. Leave blank if unsure.');
  const subject=(offer?'Builder offer':'Workflow request')+(first?' — '+first.title:'');
  const lines=[subject,first?.industry, first && 'Listing ID '+first.id,
    first && 'Input · '+first.input, first && 'Output · '+first.output,first && 'Review · '+first.approval,
    offer?'Please review my approach before any introduction.':first?'Please confirm feasibility for this one workflow and agree on a sample result before any paid work.':'Please help me scope this task.',
    mode==='buyer' && byId('repeat').value && 'Requested frequency · '+byId('repeat').value,
    workload, byId('notes').value.trim()];
  if (mode==='buyer' && requestCount && scope.includes(deeds)) {
    lines.push('County deed request · '+requestCount+'. Please confirm document availability and any fees before ordering.');
  }
  if (others.length) lines.push('Separate ideas outside this pilot\n'+others.map(i=>'• '+i.title).join('\n'));
  if (offer && first.sample) lines.push('Fictional example\n'+first.sample+'\nExpected review\n'+review(first,first.sample));
  const body=lines.filter(Boolean).join('\n\n');
  byId('preview').textContent=body;
  download('brief',body);
  byId('copy').textContent='Copy text';
  const url='mailto:alex@midnightdev.dev?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body);
  byId('email').href=url;
  byId('email').hidden=url.length>1950 || (mode==='other' && !byId('notes').value.trim());
}
for (const id of ['cases','minutes','notes','repeat']) byId(id).oninput=()=>{
  drafts.set(draftKey,{repeat:byId('repeat').value,cases:byId('cases').value,minutes:byId('minutes').value,notes:byId('notes').value});
  draft();
};
async function copyText(source,button) {
  try {
    await navigator.clipboard.writeText(byId(source).textContent);
    byId(button).textContent='Copied';
  } catch {
    window.getSelection().selectAllChildren(byId(source));
    byId(button).textContent='Selected · use Copy';
  }
}
byId('copy').onclick=()=>copyText('preview','copy');
function showPlan() {
  const steps=byId('steps');
  steps.replaceChildren();
  const jobs=plan.map(id=>itemById.get(id));
  for (const [index,item] of jobs.entries()) {
    const wrapper=element('div','','planRow');
    const remove=element('button','Remove','quiet');
    remove.setAttribute('aria-label','Remove '+item.title);
    remove.onclick=()=>{
      removed={index,id:item.id,count:requestCount};
      if (item.id===deeds.id) requestCount='';
      dismissed.add(item.id);
      plan.splice(index,1);
      savePlan();
      showPlan();
      byId('undo').focus();
    };
    wrapper.append(row(item),remove);
    steps.append(wrapper);
  }
  byId('undo').hidden=!removed;
  const custom=jobs.filter(i=>i.kind==='idea');
  byId('planTerms').textContent=custom.length?studio+' The first custom job is the starting point. Other projects are separate.':
    jobs.length?'Your free tools are ready. Open one whenever you need it.':'Choose a workflow and add it here to save it for later.';
  byId('proposal').hidden=true;
  if (custom.length) proposal('buyer',custom);
  const last=jobs.at(-1);
  const next=last && related(last);
  if (next && !plan.includes(next.item.id) && !dismissed.has(next.item.id)) {
    const area=element('div','','continuation');
    area.append(element('small','Optional · '+(next.item.kind==='tool'?'Free':'Separate project')),
      element('p',next.reason),link(next.item.id,next.item.title+' →'));
    steps.append(area);
  }
}
byId('undo').onclick=()=>{
  plan.splice(removed.index,0,removed.id);
  if (removed.id===deeds.id) requestCount=removed.count;
  dismissed.delete(removed.id);
  removed=null;
  savePlan();
  showPlan();
  byId('steps').querySelector('a')?.focus();
};

// Browser history stores a position key only. Search terms and drafts stay in memory.
function remember() {
  viewState.set(view,{raw:query.value,mode:kind.value,limit,showAll,expanded,
    scroll:window.scrollY,focus:document.activeElement?.dataset.id});
}
function navigate(id,state={}) {
  remember();
  const previous=view;
  view=++sequence;
  viewState.set(view,state);
  history.pushState({view,previous},'',href(id));
  route();
}
function back() {
  if (viewState.has(history.state?.previous)) history.back();
  else navigate(current?groupByName.get(current.industry).id:'');
}
byId('back').onclick=byId('return').onclick=back;
document.addEventListener('click',event=>{
  const a=event.target.closest('a[data-id]');
  if (!a || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button!==0) return;
  event.preventDefault();
  navigate(a.dataset.id);
});
function route() {
  disposeFiles?.();
  disposeFiles=null;
  clearReview();
  for (const id of ['rows','decisions','notes','cases','minutes','repeat']) byId(id).value='';
  for (const id of ['preview','score','load','notice']) byId(id).textContent='';
  for (const id of ['email','brief','fixture']) byId(id).removeAttribute('href');
  byId('challenge').open=false;
  byId('proposal').hidden=true;
  const id=currentId();
  current=itemById.get(id);
  group=industries.find(g=>g.id===id);
  const state=viewState.get(view)||{};
  const section=current?'listing':id==='plan'?'plan':id==='other'?'inquiry':'browse';
  for (const key of ['browse','listing','plan','inquiry']) byId(key).hidden=key!==section;
  if (current) showListing(current);
  if (section==='plan') showPlan();
  if (section==='inquiry') {
    const previous=viewState.get(history.state?.previous);
    if (previous?.raw && !drafts.has('other-')) drafts.set('other-',{notes:previous.raw});
    proposal('other',[]);
  }
  if (section==='browse') {
    query.value=state.raw||'';
    query.placeholder=group?'Search '+group.short.toLowerCase()+' jobs':'Try “Who owns this property?”';
    kind.value=state.mode||'';
    filter.value=group?.name || '';
    limit=state.limit||8;
    showAll=state.showAll||false;
    expanded=state.expanded||false;
    byId('intro').hidden=Boolean(group);
    byId('industryTop').hidden=!group;
    if(group) showGoals();
    render();
  }
  const title=current?.title || group?.name || (id==='plan'?'My plan':id==='other'?'Describe your task':'');
  document.title=title?title+' · Evil Twin':defaultTitle;
  const heading=byId(section).querySelector('h1:not([hidden])');
  const target=group?byId('industryTop').querySelector('h1'):heading;
  target.tabIndex=-1;
  target.focus({preventScroll:true});
  if (state.focus) {
    const original=[...document.querySelectorAll('a[data-id]')].find(a=>a.dataset.id===state.focus && a.offsetWidth);
    original?.focus({preventScroll:true});
  }
  window.scrollTo(0,state.scroll||0);
}
history.scrollRestoration='manual';
history.replaceState({view},'',location.href);
window.onpopstate=event=>{
  remember();
  view=event.state?.view ?? ++sequence;
  route();
};
route();
