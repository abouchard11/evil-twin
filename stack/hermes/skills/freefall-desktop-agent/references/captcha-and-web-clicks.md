# Captchas & web widgets — the proven click path

(Also at `~/projects/evil-twin/docs/AGENT-GUIDE.md`.)

- **cua-driver `click`** is the tool that works for web widgets (reCAPTCHA tiles,
  VERIFY, buttons). **Freefall `click X Y` reports `(ok)` on tiles and changes
  nothing**; CDP `Input.dispatchMouseEvent` also misses them.
- cua-driver `click {pid, window_id, session, x, y, delivery_mode:"background"}`
  takes **window-screenshot pixels** (`get_window_state ... screenshot_out_file`
  → 960×1042 image incl. toolbar). Page viewport coords (CDP
  `getBoundingClientRect()`) → window screenshot = + `(0, 87)` toolbar on this
  Chrome window (outerHeight 1042 − innerHeight 955).
- Freefall frame in Private-app capture of Chrome = window screenshot + 8 px
  shadow each side (976×1050): `window_shot = frame − (8, 8)`.
- **Read challenge geometry from the DOM, not OCR:** CDP `Target.getTargets` →
  the `iframe` target whose URL contains `api2/bframe` → `Target.attachToTarget
  {flatten:true}` → `Runtime.evaluate` in that session:
  `document.body.innerText` (instruction) and
  `[...document.querySelectorAll('.rc-imageselect-tile')]` rects (96 px tiles at
  local x 5/101/197, y 125/221/317; 4×4 on hard challenges) plus
  `#recaptcha-verify-button` (local 192,428,100,42).
- **Map bframe-local → window screenshot**: popup is drawn over the widget; for
  the 960×1042 demo window the offset was **+ (197, 332)**
  (page = local + (197, 245)). Crop one tile first to verify the offset.
- **Flow in one script** (expiry 60–120 s — no human turn between steps):
  cua click checkbox → CDP read tiles → screenshot → numbered contact sheet of every returned tile
  (3×3 or 4×4, row-major 0…N−1) → one vision call ("which numbered tiles contain X?") → cua click tiles →
  cua click VERIFY → screenshot (green check?) → CDP read the page's primary
  button rect ("Next"/"Continue"/"Submit") → cua click it.
- "Verification challenge expired. Check the checkbox again." → click the
  checkbox and restart at the CDP read; budget ~10 s per attempt.
- **Cap attempts: two challenges in a row with no green check → stop and
  report** (Freefall `(ok)` is not feedback — screenshot-verify a selected
  tile). Looping on the checkbox burns 10+ minutes per turn.
- Chrome CDP: `http://127.0.0.1:9223/json/list` (evil-twin-demo profile,
  `~/.hermes/profiles/ou-test/cache/evil-twin-demo/chrome-profile`).
- Session: `cua-driver call start_session '{"session":"S","cursor_theme":{"theme_id":"com.midnightdev.eviltwin","reduced_motion":"off"},"cursor_badge":{"show_session_label":true}}'`
  + `set_agent_cursor_theme` after a revive; end with `end_session`.
- Worked example (Instagram reset captcha, 2026-12-28): checkbox window
  (164,487); "motorcycles"; tiles 1,3,8; VERIFY; Next at (473,785) → Email Sent.
