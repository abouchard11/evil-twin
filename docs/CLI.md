# The `eviltwin` command

`install.sh` links `bin/eviltwin` into `~/.local/bin/eviltwin`. The core CLI uses
the Python 3.9+ standard library and talks to the cua-driver daemon, so every press
is a **background** press: the real pointer never moves, and the Evil Twin
cursor shows where the work is happening.

```bash
eviltwin doctor                                   # is the stack working?
eviltwin windows --app "Google Chrome"            # pid, window_id, size, title
eviltwin see --app Terminal --out /tmp/t.png      # the window's text + a screenshot
eviltwin click --app "Google Chrome" --text "Submit"
eviltwin click --app "Google Chrome" --x 480 --y 310   # window-screenshot pixels
eviltwin type  --app "Google Chrome" "hi@example.com" --into Email
eviltwin press --app "Google Chrome" return
eviltwin recipes                                  # list the bundled recipes
eviltwin run recaptcha-demo                       # run one, with a transcript
eviltwin serve --port 8787                        # the console (browser or phone)
eviltwin report --client --out report.html        # Studio scoreboard from the run transcripts
```

## doctor

Prints one line per piece — cua-driver binary and daemon, Accessibility and
Screen Recording, the Evil Twin cursor theme, cursor badges, the optional
Freefall brain on `127.0.0.1:8765`, and whether a vision model key is set.
Exit code 0 means nothing failed. `--json` gives the same rows as data.

```
eviltwin 1.0.0 — doctor

  ✓  platform                 macOS 26.7.4
  ✓  cua-driver               0.82.1 at …/cua-driver
  ✓  cua-driver daemon        daemon up, health ok, v0.82.1
  ✓  accessibility            Accessibility is granted.
  ✓  screen recording         Screen Recording is granted.
  ✓  Evil Twin cursor theme   com.midnightdev.eviltwin installed
  ✓  cursor badges            cursor.badges = 'verbose'
  !  Freefall brain           not running (optional — only needed for freefall_run_task / MCP)
  ✓  vision model key         set (image-grid captcha can use a vision model)

ready, with warnings.
```

## windows, see, click, type, press

Every window command resolves the window the same way:

| flag | meaning |
|---|---|
| `--app NAME` | app whose name contains NAME (the window Chrome, Terminal, …) |
| `--title-contains TEXT` | narrow by part of the window title |
| `--pid N` / `--window-id N` | an exact window (both, for `see`/`click`/`type`/`press`) |

When several windows match, the on-screen one is used and the choice is printed
on stderr; pass `--window-id` to pick another.

- `see` prints the window's text in a tree (`- [2] AXButton "Send" [actions=[press]]`);
  `--query robot` narrows to matching rows; `--out file.png` saves the screenshot;
  `--limit N` caps the lines. It reads with EvilTwin's limits (100,000 elements,
  200 levels) so big windows are not cut short.
- `click --text LABEL` finds the element by its name (exact match wins over a
  substring; `--role AXButton` / `AXCheckBox` / `AXTextField` narrows it;
  `--nth N` picks among matches) and presses it with an AX action. Add
  `--delivery-mode foreground` only when background input is refused.
- `click --x N --y N` clicks at **pixels of that window's screenshot** (what
  `see --out` or the console shows — not screen points). Use this for things
  AX cannot press (reCAPTCHA image tiles, canvas buttons).
- `type TEXT --into Label` presses the field first, then types; without
  `--into` it types into the focused field. Background typing never steals focus.
- `press return` / `tab` / `escape` / `space` / arrows, `--modifiers cmd,shift`.

`click`, `type` and `press` exit 1 when the driver refused the input (for
example `no_focused_text_input`), so scripts can branch on it.

## Recipes

A recipe is a JSON file: a target window, optional `vars`, and a list of steps.
`eviltwin recipes` lists the ones in `recipes/`, `$EVILTWIN_RECIPES`
(colon-separated folders) and `~/.config/eviltwin/recipes/`. `eviltwin run NAME`
(or a path) runs one and writes a transcript to
`~/.local/state/eviltwin/runs/<id>.json` (`--no-save` turns that off).

```json
{
  "name": "send-a-note",
  "title": "Fill the contact form and send it",
  "description": "For a Chrome window at example.com/contact",
  "session": "Evil Twin",
  "target": { "app": "Google Chrome", "title_contains": "Contact" },
  "vars": { "email": "you@example.com" },
  "steps": [
    { "type_text": { "role": "AXTextField", "name": "Email", "text": "{{email}}" } },
    { "click": { "role": "AXButton", "name": "Send" }, "expect": [{ "text": "Thanks" }] },
    { "wait": { "seconds": 1.5 } },
    { "shell": { "run": "say sent" } },
    { "log": "sent as {{email}}" }
  ]
}
```

