# Evil Twin — agent guide (how to actually use it from a session)

Written for an AI agent (Hermes) sitting on this Mac who has just been told
"use Evil Twin" and has a Chrome window with a form or a captcha on screen.
Read this before reaching for CDP `Input.dispatchMouseEvent` or
`cliclick` — they are the two ways that fail.

## What "Evil Twin" is here

| Piece | What it gives you |
|---|---|
| **Freefall MCP** (`freefall_observe`, `freefall_act`, `freefall_run_task`, …) | Sees a screen frame and clicks/types **inside the target app** without moving the real pointer. Best for app UI (AX presses), typing, tasks. |
| **cua-driver CLI** (`cua-driver`, on `PATH` after `stack/cursor/setup-cua.sh`; tested with 0.82.1) | Window screenshots, AX element clicks, **background clicks at window-screenshot pixel coordinates**, and the visible "Evil Twin" agent cursor (`com.midnightdev.eviltwin` theme). The one that works on web widgets (reCAPTCHA tiles). |
| **Chrome with CDP** (`http://127.0.0.1:9223/json/list`) | Reading page state / DOM geometry (frames, buttons, tiles). Not for clicking — CDP synthetic clicks are ignored by reCAPTCHA. |

The demo Chrome ("evil-twin-demo" profile) is launched with
`--user-data-dir=~/.hermes/profiles/ou-test/cache/evil-twin-demo/chrome-profile
--remote-debugging-port=9223`. Its pid/window id are the ones you get from
`curl -s http://127.0.0.1:9223/json/list` and `cua-driver call list_windows`.

## Reading a window and pressing things in it

Use the `eviltwin` tools (`stack/cursor/eviltwin_mcp.py`; `install.sh` prints how to connect them).
They are cua-driver's own tools without its default limits, and they work on windows in the background.

1. `list_windows({"app": "Name"})` gives the `pid` and `window_id`.
2. `get_window_state` returns all of the window's text. Add `query` to get only the rows that contain a word.
3. `run_steps` with `observe: {}` presses something and tells you what changed. Name the button:
   `{"steps": [{"click": {"role": "AXButton", "name": "Send"}}], "observe": {}}`.
4. "Sent, effect not verified" is not success. Look at what changed, or add
   `"expect": [{"text": "Saved"}]` to the step.
5. When the order matters, put the steps in one `run_steps` call or wait for each answer. The driver can carry
   out two calls at the same time, even in one session.

cua-driver looks up names and `expect` checks in the first 2,000 items and 25 levels only. When that misses
something, the reply ends with a line from EvilTwin that says what the window really has. Press it by the
`element_token` in that line, and don't repeat a press just because its check was wrong.

Your cursor on screen is the Evil Twin one. To use another, call `set_agent_cursor_theme`.
`stack/cursor/check/check.py` tests all of this on a made-up window that sits off-screen.

## Which click tool to use

| Target | Use |
|---|---|
| reCAPTCHA **checkbox** | Freefall `click` works, cua-driver `click` works |
| reCAPTCHA **image grid tiles / VERIFY** | **cua-driver `click` only** (Freefall `click` returns `(ok)` and changes nothing) |
| Page buttons ("Next", "Continue", "Submit") | cua-driver `click` at the button rect (get the rect over CDP) |
| Native app UI, typing | Freefall (`freefall_act ["click X Y"]`, `type "…"`), or cua-driver `element_index` |

## cua-driver: the call shapes

