"""User-authorized, local free copies from the Harris County Clerk viewer."""
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import time

LOGIN = 'https://www.cclerk.hctx.net/Applications/WebSearch/Registration/Login.aspx'
CLERK = re.compile(r'^https://www\.cclerk\.hctx\.net/', re.I)


def open_profile(pw, root, interactive):
    key = sha256(str(root.resolve()).encode()).hexdigest()[:24]
    profile = Path.home() / 'Library/Application Support/EvilTwin/Harris' / key
    profile.mkdir(parents=True, exist_ok=True, mode=0o700)
    return pw.chromium.launch_persistent_context(
        str(profile), channel='chrome', headless=not interactive, accept_downloads=True)


def enable_downloads(context):
    # Chrome otherwise supplies a viewer HTML shell for inline PDFs.
    settings = context.new_page()
    try:
        settings.goto('chrome://settings/content/pdfDocuments', wait_until='domcontentloaded')
        choice = settings.get_by_role('radio', name='Download PDFs', exact=True)
        choice.wait_for(timeout=7000)
        if not choice.is_checked():
            choice.click(timeout=5000)
        if not choice.is_checked():
            raise ValueError('Select Download PDFs in the dedicated Clerk Chrome profile')
    finally:
        settings.close()


def sign_in(context):
    page = context.pages[0] if context.pages else context.new_page()
    page.goto(LOGIN, wait_until='domcontentloaded')
    page.bring_to_front()
    print('Sign in directly in the Harris County Clerk window.', flush=True, file=sys.stderr)
    deadline = time.monotonic() + 900
    while time.monotonic() < deadline and not page.is_closed():
        if CLERK.match(page.url) and page.get_by_text(re.compile(r'^log\s*(out|off)$', re.I)).count():
            return True
        page.wait_for_timeout(1000)
    return False


def free_copy(page, number):
    """Use just the numbered result's public viewer. Never follow order links."""
    link = page.locator('#itemPlaceholderContainer a.doclinks').filter(
        has_text=re.compile(r'^\s*' + re.escape(number) + r'\s*$'))
    if link.count() != 1:
        return None, 'numbered link unavailable'
    downloads, windows = [], []

    def opened(window):
        windows.append(window)
        window.on('download', downloaded)

    def downloaded(item):
        downloads.append(item)

    page.on('popup', opened)
    page.on('download', downloaded)
    try:
        link.click(timeout=10000)
        deadline = time.monotonic() + 15
        while time.monotonic() < deadline:
            page.wait_for_timeout(250)
            if len(windows) > 1 or len(downloads) > 1:
                return None, 'ambiguous viewer'
            if downloads:
                item = downloads[0]
                if CLERK.match(item.url) and not item.failure():
                    return item.path().read_bytes(), 'Clerk download'
                return None, 'download unavailable'
            if windows and CLERK.match(windows[0].url):
                if windows[0].locator('input[type=password]').count():
                    return None, 'login required'
        return None, 'viewer needs review'
    finally:
        page.remove_listener('download', downloaded)
        page.remove_listener('popup', opened)
        for window in windows:
            if not window.is_closed():
                window.close()


def verify(data, pages):
    from io import BytesIO
    from pypdf import PdfReader
    if not data.startswith(b'%PDF-') or b'%%EOF' not in data[-1024:]:
        raise ValueError('invalid PDF')
    pdf = PdfReader(BytesIO(data))
    if pdf.is_encrypted or len(pdf.pages) != pages:
        raise ValueError('page count or access mismatch')
    for page in pdf.pages:
        contents = page.get_contents()
        if contents is None or not contents.get_data().strip():
            raise ValueError('empty page')
    return sha256(data).hexdigest()


class Copies:
    def __init__(self, root):
        self.folder = root / 'originals'
        self.path = root / 'pdf-receipts.json'
        self.known = json.loads(self.path.read_text()) if self.path.exists() else {}
        self.status = {}
        self.viewer = 'no viewer needed'
        self.downloaded = self.reused = 0

    def collect(self, page, item):
        number = item['number']
        if number in self.status or not item['exact'] or not re.fullmatch(r'[A-Z0-9-]{3,32}', number):
            return
        target = self.folder / (number + '.pdf')
        try:
            if target.exists() or target.is_symlink():
                if not target.is_symlink() and target.is_file():
                    receipt = self.known.get(number, {})
                    if (receipt.get('link_number') == number and receipt.get('pages') == item['pages'] and
                            receipt.get('sha256') == verify(target.read_bytes(), item['pages'])):
                        self.reused += 1
                        self.status[number] = 'Checked Clerk PDF'
                        return
                self.status[number] = 'check existing file'
                return
            if self.viewer == 'login required':
                self.status[number] = self.viewer
                return
            data, self.viewer = free_copy(page, number)
            if data is None:
                self.status[number] = self.viewer
                return
            digest = verify(data, item['pages'])
            if any(k != number and v['sha256'] == digest for k, v in self.known.items()):
                self.status[number] = 'same PDF as another number'
                return
            with tempfile.NamedTemporaryFile(dir=self.folder) as temp:
                temp.write(data)
                temp.flush()
                os.link(temp.name, target)
            self.known[number] = dict(sha256=digest, pages=item['pages'], source=self.viewer,
                                      link_number=number)
            with tempfile.NamedTemporaryFile('w', dir=self.path.parent, delete=False) as f:
                json.dump(self.known, f, indent=2)
            os.replace(f.name, self.path)
            self.downloaded += 1
            self.status[number] = 'Checked Clerk PDF'
        except Exception as exc:
            self.status[number] = 'check PDF · ' + type(exc).__name__
