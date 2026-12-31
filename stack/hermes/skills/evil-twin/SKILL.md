---
name: evil-twin
description: Use when an agent drives a Mac window with Evil Twin.
version: 1.0.0
author: Alex Bouchard
license: MIT
metadata:
  hermes:
    tags: [evil-twin, macos, desktop-control, cli, recipes, console, mcp]
    related_skills: [freefall-desktop-agent, mac-screen-control]
---

# Evil Twin — the `eviltwin` command

## When to Use

Use when a job needs a Mac window read or pressed **in the background** — the
real pointer stays where the owner left it, and the Evil Twin cursor shows the
work. It wraps the cua-driver CLI, so it is also the fast path when Freefall is
in dry-run or when a web widget ignores Freefall/CDP clicks.

The stack: `eviltwin` CLI (`bin/eviltwin`, stdlib Python), cua-driver 0.82.1
(background clicks + the `com.midnightdev.eviltwin` cursor), optional Freefall
(planner + safety gate, MCP). Repo: `~/projects/evil-twin`. Full reference:
`docs/CLI.md`; the captcha recipe and coordinate tables: `docs/AGENT-GUIDE.md`.

## Procedure: do the job

```bash
eviltwin doctor                                   # every piece: pass / warn / fail
eviltwin windows --app "Google Chrome"            # pid, window_id, title, size
eviltwin see --app "Google Chrome" --out /tmp/w.png
eviltwin click --app "Google Chrome" --text "Submit" --role AXButton
eviltwin click --app "Google Chrome" --x 480 --y 310   # window-screenshot pixels
eviltwin type  --app "Google Chrome" "hi@example.com" --into Email
eviltwin press --app "Google Chrome" return
```

1. **Read first.** `eviltwin see --app X` (or the console). A click by name looks
   the element up fresh, so use `--text` for AX-pressable things (exact name
   wins over a substring; add `--role` when a static text shares the word).
2. **Tiles and canvases do not AX-press.** For a reCAPTCHA image grid, a
   Cloudflare Turnstile checkbox or a canvas button, click by window-screenshot
   pixels: `eviltwin click --app X --x N --y N`. Pixels come from `see --out`
   or the console's Look; they are window pixels, not screen points.
3. **Verify, don't repeat.** `click` answers `effect: "unverifiable"` for AX
   presses. Run `see` again (or `run` a recipe with `"expect": [{"text": "…"}]`)
   before clicking the same thing twice; a repeat can toggle a checkbox off.
4. **Captcha:** `eviltwin run recaptcha-demo` (or a recipe with
   `{"captcha": {"submit_label": "Submit"}}`) hands the window to
   `demo/run_captcha.py`: tick → grid → VERIFY → Submit. It needs
   `EVIL_TWIN_VISION_API_KEY` (or `OPENAI_API_KEY`) for the image grid, or
   `"cells": "1,4,7"` to solve by hand. The challenge expires in ~60–120 s, so
   do it in one script.

## Recipes (repeatable jobs)

A recipe is JSON: `target` window, `vars`, `steps`. Save it to
`~/.config/eviltwin/recipes/` or pass a path.

```json
{
  "name": "send-a-note",
  "target": { "app": "Google Chrome", "title_contains": "Contact" },
  "steps": [
    { "type_text": { "role": "AXTextField", "name": "Email", "text": "{{email}}" } },
    { "click": { "role": "AXButton", "name": "Send" }, "expect": [{ "text": "Thanks" }] },
    { "wait": { "seconds": 1.5 } },
    { "log": "sent as {{email}}" }
  ]
}
```

- `eviltwin run NAME --var email=a@b.c` → transcript in
  `~/.local/state/eviltwin/runs/`; exit 0 only if every step passed. `--json`
  prints the transcript as one JSON object.
- Engine steps: `wait`, `log`, `window` (re-pick the target after a dialog or
  new tab), `captcha`, `shell` (`say done`, a webhook, …).
- `"continue_on_error": true` at the top of the recipe runs every step.

## Console and schedules (paid-tier features, in the same CLI)

```bash
eviltwin serve --port 8787                    # prints a URL with a ?token=...
eviltwin schedule add morning --recipe NAME --at 08:30
eviltwin schedule add watch --recipe NAME --every 2h
eviltwin schedule list
```

`serve` shows the Mac's windows, a screenshot on demand, Run buttons for every
recipe and the live transcript — a browser or phone on the same network
(`--host 0.0.0.0`, shared token, never expose straight to the internet).
`schedule` writes a LaunchAgent `dev.midnightdev.eviltwin.<name>` that runs the
recipe at the time given; log at `~/Library/Logs/eviltwin-<name>.log`.

## Pitfalls

- **`type` with no `--into` needs a focused text field**; otherwise the driver
  refuses (`no_focused_text_input`) and the command exits 1. Pass `--into` (the
  field's name) or click the field first.
- **Several windows match** `--app`: the on-screen one is used and the choice
  is printed on stderr. Pass `--window-id` to pick another.
- **Background clicks go to the app under the point.** If another window covers
  it, the action reports ok and the target never changes — the console's Look
  or `cua-driver list_windows` on-screen order tells you what is in front.
- **`doctor` warnings are fine:** a missing Freefall brain only matters for
  Freefall's planner/MCP; a missing vision key only matters for image grids.
- **Never print a provider key.** Vision keys come from the environment
  (`EVIL_TWIN_VISION_API_KEY`); recipe secrets can use `{{env:NAME}}`.
- **Check mode before trusting Freefall:** the CLI does not use Freefall's
  gate; its clicks are live immediately. Freefall in `dry-run` is separate.
