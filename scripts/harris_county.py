#!/usr/bin/env python3
"""Check a local watchlist against the Harris County Clerk public real property index."""
import argparse
import csv
from datetime import date, datetime, timedelta, timezone
import fcntl
from html import escape
import importlib.util
import io
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import time
from zoneinfo import ZoneInfo

PORTAL = 'https://www.cclerk.hctx.net/Applications/WebSearch/RP.aspx'
DEMO = """label,subdivision,lot,block,section
East,BELLEAU WOOD,28,2,
North,W L HILL SUBDIVISION,46,,
South,W L HILL SUBDIVISION,47,,
West,W L HILL SUBDIVISION,73,,
Control,W L HILL SUBDIVISION,49,,
"""
DATES = (date(2025, 6, 1), date(2025, 6, 30))
COLUMNS = ['label', 'number', 'filed', 'type', 'description', 'pages', 'match', 'latest', 'original']


def write(path, text):
    path.parent.mkdir(exist_ok=True, parents=True)
    with tempfile.NamedTemporaryFile('w', encoding='utf8', dir=path.parent, delete=False) as f:
        f.write(text)
    os.replace(f.name, path)


def sheet(columns, rows):
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(columns)
    for row in rows:
        values = [str(row.get(k, '')) for k in columns]
        writer.writerow(["'" + s if s.lstrip().startswith(('=', '+', '-', '@')) else s for s in values])
    return out.getvalue()


def watchlist(path):
    with path.open(encoding='utf-8-sig', newline='') as f:
        rows = [{k: (r.get(k) or '').strip() for k in ('label','subdivision','lot','block','section')}
                for r in csv.DictReader(f)]
    if len({tuple(norm(v) for k,v in r.items() if k!='label') for r in rows}) != len(rows):
        raise ValueError('Duplicate watchlist property')
    if not rows or len({r['label'] for r in rows}) != len(rows):
        raise ValueError('Watchlist needs at least one row and unique labels')
    for r in rows:
        if not (r['label'] and r['subdivision'] and r['lot']):
            raise ValueError('Each row needs label, subdivision and lot')
    return rows


def norm(x):
    return ' '.join(x.upper().split())


def parse(raw, parcel):
    number, filed, kind, desc, pages = raw
    if not re.fullmatch(r'[A-Z0-9-]{3,32}', number) or not kind or not pages.isdigit() or int(pages)<1:
        raise ValueError('Unrecognized filing row')
    fields = {}
    for line in desc.splitlines():
        k, sep, value = line.partition(':')
        if sep and value.strip():
            fields.setdefault(k.strip(), []).append(norm(value))
    wanted = {k: [norm(parcel[p])] for k,p in [('Desc','subdivision'),('Lot','lot'),('Block','block'),('Sec','section')]
              if parcel.get(p)}
    return dict(number=number, filed=datetime.strptime(filed, '%m/%d/%Y').date().isoformat(),
                type=kind, description=' '.join(desc.replace('Related Docs','').split()), pages=int(pages),
                exact=fields == wanted)


# Read only visible index fields. Party names and document viewer URLs stay out of the report.
ROWS = """table => Array.from(table.rows).slice(1).map(row =>
    [1,2,3,5,6].map(i => row.cells[i].innerText.trim()))"""


class Clerk:
    def __init__(self, browser, copies=None):
        self.copies = copies
        self.page = browser.new_page()
        self.page.set_default_timeout(20000)
        self.viewer = 'unverified'

    def check_viewer(self):
        # Check the public document link once. Never submit a login or a payment.
        link = self.page.locator('#itemPlaceholderContainer a.doclinks').first
        if link.count():
            with self.page.expect_popup() as opened:
                link.click()
            popup = opened.value
            try:
                # The Clerk creates a blank popup before navigating to its viewer.
                popup.wait_for_url(re.compile(r'^https://www\.cclerk\.hctx\.net/'),
                                   wait_until='domcontentloaded')
                if popup.locator('input[type=password]').count():
                    self.viewer = 'login required'
                else:
                    self.viewer = 'manual review'
            finally:
                popup.close()

    def __call__(self, parcel, start, end):
        p = self.page
        time.sleep(0.5)
        response = p.goto(PORTAL, wait_until='domcontentloaded')
        if not response or not response.ok:
            raise RuntimeError('Clerk search unavailable')
        for suffix, value in [('Desc', parcel['subdivision']), ('Lot', parcel['lot']),
                              ('Block', parcel['block']), ('Section', parcel['section']),
                              ('From', start.strftime('%m/%d/%Y')), ('To', end.strftime('%m/%d/%Y'))]:
            if value:
                box = p.locator('[id$=txt'+suffix+']')
                box.fill(value)
                if box.input_value() != value:
                    raise RuntimeError('Clerk form truncated input')
        p.locator('[id$=btnSearch]').click()
        p.wait_for_load_state('domcontentloaded')
        if p.url.split('?')[0] != PORTAL.replace('RP.aspx', 'RP_R.aspx'):
            raise RuntimeError('Unexpected Clerk results page')
        if p.get_by_text('No records found.', exact=True).count():
            return []
        table = p.locator('#itemPlaceholderContainer')
        raw = table.evaluate(ROWS)
        if not raw or len(raw) >= 20 or p.locator('[id*=Pager]:visible').count():
            raise RuntimeError('Check pagination or narrow the search period')
        records = [parse(row, parcel) for row in raw]
        if self.copies is None and self.viewer == 'unverified':
            try:
                self.check_viewer()
            except Exception:
                self.viewer = 'viewer unavailable'
        return records


