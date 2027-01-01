"""Run with Playwright and Chrome. Optional URL tests only the public marketplace, never sends."""
from pathlib import Path
from urllib.parse import unquote
from playwright.sync_api import sync_playwright, expect
import sys
import json

ROOT = Path(__file__).resolve().parents[1]
for name in ('index.html', 'partners.html', 'workflows.js', 'market.html', 'market.js',
             'market.css', 'guide.js', 'file-check.js', 'referrals.js'):
    assert (ROOT / 'site' / name).read_bytes() == (ROOT / 'deploy' / name).read_bytes(), name
url = sys.argv[1] if len(sys.argv) > 1 else (ROOT / 'deploy' / 'market.html').as_uri()
disk = url.startswith('file:')

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome')
    page = browser.new_page(reduced_motion='reduce', accept_downloads=True)
    page.set_default_timeout(5000)
    errors, requests = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('request', lambda req: requests.append(req.url))
    if disk:
        page.route('http**/*', lambda route: route.abort())
    loc = page.locator
    page.goto(url)
    ids = page.evaluate('listings.map(x=>x.id)')
    assert len(set(ids)) == len(ids) == 235
    custom_ids = page.evaluate("listings.filter(x=>x.kind==='idea').map(x=>x.id)")
    browser_ids = page.evaluate("listings.filter(x=>x.check).map(x=>x.id)")
    assert len(custom_ids) == 231 and len(browser_ids) == 3
    loc('#expand').click()
    expect(loc('.industry')).to_have_count(20)
    loc('#catalog').click()
    loc('#more').click()
    expect(loc('#cards a')).to_have_count(20)
    loc('#industry').select_option(label='Dental practices')
    loc('#kind').select_option('tool')
    expect(loc('#cards a')).to_have_count(1)
    loc('#cards a').click()
    expect(loc('#result')).to_contain_text('3 of 4')
    loc('#rows').fill('PRIVATE01,active,invalid\nPRIVATE01,active,active')
    expect(loc('#save')).to_be_hidden()
    loc('#run').click()
    expect(loc('#result')).to_contain_text('Duplicate reference')
    with page.expect_download() as saved:
        loc('#save').click()
    assert 'Invalid status' in saved.value.path().read_text()
    loc('#builder button').click()
    expect(loc('#preview')).to_contain_text('Builder offer')
    for selector in ['#brief','#email']:
        body = unquote(loc(selector).get_attribute('href'))
        assert 'PRIVATE01' not in body and 'Expected review' in body and 'hours/week' not in body
    page.go_back()
    expect(loc('#kind')).to_have_value('tool')
    expect(loc('#rows')).to_have_value('')
    page.goto(url)
    page.set_viewport_size({'width': 390, 'height': 740})
    unsupported = 'Turn my one 1700 page county PDF into a spreadsheet'
    loc('#search').fill(unsupported)
    loc('#search').press('Enter')
    expect(loc('#search')).to_have_value(unsupported)
    expect(loc('#status')).to_contain_text('No close match')
    loc('#results a[data-id="other"]').click()
    expect(loc('#notes')).to_have_value(unsupported)
    page.go_back()
    expect(loc('#search')).to_have_value(unsupported)
    loc('#reset').click()
    loc('.industry.c4').click()
    expect(loc('#goals a')).to_have_count(3)
    loc('#goals a').nth(1).click()
    expect(loc('#title')).to_contain_text('Recorder deed')
    expect(loc('#next')).to_contain_text('Free')
    loc('#watchLink a').click()
    expect(loc('#availability')).to_contain_text('Free Mac tool')
    expect(loc('#count')).to_have_text('0')
    expect(loc('#local')).to_be_hidden()
    expect(loc('#custom')).to_be_hidden()
    expect(loc('#watchCommand')).to_contain_text('--demo')
    expect(loc('#next a')).to_have_attribute('data-id','county-files')
    loc('#watchMode').select_option('repeat')
    expect(loc('#watchCommand')).not_to_contain_text('--demo')
    expect(loc('#watchCommand')).to_contain_text('harris --workspace ~/Harris-demo')
    loc('#watchMode').select_option('own')
    expect(loc('#watchCommand')).to_contain_text('harris --workspace ~/Harris ')
    with page.expect_download() as saved:
        loc('#template').click()
    assert saved.value.path().read_text().strip()=='label,subdivision,lot,block,section'
    page.go_back()
    expect(loc('#title')).to_contain_text('Recorder deed')
    expect(loc('#harris')).to_be_hidden()
    loc('#add').click()
    expect(loc('#count')).to_have_text('1')
    expect(loc('#preview')).not_to_contain_text('hours/week')
    loc('#edit summary').click()
    loc('#repeat').select_option('Weekly')
    expect(loc('#preview')).to_contain_text('Weekly')
    loc('#cases').fill('60')
    loc('#minutes').fill('10')
    loc('#notes').fill('Buyer example & output')
    expect(loc('#preview')).to_contain_text('10.0 hours/week')
    loc('#steps .continuation a').click()
    expect(loc('#count')).to_have_text('1')
    expect(loc('.files')).to_contain_text('deed-102.pdf')
    page.get_by_role('button',name='Check my files').click()
    before = list(requests)
    loc('.files textarea').fill('José.pdf\nPrivate-41.pdf\nPrivate-42.pdf')
    loc('.files input').first.set_input_files([
        {'name': name, 'mimeType':'application/pdf', 'buffer':b'fictional test'}
        for name in ['Jose\u0301.pdf','Private-41.pdf','Private-41.pdf']])
    expect(loc('.files')).to_contain_text('Missing · 1')
    expect(loc('.files')).to_contain_text('Duplicates in selected files · 1')
    with page.expect_download() as saved:
        loc('.files button',).filter(has_text='Download review').click()
    report = saved.value.path().read_text()
    assert 'Private-42.pdf' in report and 'José' not in report
    loc('.files textarea').fill('José.pdf\nPrivate-41.pdf\nPrivate-42.pdf\nPrivate-43.pdf')
    expect(loc('#missingPlan')).to_contain_text('2 missing PDFs')
    for number in (42,43):
        with page.expect_file_chooser() as event:
            loc('.files button').filter(has_text='Check more').click()
        event.value.set_files([{'name':f'Private-{number}.pdf','mimeType':'application/pdf','buffer':b'fictional'}])
        if number==42:
            expect(loc('#missingPlan')).to_contain_text('1 missing PDF')
    expect(loc('#missingPlan')).to_be_hidden()
    expect(loc('.files')).to_contain_text('Duplicates in selected files')
    loc('.files button').filter(has_text='Undo').click()
    expect(loc('#missingPlan')).to_contain_text('1 missing PDF')
    loc('#add').click()
    assert requests == before
    expect(loc('#count')).to_have_text('2')
    expect(loc('.files')).to_contain_text('Private-43.pdf')
    loc('#missingPlan').click()
    expect(loc('#preview')).to_contain_text('1 missing PDF')
    for selector in ['#brief','#email']:
        body=unquote(loc(selector).get_attribute('href'))
        assert '1 missing PDF' in body and 'Private-' not in body
    assert 'Private-' not in page.url
    assert 'Private-' not in page.content() and 'Private-' not in page.url
    assert 'Private-' not in page.evaluate('JSON.stringify(localStorage)')
    assert 'Buyer example' not in page.evaluate('JSON.stringify(localStorage)')
    expect(loc('#preview')).to_contain_text('Buyer example & output')
    expect(loc('#steps .row')).to_have_count(2)
    loc('.planRow button').last.click()
    expect(loc('#steps .continuation')).to_have_count(0)
    loc('#undo').click()
    loc('.planRow button').first.click()
    expect(loc('#count')).to_have_text('1')
    loc('#undo').click()
    expect(loc('#count')).to_have_text('2')
    page.reload()
    expect(loc('#count')).to_have_text('2')
    assert 'Buyer example' not in loc('#preview').inner_text()
    assert '1 missing PDF' not in loc('#preview').inner_text()
    loc('#return').click()
    loc('#search').fill('Who owns this parcel?')
    loc('#search').press('Enter')
    expect(loc('#title')).to_contain_text('Assessor')
    loc('#add').click()
    expect(loc('#preview')).to_contain_text('Separate ideas outside this pilot')
    for width in [320,390,820,1280]:
        page.set_viewport_size({'width':width,'height':760})
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),width

    page.goto(url)
    loc('#search').fill('Watch for new deeds in Harris County each Friday')
    loc('#search').press('Enter')
    expect(loc('#harris')).to_be_visible()
    page.reload()
    expect(loc('#macGuide')).to_have_attribute('href','https://github.com/abouchard11/evil-twin/blob/main/docs/CLI.md#harris-county')
    for width in [320,390,820,1280]:
        page.set_viewport_size({'width':width,'height':760})
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
    loc('#add').click()
    loc('#planLink').click()
    expect(loc('#steps')).to_contain_text('Free Mac tool')
    expect(loc('#preview')).not_to_contain_text('Harris County')
    for key in browser_ids:
        page.goto(url+'#'+key if disk else url.replace('market.html','market/'+key+'.html'))
        expect(loc('#fixture')).to_have_attribute('download',key+'-v1.json')
        if key=='county-files':
            loc('#batchTitle').click()
        loc('#challenge summary').click()
        cases=json.loads(unquote(loc('#fixture').get_attribute('href').split(',',1)[1]))['cases']
        assert len(cases)==6
        loc('#rows').fill('\n'.join(case['input'] for case in cases))
        loc('#run').click()
        lines=loc('#result').inner_text().splitlines()[1:]
        decisions=[case['reference']+','+('clear' if line.endswith('No flag') else 'review')
                   for case,line in zip(cases,lines)]
        loc('#decisions').fill('\n'.join(reversed(decisions)))
        loc('#compare').click()
        expect(loc('#score')).to_contain_text('All six')
        loc('#decisions').fill('\n'.join(decisions[1:]+[decisions[1],'X,clear']))
        loc('#compare').click()
        expect(loc('#score')).to_contain_text('no decision')
        expect(loc('#score')).to_contain_text('duplicate')
    if disk:
        assert not any(req.startswith('http') for req in requests)
    page.goto(url.replace('market.html','index.html'),wait_until='domcontentloaded')
    page.evaluate("document.querySelector('#wfSel').closest('details').open=true")
    links=page.evaluate("""() => Array.from(document.querySelector('#wfSel').options, o => {
      o.selected=true;
      document.querySelector('#wfSel').dispatchEvent(new Event('change'));
      const a=document.querySelector('#wfOut a');
      return a.hash.slice(1)||a.pathname.split('/').pop().replace('.html','');
    })""")
    assert links==custom_ids
    loc('#wfOut a').first.click()
    expect(loc('#custom')).to_be_visible()
    expect(loc('#local')).to_be_hidden()
    assert not errors, errors
    browser.close()
    print('PASS — 235 IDs, 231 homepage links, Mac watchlist, mobile, navigation, file privacy, plans, decisions and drafts')