```bash
CUA="$(command -v cua-driver)" || { echo "cua-driver not on PATH — run stack/cursor/setup-cua.sh"; exit 1; }
S=EvilTwin-IG

# 1. session (theme swatch + label chip)
$CUA call start_session '{"session":"EvilTwin-IG","cursor_theme":{"theme_id":"com.midnightdev.eviltwin","reduced_motion":"off"},"cursor_badge":{"show_session_label":true}}'
$CUA call set_agent_cursor_theme '{"session":"EvilTwin-IG","theme_id":"com.midnightdev.eviltwin","reduced_motion":"off"}'   # needed if the session was revived

# 2. window screenshot (also returns the AX tree)
$CUA call get_window_state '{"pid":37560,"window_id":25530,"session":"EvilTwin-IG","include_screenshot":true,"screenshot_out_file":"/tmp/shot.png"}'

# 3. background click — x,y are pixels in that screenshot (the 960x1042 window image, toolbar included)
$CUA call click '{"pid":37560,"window_id":25530,"session":"EvilTwin-IG","x":346,"y":505,"delivery_mode":"background"}'
```

- `click` returns `effect: "unverifiable"` or `"suspected_noop"` — that is normal;
  confirm by screenshot, not by the return value.
- End the session when done: `$CUA call end_session '{"session":"EvilTwin-IG"}'`.
- `cua-driver list_windows` gives `pid`, `window_id`, `bounds` (screen points).

## Coordinate spaces (memorise this table)

| Space | Add this to get to… |
|---|---|
| **Page viewport** (`getBoundingClientRect()`, CDP) | `window.screenX` / `window.screenY + (outerHeight - innerHeight)` → screen points. For Chrome this window: toolbar = 87 px (`outerHeight 1042 − innerHeight 955`). |
| **Window screenshot** (`get_window_state` PNG, 960×1042) | = page coords + `(0, 87)` (toolbar). This is what cua-driver `click {x,y}` takes. |
| **Freefall frame** (the JPEG `freefall_observe` returns) | In Private-app capture of Chrome it is 976×1050 = the window screenshot + 8 px shadow each side → `frame = window_shot + (8, 8)` ⇒ `window_shot = frame − (8, 8)`. |
| **Screen points** | window screenshot = screen − `(window.x, window.y)` (for the demo window: `(41, 38)`). |

## Recipe: solve a reCAPTCHA v2 from a session (checkbox → tiles → VERIFY → Next)

The challenge lives ~60–120 s. **Do it in one script, no human turn between
steps.** Every extra vision round-trip risks "Verification challenge expired".

1. **Tick the checkbox** with a cua-driver background click at its screenshot
   position (or a Freefall click).