STYLE = """<meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<style>body{font:16px/1.55 system-ui;margin:4% auto;padding:0 4%;max-width:1100px;color:#152b39}
header{background:#0e3042;color:white;padding:25px;border-radius:16px}header b{color:#89e3cd}
h1{font-size:clamp(24px,4vw,38px);letter-spacing:-.04em;line-height:1.2}
h2{margin-top:32px}strong{color:#8d390a}a{color:#045c88}div{overflow:auto}table{width:100%;border-collapse:collapse}
td,th{text-align:left;padding:10px;border-bottom:1px solid #bdd3df;white-space:nowrap}
th{background:#edf5f7;font-size:14px}small{color:#42596a}li{margin-bottom:10px}</style>"""


def extract_page(record):
    fields = ''.join('<tr><th>'+k+'</th><td>'+escape(str(record[k]))+'</td></tr>'
                     for k in ('number','filed','type','description','pages'))
    return (STYLE + '<title>Clerk index extract</title><header><b>HARRIS COUNTY · REAL PROPERTY</b>'
            '<h1>Public index extract</h1>Metadata only. The original document requires separate verification.</header>'
            '<div><table>'+fields+'</table></div><p><a href="'+PORTAL+'">Harris County Clerk · Search by file number</a></p>')


def report(summary, checks, records):
    s = summary
    def table(columns, data):
        return ('<div><table><tr>'+''.join('<th>'+escape(x)+'</th>' for x in columns)+'</tr>'+
                ''.join('<tr>'+''.join('<td>'+v+'</td>' for v in r)+'</tr>' for r in data)+'</table></div>')
    next_step = ''
    if s['missing_originals'] and s['viewer'] == 'login required':
        next_step = ('<p>Need the originals? <a href="https://www.cclerk.hctx.net/Applications/WebSearch/Registration/Login.aspx">'
                     'Sign in at the Clerk</a> and use the file numbers below. Save authorized copies in '
                     '<code>originals/</code> using the expected filenames. The next check picks them up.</p>')
    lines = [[escape(str(row[k])) for k in ('label','subdivision','lot','block','section','status','hits','new')]
             for row in checks]
    docs = [[escape(r['label']), '<a href="index-copies/'+r['number']+'.html">'+r['number']+'</a>',
             r['filed'], escape(r['type']), str(r['pages']), r['match'], r['latest'], r['original']] for r in records]
    if 'downloaded' in s:
        next_step = (f'<p>{s["downloaded"]} downloaded · {s["reused"]} rechecked locally. '
                     'Free copies are unofficial. File and page checks do not verify legal contents.</p>')
        if s['viewer'] == 'login required':
            next_step += '<p>Run with <code>--sign-in</code> to reconnect to the Clerk.</p>'
    for row, record in zip(docs, records):
        if record['original'] == 'Checked Clerk PDF':
            row[-1] = '<a href="originals/'+record['number']+'.pdf">Open PDF</a>'
    return (STYLE + '<title>Harris County · Recording watch</title><header><b>EVIL TWIN / HARRIS COUNTY</b>'
            f'<h1>{s["new"]} new filings · {s["scanned"]} of {len(checks)} searches complete</h1>'
            f'{s["start"]} to {s["end"]} · {s["changed"]} changed · {s["not_seen"]} no longer returned</header>'
            '<h2>Needs attention</h2>'
            f'<p><strong>{s["missing_originals"]} originals outstanding</strong> · Viewer status: {s["viewer"]}. '
            'Linked extracts show public index fields only. No copies were ordered or paid for.</p>'
            f'{next_step}<p>{s["ambiguous"]} uncertain matches · {s["errors"]} incomplete searches. '
            'Review discrepancies before relying on a record. A missing result may reflect indexing delay.</p>'
            '<p><a href="filings.csv">Open the ledger</a> · <a href="review.csv">Review queue</a> · '
            '<a href="expected-pdfs.txt">Expected filenames</a> · <a href="'+PORTAL+'">County source</a></p>'
            '<h2>Watchlist</h2>'+table(['Label','Subdivision','Lot','Block','Section','Search','Hits','New'],lines)+
            '<h2>Filing history</h2>'+table(['Label','Index extract','Filed','Code','Pages','Match','Latest','Original'],docs)+
            f'<p><small>Run {s["id"]} UTC · The Clerk reports a possible one to two business day delay. '
            'An exact index label match does not verify ownership, title or document contents.</small></p>')