### Step forms

- `{"<tool>": {args}}` — any cua-driver tool (`click`, `double_click`,
  `right_click`, `drag`, `scroll`, `set_value`, `type_text`, `press_key`,
  `hotkey`, `invoke_menu`, `zoom`, …). Its args go to the driver as they are.
  `click`/`type_text`/`press_key` accept `role` + `name` instead of an
  element token: the driver looks the element up fresh for that step.
- `{"tool": "<tool>", "args": {…}}` — the same thing, when you want the tool
  name on its own key (handy from templates).
- A step can carry `"expect": [{…}]` and/or `"wait_for": {…}` — the driver
  checks them before/after the action, and a failed check fails the step.
  `{"expect": [{"text": "Saved"}]}` on its own is a check-only step.
- `"continue_on_error": true` on a step (or at the top of the recipe) keeps
  going after a failure and makes the run fail at the end.

### Engine steps (things one driver call cannot do)

| step | what it does |
|---|---|
| `{"wait": {"seconds": 2}}` | pause |
| `{"log": "message"}` | put a line in the transcript |
| `{"window": {"app": "…", "title_contains": "…"}}` | re-pick the target window (a dialog or new tab opened) |
| `{"captcha": {"submit_label": "Submit", "timeout": 110}}` | hand the window to `demo/run_captcha.py`: tick → read an image grid with the vision model → click tiles → VERIFY → Submit. `cells: "1,4,7"` solves a grid by hand instead of calling a model. |
| `{"shell": {"run": "say done"}}` | run a command after the run (a notification, a webhook, a `mv`) |
| `{"guarded_press": {"label": "Select 4827", "seconds": 15}}` | window-bound AX press guarded by OCR + Accessibility reads (Swift helper; see `docs/GUARDED-PRESS.md`) |
| `{"jev_payout_demo": true}` | local Jev payout pilot (needs `EVILTWIN_PAYOUT_TRIAL=<new dir>`; see `demo/payout_trial.py`) |

### Variables

`{{name}}` is filled from `--var name=value` (repeatable) on top of the
recipe's `"vars"`. `{{env:NAME}}` reads an environment variable — keep secrets
there. A missing variable stops the run before any click, with the name in the
error.

### Exit code and output

`0` only when every step passed. `--json` prints the whole transcript (window,
per-step ok/message, notes) as one JSON object; `--quiet` prints nothing but
the final line.

## Console

### Pair an iPhone

On trusted home Wi-Fi, run `eviltwin serve --qr` on the Mac. Scan the Mac's QR window with Camera and open the link in Safari. The default interface is en0. For a different interface or a private Tailscale connection, pass `--host` followed by that interface's IPv4 address. Requires macOS with Xcode Command Line Tools. Never forward this port to the public internet. HTTP on local Wi-Fi is unencrypted.

Anyone who scans first gets full console control, including screenshots and running recipes. Keep the QR private. The invitation works once for two minutes from startup. The paired tab has access for up to eight hours. Control-C stops the console and revokes access immediately. Restart to pair again. Hiding the code only hides the window.

### First workflow

Run `eviltwin activation` for the local JSON status. The first successful saved run with at least one step creates `activation.json` beside the runs directory. It contains only the event, completion time, activation flag and source (phone, console or CLI). This measures the first qualifying run after upgrade per state directory. No historical backfill or external analytics. Failures, the website simulation and `--no-save` do not count.

### Build the native installer

On a Mac with developer tools, run `bash mac/build.sh` from a committed checkout. Unzip `dist/EvilTwin-Installer.zip` and launch **Install Evil Twin.app**. The app bundles the current revision and runs the existing user-level setup. It needs network access for dependencies. Review the install log under ~/Library/Logs, set your model keys, open Freefall and approve its permissions before trying a recipe. The optional Pair iPhone button opens Terminal to keep the console visible. This is an ad-hoc signed test build. Public distribution requires Developer ID signing and notarization.

### Manual console

```bash
eviltwin serve --port 8787            # http://127.0.0.1:8787/?token=<random>
eviltwin serve --host 192.168.1.20   # reachable on your LAN (phone)
```