2. **Read the challenge geometry from the DOM** (don't OCR the grid):

   ```python
   # CDP: find the challenge frame (out-of-process iframe) and read its tiles
   import json, urllib.request
   from websockets.sync.client import connect

   TARGET = "instagram.com"   # URL fragment of the tab you are solving (or use its target id)
   tabs = json.load(urllib.request.urlopen("http://127.0.0.1:9223/json/list"))
   pages = [t for t in tabs if t["type"] == "page" and TARGET in t["url"]]
   if not pages:
       raise SystemExit(f"no Chrome tab matches {TARGET!r} — pass the page URL/ID you mean")
   tab = pages[0]
   ws = connect(tab["webSocketDebuggerUrl"], max_size=50 << 20)
   # helper: send(method, params, session) → result; attach(tid) → sessionId
   bf = [t for t in send("Target.getTargets")["targetInfos"]
         if t["type"] == "iframe" and "api2/bframe" in t["url"]][0]
   s = send("Target.attachToTarget", {"targetId": bf["targetId"], "flatten": True})["sessionId"]
   text = ev(s, "document.body.innerText")            # "Select all images with <X>"
   geom = ev(s, """JSON.stringify({
     tiles: [...document.querySelectorAll('.rc-imageselect-tile')].map(td => {
       const b = td.getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; }),
     btn: (() => { const v = document.querySelector('#recaptcha-verify-button');
       const b = v.getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; })() })""")
   ```

   The grid is always 3×3 (or 4×4 on hard challenges), tiles 96 px, at bframe
   local `x = 5/101/197`, `y = 125/221/317` (the returned rects give the truth).
   VERIFY is `#recaptcha-verify-button` (local 192,428,100,42).
3. **Map bframe-local → window-screenshot px.** The popup is drawn over the
   widget: for the 960×1042 demo window it was `window = local + (197, 332)`
   (i.e. page = local + (197, 245)). Sanity check once: crop the window
   screenshot at one computed tile rect and look at it — if it isn't a photo
   tile, adjust the offset before clicking.
4. **Screenshot → contact sheet → one vision call.** `get_window_state` with
   `screenshot_out_file=/tmp/shot.png`, cut **every** tile rect the geometry
   returned into one contact sheet (9 tiles → 3×3, 16 tiles → 4×4; derive the
   grid from `len(tiles)`), number them row-major `0 … len(tiles)-1`, and ask a
   vision model "which numbered tiles contain <X>? numbers only". (Labels on
   the sheet may shift tiles slightly — map the chosen indices back to the
   returned rect order.)
5. **Click the matching tiles, then VERIFY**, all with cua-driver `click`
   `delivery_mode: "background"`, 0.3 s apart. Wait ~2.5 s and screenshot:
   green check = solved.
6. **Click the page's primary button** ("Next", "Continue", "Submit") — get its
   rect from the top document over CDP (`document.querySelectorAll('button')`,
   pick by innerText, `getBoundingClientRect()` → +87 for the window
   screenshot) and click it with cua-driver.

Worked example (2026-12-28, Instagram "Help us confirm it's you" on
`sirendomsyou`): checkbox window `(164, 487)`; instruction "motorcycles";
tiles 1, 3, 8 (0-based); then VERIFY and `Next` at window `(473, 785)` →
"Email Sent".

## Pitfalls

- **Freefall `click X Y` on a reCAPTCHA tile reports `(ok)` and nothing
  changes.** Use cua-driver. (The checkbox sometimes reacts to Freefall.)
- **Cap your attempts.** A Freefall `(ok)` is not feedback: verify the tile
  caught a checkmark in the screenshot, and if two challenges in a row end
  without a green check, stop and report (or fix the click path) instead of
  re-clicking the checkbox forever. A site that refuses desktop logins will
  never pass, whatever the captcha does.
- **cua-driver clicks are not gated by Freefall.** They act immediately —
  Freefall being in dry-run does not stop them. Use Freefall when you want its
  safety gate to decide; use cua-driver directly for web widgets where
  Freefall's click doesn't register.
- **CDP `Input.dispatchMouseEvent` also misses the tiles.** CDP is for reading.
- **`get_window_state` screenshot sizes**: 960×1042 (window incl. toolbar) vs
  Codex's 960×955 viewport screenshot — the 87 px difference is the tab strip.
  Mixing them up is the classic miss-by-one-row bug.
- **Challenge expiry**: seen both 60 s and ~120 s. If the screenshot shows
  "Verification challenge expired. Check the checkbox again." → click the
  checkbox again and restart the recipe from 2 (budget ~10 s per attempt).
- **`freefall` MCP in dry-run** (`(ok, simulated)`): the app is offline — see
  the `freefall-desktop-agent` skill.
- **Freefall app overlay** (companion pill) can land in screen recordings;
  it is not part of Evil Twin's cursor.
- The Evil Twin cursor chip ("Evil Twin") only shows for ~2 s after reveal
  (cua-driver behaviour); `cua-driver config set cursor.badges verbose` must be
  set for the chip to draw at all.

## Where things live

- `demo/run_captcha.py` — the scripted demo (Chrome reCAPTCHA demo page).
- `demo/build_cursor_theme.py` — builds the `com.midnightdev.eviltwin` cursor theme.
- `docs/HOW-IT-WORKS.md` — architecture, patches, coordinate spaces.
- Hermes skill `freefall-desktop-agent` → `references/captcha-and-web-clicks.md`
  (same recipe, loaded with the skill).
