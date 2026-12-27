# Evil Twin — handoff (start here)

What: open-source the computer-use stack as `github.com/abouchard11/evil-twin`, record the dual-window captcha demo, launch for ≥500 GitHub stars. Full plan: `docs/PLAN-2026-12-27.md`.

## Decisions (Alex, 2026-12-27)

- **Repo:** `abouchard11/evil-twin`, MIT (Alex Bouchard + contributors), full credit to upstream **Hermes** (Nous Research), **Freefall** (Walid Boulanouar / contributors), **cua-driver** (Cua AI / trycua) — all MIT.
- **Scope:** the integration stack — our Freefall 0.2.0 mods (`fix/jev-images-header` e23a815: change-rects, idle CPU, Jev images header; plus optional `always_ask` switch from `local/shared-use-1227` e03a203), cua-driver blue agent-cursor overlay setup, Hermes MCP wiring, demo page, `run_captcha.py`, recorder/editor scripts, the two skills.
- **Hook:** “Your agent uses your Mac while you keep using it.” Background events never move the real pointer; blue agent cursor (arc → loop → ripple-click) solves a real reCAPTCHA while the person types in another window.
- **Video:** dual-window proof, 1920×1080 60 fps capture → 30 fps export, ~60–75 s, no voice, captions + end card. Left: clean Chrome demo window + blue cursor; right: dark text window where the real pointer types. 3–6 takes.
- **Publishing:** build + record + all copy first; **Alex approves everything before anything goes public.**
- **Launch:** default Tue Dec 29, 2026, 9:00 AM ET (confirm with Alex): Show HN → X thread → LinkedIn → Reddit (spaced) → Treg → newsletter tips. Budget $0–35.
- **Alex still owes:** go-ahead / launch date, **Hacker News account** login, ~10-min recording window, X/LinkedIn/Reddit posting permission after approval.

## Live machine state (as of 2026-12-27)

- **Freefall:** rolled back to modded 0.2.0 — `~/dev/freefall` is on branch `fix/jev-images-header` (`e23a815`), app rebuilt from it, brain installed **editable** in `.venv` (0.2.0, 756-line gate, Jev header patch). Launchd `com.midnightdev.freefall-brain` + `com.midnightdev.freefall-client`, `mode=background`, `confirmations=false` in `~/.config/freefall/config.toml`, `confirmRisky=false`.
  - Saved 0.3.1 state for cherry-picking: branch `local/shared-use-1227` (`e03a203`, adds `always_ask` config switch); app bundle backup `~/.freefall/app-backup-031-1227/Freefall.app.bak`.
  - Background `click X Y` goes to the app under the screen point; set Private app capture (`captureMode app` + `privateApp`) for one-off jobs in an occluded app. Freefall 0.2.0 background keyboard needs a target app too.
- **Blue cursor:** cua-driver **agent cursor** overlay (theme `cua.default`, `signature_arc`, ripple/squish), NOT Freefall. `~/.hermes/profiles/ou-test/config.yaml` has `computer_use.no_overlay: false`. macOS Reduce Motion is ON → start daemon with `--cursor-reduced-motion off` or set `set_agent_cursor_theme {"session":…,"theme_id":"cua.default","reduced_motion":"off"}`.
  - **Daemon version trap:** Hermes `computer_use` (capture works) starts `/Applications/CuaDriver.app` **0.28.2** (contract 0.8.0) when no daemon runs; the 0.82.1 CLI rejects it. While that runs, use the 0.28.2 CLI (`/Applications/CuaDriver.app/Contents/MacOS/cua-driver`) for `call` commands (start_session, get_window_state, click, get_agent_cursor_state — all work). Or stop the daemon and keep one 0.82.1 daemon for everything. Hermes `computer_use` single `click` may block on an approval prompt (`BLOCKED: Action timed out without user response`) — use the CLI path.
  - Background pixel click: `x,y` are pixels of the PNG from `get_window_state`; `delivery_mode:"background"`; session stays alive ~20 s; `end_session` when done. Verify the real pointer with `swift /tmp/mousepos.swift`-style `NSEvent.mouseLocation`.
- **Captcha flow (tested twice):** Google reCAPTCHA v2 demo `https://www.google.com/recaptcha/api2/demo` in a Chrome window (new window via `~/projects/_ops/social-kit/new_tab.sh URL`, raise via `./front.sh WINDOW_ID`). AX shows `AXCheckBox "I'm not a robot"`; background click → either image grid (OCR instruction + tile centres, click tiles, click VERIFY at ~(515,872) in a 1366×1023 shot) or instant green check; click Submit → page reads **“Verification Success... Hooray!”**. Challenge expires ~2 min; re-read if it refreshes.
- **Chrome:** Alex's main Chrome pid 29509; social-kit at `~/projects/_ops/social-kit` (`tabs.sh`, `new_tab.sh`, `front.sh`, `run.sh W T file.js`). For the video use a clean dedicated Chrome profile window (no other tabs, bookmarks bar hidden).
- **Skills to copy into the repo:** `~/.hermes/profiles/ou-test/skills/desktop/freefall-desktop-agent` and `~/.hermes/profiles/ou-test/skills/mac-screen-control` (both hold the exact procedures above).
- **Keys:** OpenUncensored planner + TypeSafe Jev in `~/.hermes/.env` / `~/.hermes/profiles/ou-test/.env`; `gh` is logged in as `abouchard11` (scopes include repo); Firecrawl + Treg keys present. Never print secrets.

## Next steps

1. Scaffold the repo (see plan §2): README, LICENSE, NOTICE, `install.sh`, stack/, demo/, docs/, assets/.
2. Build the demo stage (Chrome demo profile window + right text pane) and a scripted `demo/run_captcha.py` (AX/OCR locator, grid loop, VERIFY, Submit, assert success text).
3. Record 3–6 takes with ffmpeg, pick best, edit captions/end card, export MP4 + GIF + poster + stills.
4. README + ARCHITECTURE + BENCHMARKS + social preview; preview page for Alex.
5. Send Alex preview + all launch copy for approval → then create public repo + launch.
