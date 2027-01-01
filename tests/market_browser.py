"""Offline marketplace smoke and regression tests. Requires Playwright + Chrome."""
import json
from pathlib import Path
from urllib.parse import unquote
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
for name in ('index.html', 'partners.html', 'workflows.js', 'market.html', 'market.js', 'market.css'):
    assert (ROOT / 'site' / name).read_bytes() == (ROOT / 'deploy' / name).read_bytes(), name

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel='chrome')
    page = browser.new_page()
    page.set_default_timeout(3000)
    errors, requests = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('request', lambda req: requests.append(req.url) if req.url.startswith('http') else None)
    page.route('http**/*', lambda route: route.abort())
    loc = page.locator
    url = (ROOT / 'deploy' / 'market.html').as_uri()
    page.goto(url)
    ids = page.evaluate('listings.map(x => x.id)')
    assert len(set(ids)) == len(ids) == 234
    loc('#more').click()
    expect(loc('#cards button')).to_have_count(24)
    loc('#search').fill('nonsense-term')
    expect(loc('#cards button')).to_have_count(0)
    loc('#reset').click()
    loc('#industry').select_option(label='Dental practices')
    loc('#kind').select_option('tool')
    expect(loc('#cards button')).to_have_count(1)
    loc('#cards button').click()
    loc('#run').click()
    expect(loc('#result')).to_contain_text('3 of 4')
    loc('#rows').fill('PRIVATE01,active,invalid\nPRIVATE01,active,active')
    expect(loc('#save')).to_be_hidden()
    loc('#run').click()
    expect(loc('#result')).to_contain_text('Duplicate reference')
    with page.expect_download() as saved:
        loc('#save').click()
    assert 'Invalid status' in saved.value.path().read_text()
    loc('#cases').fill('60')
    loc('#notes').fill('Buyer example & output')
    for selector in ['#brief', '#email']:
        body = unquote(loc(selector).get_attribute('href'))
        assert 'PRIVATE01' not in body and 'Expected review' in body
        assert '10.0 hours/week' in body and 'Buyer example & output' in body
    loc('#role').select_option('offer')
    expect(loc('#notes')).to_have_value('')
    offer = unquote(loc('#email').get_attribute('href'))
    assert 'Builder offer' in offer and 'hours/week' not in offer
    loc('#role').select_option('request')
    expect(loc('#notes')).to_have_value('Buyer example & output')
    page.keyboard.press('Escape')
    expect(loc('dialog')).to_be_hidden()
    expect(loc('#rows')).to_have_value('')
    page.set_viewport_size({'width': 360, 'height': 740})
    for key, expected, rows, flags in [
        ('freight-expiry', '2 of 3', 'X,2027-02-29,2027-02-01\nY,2028-02-29,2028-02-15\nZ,2028-03-01,2028-02-15', '2 of 3'),
        ('county-files', '2 of 3', 'X,-1,1\nY,,0\nZ,2,2\nmalformed', '3 of 4'),
    ]:
        page.goto(url + '#' + key)
        expect(loc('#rows')).to_have_value(page.evaluate('tools.find(x=>x.id===location.hash.slice(1)).sample'))
        loc('#run').click()
        expect(loc('#result')).to_contain_text(expected)
        loc('#rows').fill(rows)
        loc('#run').click()
        expect(loc('#result')).to_contain_text(flags)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth && dialog.scrollWidth <= dialog.clientWidth')
        loc('#close').click()
    for key in ids[:3]:
        page.goto(url + '#' + key)
        expect(loc('#fixture')).to_have_attribute('download', key + '-v1.json')
        loc('summary').click()
        cases = json.loads(unquote(loc('#fixture').get_attribute('href').split(',', 1)[1]))['cases']
        assert len(cases) == 6
        loc('#rows').fill('\n'.join(case['input'] for case in cases))
        loc('#run').click()
        results = loc('#result').inner_text().splitlines()[1:]
        decisions = [case['reference'] + ',' + ('clear' if line.endswith('No flag') else 'review')
                     for case, line in zip(cases, results)]
        loc('#decisions').fill('\n'.join(reversed(decisions)))
        loc('#compare').click()
        expect(loc('#score')).to_contain_text('All six')
        loc('#decisions').fill('\n'.join(decisions[1:] + [decisions[1], 'X,clear']))
        loc('#compare').click()
        expect(loc('#score')).to_contain_text('no decision')
        expect(loc('#score')).to_contain_text('duplicate')
        loc('#close').click()
    assert not requests, requests
    page.goto((ROOT / 'deploy' / 'index.html').as_uri())
    page.evaluate("document.querySelector('#wfSel').closest('details').open=true")
    links = page.evaluate("""() => Array.from(document.querySelector('#wfSel').options, o => {
      o.selected = true;
      document.querySelector('#wfSel').dispatchEvent(new Event('change'));
      return document.querySelector('#wfOut a').hash.slice(1);
    })""")
    assert links == ids[3:]
    loc('#wfOut a').first.click()
    expect(loc('#custom')).to_be_visible()
    expect(loc('#local')).to_be_hidden()
    assert 'Listing ID ' + links[-1] in unquote(loc('#brief').get_attribute('href'))
    assert not errors, errors
    browser.close()
    print('PASS — 234 listings, 231 homepage links, local checks, mobile, downloads and proposal isolation')