def run(root, start, end, lookup, viewer=None):
    t = time.monotonic()
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S.%fZ')
    snapshot = root / 'runs' / stamp
    parcels = watchlist(root / 'watchlist.csv')
    state = root / 'history.json'
    old = json.loads(state.read_text()) if state.exists() else {}
    previous = {k: dict(r) for k,r in old.items()}
    checks, problems, numbers = [], [], {}
    copies = getattr(lookup, 'copies', None)
    novel = changed = missing = uncertain = lost = errors = 0
    for parcel in parcels:
        label = parcel['label']
        # Track the legal description across label changes.
        identity = {k: norm(v) for k, v in parcel.items() if k != 'label'}
        for prior in old.values():
            if prior['identity'] == identity:
                prior['label'] = label
        row = dict(parcel, new=0, hits='', status='Complete')
        checks.append(row)
        try:
            results = lookup(parcel, start, end)
            if any(not start.isoformat() <= r['filed'] <= end.isoformat() for r in results):
                raise ValueError('Dates outside requested window')
            if len({r['number'] for r in results}) != len(results):
                raise ValueError('Repeated filing rows need manual review')
        except Exception as e:
            errors += 1
            row['status'] = 'Incomplete · ' + type(e).__name__
            problems.append(dict(label=label, action='Repeat failed search or review date range', reason=row['status']))
            continue
        if copies:
            for item in results:
                copies.collect(lookup.page, item)
            lookup.viewer = copies.viewer
        row['hits'] = len(results)
        if not results:
            row['status'] = 'No hits'
        seen = set()
        for found in results:
            number = found['number']
            key = json.dumps([identity, number], sort_keys=True)
            seen.add(key)
            was = previous.get(key)
            if not was:
                novel += 1
                row['new'] += 1
            elif any(was.get(k) != v for k,v in found.items()):
                changed += 1
                problems.append(dict(label=label, number=number, action='Check changed index fields'))
            old[key] = dict(found, label=label, identity=identity, latest='Seen',
                            match='Exact' if found['exact'] else 'Review')
        for key, prior in previous.items():
            if (prior['identity'] == identity and key not in seen
                    and start.isoformat() <= prior['filed'] <= end.isoformat()):
                old[key]['latest'] = 'Not returned'
                lost += 1
                problems.append(dict(label=label, number=prior['number'], action='Recheck prior match'))
    for key, item in old.items():
        if not any(item['identity'] == {k:norm(v) for k,v in c.items() if k != 'label'} for c in parcels):
            item['latest'] = 'Archived'
        elif any(c['label']==item['label'] and c['hits']=='' for c in checks):
            item['latest'] = 'Scan incomplete'
        elif not start.isoformat() <= item['filed'] <= end.isoformat():
            item['latest'] = 'Outside window'

    records = sorted(old.values(), key=lambda r:(r['filed'],r['number']), reverse=True)
    viewer = viewer or lookup.viewer
    for r in records:
        number = r['number']
        if not re.fullmatch(r'[A-Z0-9-]{3,32}', number):
            raise ValueError('Invalid history file number')
        path = root / 'index-copies' / (number+'.html')
        content = extract_page(r)
        if not path.exists() or path.read_text() != content:
            write(path, content)
        r['original'] = 'Pending'
        if r['latest'] in ('Archived', 'Outside window'):
            r['original'] = 'Outside scope'
            continue
        if not r['exact']:
            uncertain += 1
            problems.append(dict(label=r['label'], number=number, action='Confirm legal description'))
        if number not in numbers:
            numbers[number] = r
            pdf = root / 'originals' / (number+'.pdf')
            if copies:
                result = copies.status.get(number, 'confirm index match before download')
                if result == 'Checked Clerk PDF':
                    r['original'] = result
                    continue
                missing += 1
                problems.append(dict(label=r['label'], number=number, action='Review PDF', reason=result))
                continue
            if pdf.is_file():
                with pdf.open('rb') as f:
                    if f.read(5) == b'%PDF-':
                        r['original'] = 'Local PDF · unchecked'
                        problems.append(dict(label=r['label'], number=number, action='Verify local copy'))
                        continue
            missing += 1
            problems.append(dict(label=r['label'], number=number, action='Obtain authorized PDF', reason=viewer))
        else:
            r['original'] = numbers[number]['original']

    summary = dict(id=stamp, start=start.isoformat(), end=end.isoformat(), viewer=viewer,
                   scanned=len(parcels)-errors, errors=errors, hits=sum(c['hits'] or 0 for c in checks),
                   new=novel, changed=changed, not_seen=lost, total=len(old), ambiguous=uncertain,
                   missing_originals=missing, elapsed_seconds=round(time.monotonic()-t,2))
    if copies:
        summary.update(downloaded=copies.downloaded, reused=copies.reused)
    checks_csv = sheet(list(parcels[0])+['status','hits','new'],checks)
    data = {'filings.csv':sheet(COLUMNS,records), 'checks.csv':checks_csv,
            'review.csv':sheet(['label','number','action','reason'],problems),
            'expected-pdfs.txt':''.join(n+'.pdf\n' for n in sorted(numbers)),
            'summary.json':json.dumps(summary,indent=2)+'\n'}
    if copies:
        write(snapshot / 'pdf-checks.json', json.dumps(copies.status, indent=2))
        write(snapshot / 'pdf-receipts.json', json.dumps(copies.known, indent=2))
    for name, text in data.items():
        write(snapshot / name,text)
        write(root / name,text)
    write(root / 'report.html',report(summary, checks, records))
    write(state,json.dumps(old,indent=2)+'\n')
    return summary


