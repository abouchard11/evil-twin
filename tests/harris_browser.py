"""Offline Chrome regression for PDF delivery. All network requests are intercepted."""
from io import BytesIO
from pathlib import Path
import sys
import tempfile

from playwright.sync_api import sync_playwright
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, NameObject

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from harris_pdfs import Copies, enable_downloads


def sample():
    pdf = PdfWriter()
    page = pdf.add_blank_page(612, 792)
    drawing = DecodedStreamObject()
    drawing.set_data(b'0.1 g 72 72 40 40 re f\n')
    page[NameObject('/Contents')] = drawing
    output = BytesIO()
    pdf.write(output)
    return output.getvalue()


def check(context, folder, disposition):
    data = sample()
    hits = []
    url = 'https://www.cclerk.hctx.net/synthetic-test.pdf'

    def serve(route):
        if route.request.url != url:
            return route.abort()
        hits.append(url)
        route.fulfill(content_type='application/pdf', body=data,
                      headers={'Content-Disposition': disposition + '; filename="generated.pdf"'})

    context.route('**/*', serve)
    page = context.new_page()
    target = 'target="_blank"' if disposition == 'inline' else ''
    page.set_content(f'<div id="itemPlaceholderContainer"><a class="doclinks" {target} href="{url}">TEST-1</a></div>')
    folder.mkdir()
    (folder / 'originals').mkdir()
    record = dict(number='TEST-1', exact=True, pages=1)
    first = Copies(folder)
    first.collect(page, record)
    path = folder / 'originals' / 'TEST-1.pdf'
    assert first.downloaded == 1 and path.read_bytes() == data, (disposition, first.status)
    before = len(hits)
    again = Copies(folder)
    again.collect(page, record)
    assert again.reused == 1 and again.downloaded == 0 and len(hits) == before
    path.write_bytes(b'changed by the user')
    changed = Copies(folder)
    changed.collect(page, record)
    assert changed.reused == changed.downloaded == 0 and path.read_bytes() == b'changed by the user'
    page.close()
    context.unroute('**/*', serve)


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        context = pw.chromium.launch_persistent_context(
            str(Path(tmp) / 'test-only'), channel='chrome', headless=True, accept_downloads=True)
        try:
            enable_downloads(context)
            for mode in ('attachment', 'inline'):
                check(context, Path(tmp) / mode, mode)
                print('PASS', mode, 'delivery, reuse and local edit preservation')
        finally:
            context.close()
