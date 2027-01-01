import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import vm from 'node:vm';

const origin = 'https://eviltwin.midnightdev.dev';
const sources = ['closeout/index.html', 'closeout/app.js', 'closeout/check.js', 'closeout/style.css', 'workflows.js', 'market.html', 'market.css', 'market.js', 'guide.js', 'file-check.js', 'referrals.js', 'partners.html', 'account.html', 'vertical-county.html', 'vertical-dental.html', 'vertical-freight.html', 'index.html', 'privacy.html'];
const read = file => readFileSync(file, 'utf8');

if (existsSync('../report')) {
  const pairs = [
    ['report/demo.html', '../report/demo.html'],
    ['report/README.md', '../report/README.md'],
    ['report/og.png', '../report/og.png'],
    ['report/armature/base.css', '../report/armature/base.css'],
    ['report/armature/components.css', '../report/armature/components.css'],
    ['report/armature/effects.css', '../report/armature/effects.css'],
    ['report/armature/tokens.css', '../report/armature/tokens.css'],
    ['report/armature/armature.js', '../report/armature/armature.js'],
  ];
  for (const [deployCopy, repoCopy] of pairs) {
    if (existsSync(repoCopy) && readFileSync(deployCopy).compare(readFileSync(repoCopy)) !== 0) {
      throw new Error('Sync report and deploy/report copies of ' + deployCopy.replace(/^report\//, ''));
    }
  }
}

if (existsSync('../site')) {
  for (const file of sources) {
    if (!readFileSync(file).equals(readFileSync('../site/' + file))) {
      throw new Error('Sync site and deploy copies of ' + file);
    }
  }
}

for (const video of ['phone-wide.mp4', 'phone-portrait.mp4']) {
  const file = statSync('assets/share/' + video);
  if (!file.isFile() || !file.size) throw new Error('Missing phone video: ' + video);
}

const context = vm.createContext({ window: {} });
for (const file of ['workflows.js', 'guide.js']) {
  vm.runInContext(read(file), context, { filename: file, timeout: 1000 });
}
const { listings, industries } = context.window.EvilGuide ?? {};
if (!Array.isArray(listings) || !Array.isArray(industries) || listings.length + industries.length !== 255) {
  throw new Error('Expected 255 marketplace listing and industry pages');
}

const slugs = new Set();
function validatePage(page, fields) {
  if (typeof page?.id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(page.id)) {
    throw new Error('Invalid marketplace slug: ' + page?.id);
  }
  if (slugs.has(page.id)) throw new Error('Duplicate marketplace slug: ' + page.id);
  slugs.add(page.id);
  for (const field of fields) {
    if (typeof page[field] !== 'string' || !page[field].trim()) {
      throw new Error('Missing ' + field + ' for ' + page.id);
    }
  }
}

const industriesByName = new Map();
for (const industry of industries) {
  validatePage(industry, ['name', 'summary']);
  if (industriesByName.has(industry.name)) throw new Error('Duplicate industry: ' + industry.name);
  industriesByName.set(industry.name, industry);
}
for (const listing of listings) {
  validatePage(listing, ['title', 'description', 'industry']);
  if (!industriesByName.has(listing.industry)) throw new Error('Unknown industry for ' + listing.id);
  if (!['tool', 'idea'].includes(listing.kind)) throw new Error('Unknown availability for ' + listing.id);
}

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = value => value.replace(/[&<>"']/g, character => entities[character]);
const pagePath = id => 'market/' + id + '.html';
const availability = listing => listing.runtime === 'mac' ? 'Free Mac tool' :
  listing.kind === 'tool' ? 'Free browser tool' : 'Custom build · subject to review';

function replaceRequired(html, marker, replacement) {
  const parts = html.split(marker);
  if (parts.length !== 2) throw new Error('Marketplace template must have one ' + marker);
  return parts.join(replacement);
}

const template = read('market.html')
  .replace(/\b(href|src)=(["'])(?![#/?]|[a-z][a-z\d+.-]*:)([^"']+)\2/gi, '$1=$2../$3$2')
  .replace(/<link\b[^>]*\brel=["']canonical["'][^>]*>\s*/gi, '')
  .replace(/<meta\b[^>]*\bproperty=["']og:[^"']+["'][^>]*>\s*/gi, '');

function makePage(id, type, title, description, body) {
  const url = origin + '/' + pagePath(id);
  const label = escape(title) + ' · Evil Twin';
  const details = escape(description);
  const head = [
    '<meta name="description" content="' + details + '">',
    '<link rel="canonical" href="' + url + '">',
    '<meta property="og:type" content="website">',
    '<meta property="og:title" content="' + label + '">',
    '<meta property="og:description" content="' + details + '">',
    '<meta property="og:url" content="' + url + '">',
    '<meta property="og:image" content="' + origin + '/report/og.png">',
    '<meta name="twitter:card" content="summary_large_image">',
    '<meta name="twitter:title" content="' + label + '">',
    '<meta name="twitter:description" content="' + details + '">',
    '<meta name="twitter:image" content="' + origin + '/report/og.png">',
    '<meta name="evil-twin-' + type + '" content="' + id + '">'
  ].join('\n');
  const fallback = `<section id="initialPage">
<h1>${escape(title)}</h1>
<p>${details}</p>
${body}
<p><a href="../market.html">Back to the workflow marketplace</a></p>
</section><template id="views">`;
  let html = replaceRequired(template, /<title>[^<]*<\/title>/i, '<title>' + label + '</title>');
  html = replaceRequired(html, /<meta\s+name=["']description["'][^>]*>/i, head);
  html = replaceRequired(html, '<!--market-fallback-->', fallback);
  return replaceRequired(html, '</main>', '</template></main>');
}

const pages = new Map();
for (const listing of listings) {
  const industry = industriesByName.get(listing.industry);
  const detail = listing.kind === 'tool' ? escape(listing.approval)
    : 'Evil Twin Studio can review a $1,500 pilot for one workflow over 30 days.';
  const body = `<p>Start with ${escape(listing.input)}.</p>
<p><strong>${availability(listing)}</strong>. ${detail}</p>${listing.guide ? '\n<p><a href="'+escape(listing.guide)+'">Set up on your Mac</a></p>' : ''}
<p><a href="${industry.id}.html">Browse ${escape(industry.name)} workflows</a></p>`;
  pages.set(pagePath(listing.id), makePage(listing.id, 'listing', listing.title, listing.description, body));
}
for (const industry of industries) {
  const matches = listings.filter(listing => listing.industry === industry.name);
  if (!matches.length) throw new Error('Missing listings for ' + industry.id);
  const entries = matches.map(listing =>
    `<li><a href="${listing.id}.html">${escape(listing.title)}</a> · ${availability(listing)}</li>`);
  pages.set(pagePath(industry.id), makePage(industry.id, 'industry', industry.name, industry.summary,
    '<ul>\n' + entries.join('\n') + '\n</ul>'));
}
const urls = ['market.html', ...pages.keys()].map(path => '  <url><loc>' + origin + '/' + path + '</loc></url>');
pages.set('market/sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls.join('\n') + '\n</urlset>\n');

mkdirSync('market', { recursive: true });
for (const [path, contents] of pages) writeFileSync(path, contents);
console.log('Built ' + (pages.size - 1) + ' marketplace pages and sitemap.');
