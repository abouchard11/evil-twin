"""Check referral checkout URLs in Chrome with every request handled locally."""

from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = "https://evil-twin.test"
CHECKOUT = 'a[href^="https://buy.stripe.com/"]'
CHECKERS = {
    "county": "county-files",
    "dental": "dental-recheck",
    "freight": "freight-expiry",
}


def checkout_refs(page):
    links = page.locator(CHECKOUT).evaluate_all("(links) => links.map((a) => a.href)")
    assert links, page.url
    return [parse_qs(urlsplit(link).query, keep_blank_values=True).get("client_reference_id")
            for link in links]


def check(browser, directory):
    context = browser.new_context()

    def serve(route):
        url = urlsplit(route.request.url)
        if url.netloc != "evil-twin.test":
            route.abort()
            return
        path = directory / (url.path.lstrip("/") or "index.html")
        if path.is_file():
            route.fulfill(path=path)
        else:
            route.fulfill(status=404)

    context.route("**/*", serve)
    page = context.new_page()
    page.goto(f"{ORIGIN}/?ref=Alex-A23", wait_until="domcontentloaded")
    assert all(ref == ["alex-a23"] for ref in checkout_refs(page))
    assert page.get_by_text("Request or offer this build →", exact=True).get_attribute(
        "href"
    ).startswith("./market/")
    for vertical, checker in CHECKERS.items():
        page.locator(f'a[href="./vertical-{vertical}.html"]').first.click()
        page.wait_for_load_state("domcontentloaded")
        assert all(ref == ["alex-a23"] for ref in checkout_refs(page)), vertical
        assert page.locator(f'.hero a[href="./market/{checker}.html"]').is_visible()
        page.go_back(wait_until="domcontentloaded")

    page.goto(f"{ORIGIN}/vertical-county.html?ref=invalid%21code", wait_until="domcontentloaded")
    assert all(ref == ["alex-a23"] for ref in checkout_refs(page))
    context.clear_cookies()
    page.goto(f"{ORIGIN}/vertical-county.html?ref={'a' * 41}", wait_until="domcontentloaded")
    assert all(ref is None for ref in checkout_refs(page))

    # Simulate a browser where the cookie getter and setter throw.
    page.add_init_script("""
        Object.defineProperty(document, 'cookie', {
            get() { throw new Error('cookies blocked'); },
            set() { throw new Error('cookies blocked'); }
        });
    """)
    errors = []
    page.on("pageerror", lambda err: errors.append(err.message))
    page.goto(f"{ORIGIN}/vertical-county.html?ref=direct-A24", wait_until="domcontentloaded")
    assert all(ref == ["direct-a24"] for ref in checkout_refs(page))
    page.goto(f"{ORIGIN}/vertical-county.html", wait_until="domcontentloaded")
    assert all(ref is None for ref in checkout_refs(page))
    assert not errors, errors

    page.evaluate("""
        async () => {
            const container = document.createElement('div');
            container.innerHTML = `
                <a id="reserved-ref" href="https://buy.stripe.com/test?client_reference_id=manual">Reserved</a>
                <a id="empty-ref" href="https://buy.stripe.com/test?client_reference_id=">Empty</a>
                <a id="foreign-host" href="https://buy.stripe.com.example.test/test">Foreign host</a>`;
            document.body.append(container);
            history.replaceState(null, '', '?ref=direct-a24');
            const script = document.createElement('script');
            script.src = '/referrals.js';
            await new Promise((resolve, reject) => {
                script.onload = resolve;
                script.onerror = reject;
                document.body.append(script);
            });
        }
    """)
    assert page.locator("#reserved-ref").get_attribute("href").endswith("=manual")
    assert page.locator("#empty-ref").get_attribute("href").endswith("client_reference_id=")
    assert page.locator("#foreign-host").get_attribute("href").endswith("/test")
    context.close()


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome")
        for directory in (ROOT / "site", ROOT / "deploy"):
            check(browser, directory)
            print(f"{directory.name}: referral and checker links passed")
        browser.close()