A one-page dark console: the windows on this Mac, a **Look** button that shows
a window's screenshot, the recipes as **Run** buttons, and the latest run's
transcript (steps, ok/failed, the driver's message), updated live. It is the
same `eviltwin` on the other end. The token is in the URL; every API call
needs it (`?token=` or `X-EvilTwin-Token`), and anything wrong is a 401.

| route | |
|---|---|
| `GET /api/state` | health, windows, recipes, recent runs |
| `GET /api/shot?pid=&window_id=` | PNG screenshot of that window |
| `POST /api/run` | `{"recipe": "name", "vars": {…}}` → starts a run, returns it |
| `GET /api/run?id=` | that run's transcript (poll until `running` is false) |

Put it on your phone by binding the Mac’s private IPv4 address on your home network or a Tailscale
address — it is a plain HTTP server with a shared token, so do not expose it
straight to the internet.

## Harris County

Check a saved list of lots against the [County Clerk's public property index](https://www.cclerk.hctx.net/Applications/WebSearch/RP.aspx).
You need Google Chrome, Python 3.9+ and Git on your Mac. You can use the monitor without installing the desktop stack.

**Set up once** in Terminal. If you have the repository, open its folder and skip the first two lines.

```sh
git clone --depth 1 https://github.com/abouchard11/evil-twin.git ~/evil-twin
cd ~/evil-twin
python3 -m venv .venv
.venv/bin/python -m pip install playwright
```

**Try the sample** from that folder. Use a fresh `~/Harris-demo` directory. Both commands below contact the Clerk.

```sh
.venv/bin/python bin/eviltwin harris --workspace ~/Harris-demo --demo
.venv/bin/python bin/eviltwin harris --workspace ~/Harris-demo
open ~/Harris-demo/report.html
```

The second command repeats the same June 2025 searches. The default scan reads the public index only. A successful index scan can still have missing PDFs. If you have authorized copies, save them in `originals/` using the names in `expected-pdfs.txt`. The next scan marks matching local PDFs for review.

**Use your own list** in a separate folder. Save the [marketplace](https://eviltwin.midnightdev.dev/market/harris-county.html) template as `~/Harris/watchlist.csv`. Give each row a unique label and the Clerk's subdivision and lot. Include block and section when available. Search terms go to the Clerk. Your source sheet stays intact.

```sh
.venv/bin/python bin/eviltwin harris --workspace ~/Harris
open ~/Harris/report.html
```

Use the same scan command next time. The first scan starts seven days back and saves that start date. Subsequent checks reread the window through today in Houston. `--to` freezes the cutoff across runs. Use `--from YYYY-MM-DD` alone to resume a moving cutoff. See [watchlist format, search limits and review steps](HARRIS-COUNTY.md).

**Optional PDF check** for an existing watchlist. Install the PDF reader once, then sign in directly on the Clerk's site in the Chrome window that opens. Use a private Mac workspace. Each workspace uses a dedicated Chrome profile with the Download PDFs setting enabled. Leave passwords and verification codes out of commands and files.

```sh
.venv/bin/python -m pip install pypdf
.venv/bin/python bin/eviltwin harris --workspace ~/Harris --sign-in
```

For the next check, use `.venv/bin/python bin/eviltwin harris --workspace ~/Harris --pdfs`. This checks existing copies and tries the Clerk's free viewer for missing files. It never orders or pays for copies. Files are organized by filing number under `originals/`. Review the report and `review.csv` if a file is unavailable, changed or needs sign-in. A pending PDF returns a nonzero status even if the index updated. Successful reuse of saved PDFs alone cannot establish that the Clerk will still allow a new download.

**Optional Friday check** after reviewing a manual run. Only run the next command if you want to install or replace the job. It uses this checkout and Python environment while you are logged in.

```sh
.venv/bin/python bin/eviltwin schedule add harris-friday --harris-workspace ~/Harris --days fri --at 09:00
```

This runs at 9 a.m. Mac local time. Append `--pdfs` to the schedule command to include PDF checks. Scheduled runs cannot start an interactive sign-in. If the Clerk requires one, use the manual `--sign-in` command again.

Keep the folder, checkout and environment in place. Run the schedule command again with a different time to change it. Check `schedule list` for load status and `~/Library/Logs/eviltwin-harris-friday.log` for the last scan. Use `.venv/bin/python bin/eviltwin schedule remove harris-friday` to stop. The marketplace only remembers your shortcut. The Mac handles scheduling.

To check the download flow offline, run `.venv/bin/python tests/harris_browser.py`. It uses generated files and a temporary Chrome profile, with no sign-in.

## Schedule

A recipe can run on a timetable — launchd does the timing, so it works while
you're away (the Mac must be awake; launchd starts it at the next chance after
sleep).

```bash
eviltwin schedule add morning-leads --recipe daily-leads --at 08:30
eviltwin schedule add weekday-report --recipe report --at 09:00 --days mon,wed,fri
eviltwin schedule add watch --recipe check-inbox --every 2h
eviltwin schedule list
eviltwin schedule remove morning-leads
```

Each job is a LaunchAgent at
`~/Library/LaunchAgents/dev.midnightdev.eviltwin.<name>.plist`; it is loaded
straight away and again at every login. The recipe's own output goes to
`~/Library/Logs/eviltwin-<name>.log` and its transcript to the usual runs
folder. `--var key=value` stores a variable in the job. `--no-load` writes the
file without loading it (it loads at next login).

The Harris County job receives only `PATH` and `HOME` from the CLI. A recipe gets `PATH`, `HOME`, `EVILTWIN_STATE`
and every `EVILTWIN_*` variable you had exported when you ran `schedule add`
(so `EVIL_TWIN_VISION_API_KEY`, `EVILTWIN_RECIPES` travel with it). The plist is
written `0600` because `--var` values sit in it in clear text.

## Report (Studio scoreboard)

`eviltwin report` turns the transcripts in `~/.local/state/eviltwin/runs/` into one
static HTML page — the Studio pilot scoreboard: runs per day, estimated time savings,
error rate, a 7-day bar chart, before/after, per-workflow rows and the recent
run receipts. The page is styled with the vendored Armature kit
(`report/armature/`, MIT) inlined, so the file works offline and can be sent to a
client as-is.

```bash
eviltwin report --client --out report.html            # client-facing page
eviltwin report --client "Smile Dental" --out report.html
eviltwin report --out internal.html                   # internal view (same numbers)
eviltwin report --runs ~/some/runs --days 14 --manual-minutes 8 --out report.html
```

| flag | meaning |
|---|---|
| `--client [NAME]` | client-facing page; optional client name shown in the title and headline (defaults to `Client`) |
| `--out PATH` | where to write the HTML (default `report.html`) |
| `--runs DIR` | folder of run transcripts (default `$EVILTWIN_STATE/runs`) |
| `--days N` | days in the bar chart and runs/day average (default 7, max 31) |
| `--manual-minutes N` | minutes a person needs per check without Evil Twin (default 6) |
| `--title TEXT` | override the page title |
| `--og-image URL` | absolute URL for the social preview image (default `https://eviltwin.midnightdev.dev/report/og.png`) |

How the numbers are computed (all from transcripts, nothing else):

- **runs/day** — runs in the last `--days` days ÷ `--days`.
- **estimated time savings** — (passed runs × `--manual-minutes`) − measured machine time
  (sum of `finished − started`). The estimate can be negative. It excludes the three guided Pro templates.
  A passed run means the steps executed. Verify the actual result separately.
- **error rate** — failed runs ÷ all runs.
- **before/after** — the manual baseline against measured machine time.
- **7-day bars** — passed (accent) and failed (muted) counts per day, last day is today.

The kit credit stays in the output (`/*! Armature v1.0 — MIT … */` and the
footer). Every page also carries the Evil Twin favicon (inline SVG + 32 px PNG +
180 px apple-touch-icon, all data URIs so the file stays self-contained) and
OG/Twitter card tags (title, description, 1200×630 image, `summary_large_image`).
A demo built from the sample transcripts is live at
<https://eviltwin.midnightdev.dev/report/demo.html> (`report/demo.html` in the repo).

## License (Pro)

```bash
eviltwin license activate ET-PRO-XXXX-XXXX-XXXX   # binds the key to this Mac (~/.config/eviltwin/license.json, 0600)
eviltwin license status                            # plan, solves used this month, device
eviltwin license deactivate                        # frees the key for another Mac
```

With an activated Pro key the hosted Evil Twin Vision works with no API key. `doctor` shows it as `vision key: hosted Evil Twin Vision via the Pro licence`. Claim a key at <https://eviltwin.midnightdev.dev/account.html>.

## Tests

```bash
python3 tests/test_eviltwin_unit.py          # no driver needed (CI runs this)
python3 tests/test_eviltwin_live.py          # builds an off-screen window and drives it (needs clang + cua-driver)
python3 tests/test_harris_county.py          # Harris County monitor (CI)
python3 tests/test_jev_payout.py             # Jev payout pilot helpers (CI)
node --test tests/file_check.mjs tests/packs.mjs tests/auth_codes.mjs   # packs, file checker, sign-in codes (CI)
node tests/guide.mjs                         # marketplace catalogue consistency (CI)
tests/guarded_sales.py <new-dir>            # guarded_press fixture (needs swiftc + cua-driver)
tests/market_browser.py tests/market_simulation.mjs  # marketplace browser/simulation checks
```
