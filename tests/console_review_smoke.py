"""Optional console smoke test. Requires Playwright and Chromium."""
import os
import runpy
from pathlib import Path

from playwright.sync_api import sync_playwright

cli = runpy.run_path(str(Path(__file__).resolve().parents[1] / "bin/eviltwin"))
preview = cli["recipe_preview"]({"target": {"app": "Notes"},
                                 "steps": [{"type_text": {"text": "PRIVATE"}}, {"expect": []}]})
assert preview == {"app": "Notes", "actions": ["type_text", "check"]}
assert cli["recipe_preview"]({"steps": [None]}) is None
run = dict(id="1", recipe="PRIVATE", started="2027-01-01T12:00:00+0000",
           finished="2027-01-01T12:01:00+0000", ok=False,
           steps=[dict(n=1, step="PRIVATE", message="PRIVATE", ok=False)])
state = dict(ok=True, windows=[], recipes=[dict(name="demo", title="Demo", preview=preview)], runs=[run])

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    for width in (390, 1440):
        page = browser.new_page(viewport={"width": width, "height": 850})
        page.set_default_timeout(3000)
        posts = []

        def respond(route):
            req = route.request
            if req.method == "POST":
                posts.append(req.post_data_json)
            if "/api/" in req.url:
                route.fulfill(json=state if "/api/state" in req.url else run)
            else:
                route.fulfill(content_type="text/html", body=cli["PAGE"])

        page.route("**/*", respond)
        page.goto("http://localhost/")
        page.click("[data-run]")
        assert "Notes" in page.inner_text("#plan")
        page.click("text=Cancel")
        assert not posts
        page.click("[data-run]")
        page.click("#confirmRun")
        page.wait_for_function("openRun !== null")
        assert posts == [{"recipe": "demo"}]
        page.click("#attention button")
        page.click("text=View receipt")
        receipt = page.input_value("#receipt")
        assert "PRIVATE" not in receipt and "Failed" in receipt and "0 of 1" in receipt
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.click("text=Close")
        page.evaluate("state.runs.unshift({...state.runs[0], id:'2', ok:true}); render()")
        assert not page.locator("#attention button").count()
        page.close()
    browser.close()