def main(active_context=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--workspace',required=True,type=Path)
    parser.add_argument('--demo',action='store_true',help='Create a fresh historical watchlist')
    parser.add_argument('--from',dest='start',type=date.fromisoformat)
    parser.add_argument('--to',dest='end',type=date.fromisoformat)
    parser.add_argument('--pdfs', action='store_true', help='Collect free copies using the saved Clerk profile')
    parser.add_argument('--sign-in', action='store_true', help='Sign in on the Clerk site and collect free copies')
    args = parser.parse_args()
    if args.sign_in or args.pdfs:
        try:
            from harris_pdfs import Copies, enable_downloads, open_profile, sign_in
        except ImportError as exc:
            parser.error(f'Install playwright for the Clerk PDF checks: {exc}')
        if importlib.util.find_spec('pypdf') is None:
            parser.error('Install pypdf for Clerk PDF validation')
    root = args.workspace.expanduser().resolve()
    os.umask(0o077)
    root.mkdir(exist_ok=True,parents=True)
    with (root / '.monitor.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        config = root / 'period.json'
        watch = root / 'watchlist.csv'
        if args.demo:
            if args.start or args.end or watch.exists() or config.exists() or (root/'history.json').exists():
                parser.error('--demo requires a new workspace without date overrides')
            write(watch, DEMO)
            args.start, args.end = DATES
        if not watch.is_file():
            parser.error('Create watchlist.csv first or use --demo in a fresh workspace')
        watchlist(watch)
        today = datetime.now(ZoneInfo('America/Chicago')).date()
        saved = json.loads(config.read_text()) if config.exists() else {}
        start = args.start or (date.fromisoformat(saved['start']) if saved else today-timedelta(days=7))
        cutoff = args.end or (date.fromisoformat(saved['end']) if not args.start and saved.get('end') else None)
        end = cutoff or today
        if end < start:
            parser.error('End date is earlier than start')
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            parser.error('Install Python Playwright and Google Chrome before the first run')
        (root / 'originals').mkdir(exist_ok=True)
        write(config,json.dumps(dict(start=start.isoformat(), end=cutoff.isoformat() if cutoff else None)))
        copies = Copies(root) if args.sign_in or args.pdfs else None
        if active_context is not None:
            enable_downloads(active_context)
            summary = run(root, start, end, Clerk(active_context, copies))
        else:
            with sync_playwright() as pw:
                browser = open_profile(pw, root, args.sign_in) if copies else pw.chromium.launch(channel='chrome')
                try:
                    if copies:
                        enable_downloads(browser)
                    if args.sign_in and not sign_in(browser):
                        parser.error('Sign-in did not complete')
                    summary = run(root, start, end, Clerk(browser, copies))
                finally:
                    browser.close()
        print(json.dumps(summary))
        return int(bool(summary['errors'] or (copies and summary['missing_originals'])))


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (OSError,ValueError) as e:
        sys.exit('Monitor failed: '+str(e))
