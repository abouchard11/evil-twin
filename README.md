<p align="left"><img src="assets/brand/logo.svg" width="84" height="84" alt="Evil Twin"></p>

# Evil Twin

**Your agent uses your Mac while you keep using it.**

A second, visible cursor that works the same desktop you're typing in — and never touches your mouse.

![Evil Twin demo — the blue agent cursor solves a reCAPTCHA while the real pointer keeps typing](assets/evil-twin.gif)

[61 s MP4 (1920×1080)](assets/evil-twin.mp4) · [poster](assets/poster.png) · [assets/README.md](assets/README.md)

Newer: [43 s DNS demo](https://eviltwin.midnightdev.dev/assets/share/evil-twin-dns-demo-16x9.mp4) — the blue cursor adds a real DNS record in a signed-in dashboard while the real pointer keeps typing. Site: <https://eviltwin.midnightdev.dev>

In the take: left, Chrome + the blue agent cursor solving a real reCAPTCHA v2; right, a text window where the real pointer keeps typing. The pointer never moves.

```bash
git clone https://github.com/abouchard11/evil-twin.git && cd evil-twin && ./install.sh
```

---

## What it is

Three MIT projects, glued into one shared-use desktop agent:

| Piece | What it does | Ours? |
|---|---|---|
| **[Freefall](https://github.com/walidboulanouar/freefall)** v0.2.0 (app + brain) | Plans a task with your model, checks each action against a safety gate, posts input **to the target process** (background CGEvent / AX) so the real pointer stays put. | Three patches on top (below). |
| **[cua-driver](https://github.com/trycua/cua)** | Draws the **blue agent cursor** overlay (arc → loop → ripple click) and can also click/read windows over its own API. | Setup script + `blue_click.py`. |
| **[Hermes Agent](https://github.com/NousResearch/hermes-agent)** | MCP client + skills + model keys. The agent calls Freefall's MCP server like any other tool. | MCP entry, agent contract, three skills. |

> We didn't build Hermes, Freefall or cua-driver. We made them work together as one shared-use desktop agent, wrote the patches they needed, and recorded the proof.

Bring your own model. The demo uses a planner (DeepSeek 4.1 Flash via OpenUncensored) and a safety decider (TypeSafe Jev). Any OpenAI-compatible provider works — see `stack/freefall/config.toml.example`.

---

## Why it's different

- **No pointer hijack.** Background clicks are posted to the target process (`CGEvent` to pid / AX press). The real pointer stays where you left it — `demo/run_captcha.py` records `NSEvent.mouseLocation` before and after a full run and prints the delta: **0 px**.
- **You can see the agent.** Its Evil Twin cursor (cua-driver's agent cursor with our theme) draws an arc → loop → ripple click where the agent is working, on screen, without moving your mouse. (macOS Reduce Motion hides the animation; the setup script turns it off for the daemon.)
- **It solves a real challenge.** Not a sandbox: a real Google reCAPTCHA v2 — checkbox → image grid → VERIFY → Submit → *"Verification Success... Hooray!"* — while a person types in another window.
- **Reproducible.** `demo/run_captcha.py` is the whole run, scripted: find the window, read the AX tree and screenshot, click, solve the grid, assert the success text.
- **One installer.** `./install.sh` pins Freefall v0.2.0, applies our patches, builds the app with a stable local signature, writes the config, wires the LaunchAgent, sets up cua-driver and prints the Hermes MCP snippet.

---

## Quickstart

**Requirements:** macOS 14+ (Apple Silicon or Intel), Xcode Command Line Tools (Swift 6), Python 3.11+ or `uv`, `git`. Permissions: Screen Recording, Accessibility, Input Monitoring (the installer tells you what's missing).

**Versions it was built and tested with:** Freefall **v0.2.0** (the installer checks that tag out, so upstream releases don't move it) and cua-driver **0.82.1** (`stack/cursor/setup-cua.sh` pins it with `CUA_DRIVER_RS_VERSION=0.82.1`; export a different value to move it).

```bash
git clone https://github.com/abouchard11/evil-twin.git
cd evil-twin
./install.sh            # Freefall v0.2.0 + patches + app, config, LaunchAgent, cua-driver
```

Then:

1. **Add model keys** to `~/.config/freefall/keys.env` (one `KEY=value` per line — see `stack/freefall/config.toml.example` for which names are read), then restart the brain so it picks them up:

   ```bash
   launchctl kickstart -k gui/$(id -u)/com.midnightdev.freefall-brain
   # then quit and reopen Freefall.app — the v0.2.0 app does not reconnect to a restarted brain on its own
   ```

   ```dotenv
   OPENUNCENSORED_API_KEY=...   # planner (OpenAI-compatible base URL in config.toml)
   TYPESAFE_API_KEY=...         # Jev safety decider
   ```

   The demo's image-grid classifier is separate from the brain: set `EVIL_TWIN_VISION_API_KEY` (or `OPENAI_API_KEY`) and optionally `EVIL_TWIN_VISION_MODEL` / `EVIL_TWIN_VISION_BASE_URL` in the shell that runs `demo/run_captcha.py`.

2. **Wire Hermes** — merge `stack/hermes/mcp.json` into your Hermes `config.yaml` (or `<profile>/config.yaml`) and copy the three skills:

   ```bash
   mkdir -p ~/.hermes/profiles/<profile>/skills
   cp -R stack/hermes/skills/freefall-desktop-agent stack/hermes/skills/mac-screen-control \
         stack/hermes/skills/evil-twin ~/.hermes/profiles/<profile>/skills/
   ```

   In `mcp.json`, replace `/Users/YOU` with your home directory (`$HOME`) and `/path/to/evil-twin` with the folder you cloned this into — or use the exact line `./install.sh` prints at the end.

   `stack/hermes/prompt.md` is the one-paragraph agent contract (shared-use, background, confirmations off).

3. **Start the app.** The installer's LaunchAgent starts the *brain* at login; open Freefall.app once yourself (it connects to the brain), and check:

   ```bash
   ~/.local/bin/freefall doctor
   cua-driver status
   ```

4. **Try the demo** on a visible Chrome window (with **View → Developer → Allow JavaScript from Apple Events** on for the automatic image-grid path):

   ```bash
   python3 demo/run_captcha.py --open https://www.google.com/recaptcha/api2/demo
   ```

   Grid tiles are read through the same-origin challenge iframe, so the google.com demo URL is the path that fully works unattended; the local `demo/page` page works for the checkbox and Submit flow (its reCAPTCHA iframe is cross-origin).

Run `./install.sh --help` for the flags (`--freefall-dir`, `--brain-only`, `--no-cua`, `--with-always-ask` on v0.3.1, …).

---

## The `eviltwin` command

`install.sh` links `bin/eviltwin` into `~/.local/bin/eviltwin`. The core commands use the Python standard library. The optional [Harris County monitor](docs/CLI.md#harris-county) uses Playwright and Chrome.

```bash
eviltwin doctor                              # is the stack working? one line per piece
eviltwin see --app Terminal --out /tmp/t.png # a window's text and screenshot
eviltwin click --app "Google Chrome" --text "Submit"
eviltwin type  --app "Google Chrome" "hi@example.com" --into Email
eviltwin run recaptcha-demo                  # a JSON recipe, with a transcript
eviltwin serve --port 8787                   # a console for your browser or phone (add --host 0.0.0.0 for the phone)
eviltwin report --client --out report.html   # Studio scoreboard from the run transcripts, styled with Armature
```

- **Recipes** are JSON: a target window, vars, and steps (`click`, `type_text`, `press_key`, `expect`, `wait`, `captcha`, `shell`, …). The bundled `recipes/recaptcha-demo.json` and `recipes/evil-twin-form.json` solve the real reCAPTCHA end to end; `recipes/` is yours to fill. Steps go through the driver in batches, a failed `expect` stops the run, and every run is written to `~/.local/state/eviltwin/runs/`.
- **The console** (`eviltwin serve`) lists the Mac's windows, shows a screenshot on demand, runs any recipe with one button, and streams the transcript — from a browser or a phone on your network.
- **Schedules** (`eviltwin schedule add … --at 08:30`) put a recipe on a launchd timetable: daily, on chosen weekdays, or every N minutes. It runs while you're away; the Mac stays yours.
- **The Studio scoreboard** (`eviltwin report --client --out report.html`) turns the transcripts in `~/.local/state/eviltwin/runs/` into one self-contained page: runs per day, estimated time savings against a manual baseline, error rate, a 7-day chart, before/after and the per-recipe and per-run receipts. It carries a vendored copy of the [Armature](https://armature.midnightdev.dev) design system (`report/armature/`, MIT) inlined, so the HTML works offline, plus the Evil Twin favicon (inline) and OG/Twitter cards (1200×630 card at `report/og.png`).
- Full reference: [docs/CLI.md](docs/CLI.md).

---

## Use it from an agent session

If an agent is told "use Evil Twin" on this Mac: **read
[docs/AGENT-GUIDE.md](docs/AGENT-GUIDE.md) first.**

- **Freefall MCP** (`freefall_observe` / `freefall_act`) sees a frame and clicks
  inside the target app without moving the real pointer — the default for app UI
  and typing.
- **cua-driver** (`cua-driver call click {pid, window_id, session, x, y,
  delivery_mode:"background"}`) takes window-screenshot pixels and is the tool
  that actually works for web widgets: **reCAPTCHA tiles ignore Freefall
  clicks** (and CDP `dispatchMouseEvent`). Its session cursor is the Evil Twin
  theme (`com.midnightdev.eviltwin`, `demo/build_cursor_theme.py`).
- Read page geometry (buttons, reCAPTCHA tiles via the `api2/bframe` frame,
  `#recaptcha-verify-button`) over Chrome CDP on `127.0.0.1:9223`; click with
  cua-driver. The full step-by-step captcha recipe (checkbox → tiles → VERIFY →
  Next, with the bframe→window offset and expiry pitfalls) is in
  `docs/AGENT-GUIDE.md`.

The same recipe ships as the Hermes skill
`freefall-desktop-agent` → `references/captcha-and-web-clicks.md`.

---

<a id="get-pro"></a>
## Check an assistant’s payout report

[Closeout](docs/CLOSEOUT.md) checks each payout against its bank entry, even when a missing and a repeated deposit offset each other. Open `site/closeout/index.html` on a phone or run `eviltwin closeout` on a worker with Node.js 22+. Files stay where the check runs. Supply normalized CSVs with shared references. It cannot sign in to a bank or initiate a payment.

## Workflow marketplace

[Find a workflow](https://eviltwin.midnightdev.dev/market.html) or open `site/market.html` locally. Search in your own words or choose an industry. Three tools run in your browser, one runs on your Mac and 231 proposed custom builds are available for review.

The [Harris County filing watch](https://eviltwin.midnightdev.dev/market/harris-county.html) checks the Clerk's public real property index for a saved list of lots. Each run updates a local CSV and flags uncertain matches, changes and missing originals. [Try a sample and repeat it](docs/CLI.md#harris-county) before choosing a schedule. Obtaining original documents is a separate step.

For example, [Real estate](https://eviltwin.midnightdev.dev/market/real-estate-and-investing.html) separates finding an owner, obtaining a deed and [checking a download](https://eviltwin.midnightdev.dev/market/county-files.html). Paste expected PDF names and select files. The checker compares names locally, without reading file contents. Equal counts alone cannot detect a swapped file.

**My plan** remembers selected listing IDs in this browser. Search text, notes, filenames and rows are excluded from storage. The first custom job starts the work order. Review it before sharing. The builder test compares six fictional decisions per browser tool, with the county test covering count mode only.

Run `cd deploy && node build-market.mjs` to generate landing pages and check source parity. From the repository root run `node tests/guide.mjs`, `node --test tests/file_check.mjs tests/packs.mjs` and `python3 tests/market_browser.py` (Playwright and Chrome). `node tests/market_simulation.mjs` compares search behavior on simulated tasks. `node scripts/evaluate-guide.mjs` previews a separate experiment. Only `--live` sends synthetic requests and catalog descriptions to TypeSafe and requires a configured key and billing.

## Pro and Studio

The core is free and MIT. Two paid pieces sit on top — the page is [site/index.html](site/index.html) (live at <https://eviltwin.midnightdev.dev>).

| | What it is | Price |
|---|---|---|
| **Pro** | Per-Mac subscription: hosted **Evil Twin Vision** for image-grid captchas (500 solves/month (250 on the $99/yr launch), no API key; $10 per 1,000 over), Pro builds and priority fixes. Recipe templates for dental, freight and county records require adaptation and testing. Vision + keys are live — `eviltwin license activate <key>`. The console and schedules are free today. | **$19/mo** or **$190/yr** — [launch: **$99/yr** for the first 100](https://buy.stripe.com/dRmbJ14EieK97iK8MM08g0B) |
| **Studio** | Done for you: we install **one workflow** on a Mac at your desk (dental insurance verification, freight carrier onboarding, county record pulls), run a 30-day pilot (up to 500 checks), then keep it working | **$1,500** pilot → **$795/mo** for the first three locations ($900/mo after) |

Buy Pro: [$99/yr launch](https://buy.stripe.com/dRmbJ14EieK97iK8MM08g0B) · [$19/month](https://buy.stripe.com/eVq9ATfiW31reLc4ww08g0z) · [$190/year](https://buy.stripe.com/7sY5kD9YC8lLgTke7608g0A) · agencies [$39/seat/month](https://buy.stripe.com/bJe28rc6KatT1YqbYY08g0C). Already Pro? Your account page is at [eviltwin.midnightdev.dev/account.html](https://eviltwin.midnightdev.dev/account.html) (key, Vision solves usage, recipe downloads — [PRO-ACCOUNT.md](PRO-ACCOUNT.md)).

### Using your Pro key

1. After checkout your key (starts with `ET-PRO-`) is emailed to your checkout address; the payment link also drops you on the [account page](https://eviltwin.midnightdev.dev/account.html?claim=1) to claim it by email — we send a 6-digit code to that address, then show the key.
2. Activate it on the Mac (writes `~/.config/eviltwin/license.json`, mode 0600):

   ```bash
   eviltwin license activate ET-PRO-XXXX-XXXX-XXXX
   eviltwin license status                      # plan + solves used this month
   ```

3. From then on, image-grid captcha runs use hosted **Evil Twin Vision** with no extra env — `demo/run_captcha.py` and recipes pick up the licence file automatically. You can still point at your own model with `EVIL_TWIN_VISION_BASE_URL` / `EVIL_TWIN_VISION_API_KEY` / `EVIL_TWIN_VISION_MODEL` (the hosted endpoint is OpenAI-compatible: `POST https://eviltwin.midnightdev.dev/v1/chat/completions`, `Authorization: Bearer ET-PRO-…`, `model: "evil-twin-vision"`).
4. Move the licence to another Mac with `eviltwin license deactivate` (one Mac per key).

Agencies & creators: Pro seats at $39/seat/month, or share Evil Twin and keep 50% for 12 months (20% on Studio) — [partner programme](https://eviltwin.midnightdev.dev/partners.html). Start a pilot: [alex@midnightdev.dev](mailto:alex@midnightdev.dev?subject=Evil%20Twin%20Studio%20pilot) or [book 15 minutes](https://calendly.com/alex-midnightdev/30min).

**What stays private:** the hosted **Evil Twin Vision** classifier and customer-specific Studio work. The public source includes guided Pro template examples. The clip in `assets/` is the demo the repo ships with.

Contributions: see [CLA.md](CLA.md) (`Signed-off-by` sign-off, Apache-style licence).

---

## Data, privacy and backups

What the hosted side stores, where, and the retention periods is on [privacy.html](https://eviltwin.midnightdev.dev/privacy.html). The database schema is `scripts/init-db.mjs` (idempotent). For a portable copy:

```bash
DATABASE_URL=... node scripts/backup-db.mjs      # writes ~/Documents/EvilTwin-backups/evil-twin-YYYY-MM-DD.json (0600), prunes >30 days
node scripts/bill-overage.mjs --dry-run          # last month's Vision overage, $10 per 1,000 solves
```

Neon keeps point-in-time history on the plan; the JSON export above is the offline copy.

## What's ours vs upstream

| Patch | File | What it changes |
|---|---|---|
| Separate changed rects | `stack/freefall/patches/0001-*.patch` | `FrameGate` reports each changed rectangle instead of one bounding box; `Safety` only marks points stale inside the rect that actually changed. Two distant changes no longer stale the space between them. |
| Idle CPU | `stack/freefall/patches/0002-*.patch` | The companion overlay steps at its breathing rate (12 Hz idle, 60 Hz while animating) instead of a 60 Hz timer, and quiet heartbeats reuse the last encoded JPEG instead of re-encoding it. |
| Jev images header | `stack/freefall/patches/0003-*.patch` | Sends `TypeSafe-Danger-Zone-Images: true` when the Jev decider gets a screenshot; TypeSafe otherwise refuses the request with 400. |
| `always_ask` switch *(optional, v0.3.1 only)* | `stack/freefall/evil-twin-0.3.1-always-ask.patch` | `always_ask = false` lets `confirmations = false` skip the forced credential/signature/payment asks too. Quit and close still ask. |

Plus: the cua-driver cursor setup, the Hermes MCP entry + skills, the Chrome JXA bridge, the demo page, `run_captcha.py`, recorder/editor scripts, the `eviltwin` CLI (`bin/eviltwin`), the bundled `recipes/`, and the tests under `tests/`.

We stay on **v0.2.0 + patches** because Freefall 0.2.0's 756-line safety gate treats `confirmations = false` as "only quit/close ask", which is what lets the agent type a sign-in and submit a form without a human in the loop. The `always_ask` patch brings the same behaviour to v0.3.1. The same changes are open upstream as review-hardened PRs ([#2890](https://github.com/walidboulanouar/freefall/pull/2890) changed rects, [#2891](https://github.com/walidboulanouar/freefall/pull/2891) idle CPU + screenshot reuse, [#3011](https://github.com/walidboulanouar/freefall/pull/3011) capture recovery) — see [docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md#upstream-status-of-the-patches-better-versions-exist-on-github).

---

## Architecture

```
Hermes (MCP client, skills)
  │  mcp__freefall__freefall_run_task / freefall_act / freefall_observe
  ▼
Freefall brain  ── ws://127.0.0.1:8765 ──►  Freefall.app (companion)
  │  planner (your model) + Jev safety gate        │  AX tree + screen frames
  │                                                │  background CGEvent to pid
  ▼                                                ▼
cua-driver  ── agent cursor overlay (com.midnightdev.eviltwin)  Chrome / any app
  ├─ blue_click.py: read window, click by pixel or AX, never move the pointer
  └─ eviltwin_mcp.py: the driver's tools for any agent, without its default limits
```

Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · why each patch exists: [docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md) · measured numbers: [docs/BENCHMARKS.md](docs/BENCHMARKS.md).

---

## TypeSafe (Jev) reference

The second layer of Freefall's safety gate is Jev, TypeSafe's System One model (`decider = "jev"` in `stack/freefall/config.toml.example`): it judges the actions that the fixed rules leave open. Before changing the decider or its Jev version, start here:

- **Worked examples:** [our fork of TypeSafe's cookbooks](https://github.com/abouchard11/typesafe-public-examples). Closest to this project: [a safety gate for tool calls](https://github.com/abouchard11/typesafe-public-examples/tree/main/integrations/langchain/safety_gate) and [guardrails for an LLM app](https://github.com/abouchard11/typesafe-public-examples/tree/main/cookbooks/llm_guardrails).
- **Our notes:** [jev-notes](https://github.com/abouchard11/jev-notes), our own reading notes on Jev: versions and limits, how to write questions and set cut-offs, what each cookbook measured, and what is changing soon (read 2027-01-02; private repository). A map, not a substitute for the live docs.
- **Guides:** [introduction](https://docs.typesafe.ai/introduction), [how to build](https://docs.typesafe.ai/concepts/how-to-build-with-system-one), [patterns](https://docs.typesafe.ai/patterns), [known weak spots](https://docs.typesafe.ai/model-jaggedness) and [model versions](https://docs.typesafe.ai/models).
- **For agents:** TypeSafe's [skill](https://github.com/typesafe-ai/skills) and the [index of every docs page](https://docs.typesafe.ai/llms.txt).
- **Ideas:** [Idea Fuel](https://typesafe.ai/idea-fuel), things other people built with Jev.

The fork does not update itself. `gh repo sync abouchard11/typesafe-public-examples` brings in TypeSafe's newer cookbooks.

---

## Limitations (read before you file an issue)

- **macOS only.** Freefall's app is macOS; its brain has Linux/Windows clients upstream. cua-driver has Linux/Windows builds, but this recipe is tested on macOS only.
- **TCC permissions are per-signature.** Rebuilding the app ad-hoc drops Screen Recording/Accessibility. The installer uses Freefall's `FREEFALL_LOCAL_SIGN=1` stable local identity so you only grant them once.
- **Reduce Motion hides the agent cursor animation.** The setup script runs the daemon with `--cursor-reduced-motion off`.
- **macOS closes cua-driver when memory runs low.** The setup script saves a setting that stops this, for cua-driver only. To undo it, run `defaults delete com.trycua.driver NSDisableAutomaticTermination` and restart the daemon.
- **reCAPTCHA is flaky by nature.** The challenge can pass instantly or refresh after ~2 minutes. `run_captcha.py` retries; the demo takes a few tries.
- **Captcha solving and automation may be against a site's terms.** Fine for demos and your own forms; check the sites you target.
- **Version pinning.** Freefall v0.2.0 is pinned deliberately; newer Freefall releases changed the gate. The 0.3.1 patch is provided for that path but is not what the video was recorded on.
- **The model bills you.** Planner + decider calls go to whichever providers you configure.

---

## Credits

| | |
|---|---|
| **Freefall** | Walid Boulanouar and contributors — MIT |
| **Hermes Agent** | Nous Research — MIT |
| **cua-driver** | Cua AI, Inc. — MIT |
| **Camoufox** | daijro and contributors — MPL-2.0 (optional browser engine) |
| **Evil Twin** | Alex Bouchard and contributors — MIT |

See [NOTICE.md](NOTICE.md) for the full texts.

---

⭐ **If this saves you from a hijacked pointer, star the repo:** <https://github.com/abouchard11/evil-twin> · Hermes skill on Treg: <https://treg.to/app/skills/evil-twin>

Built by [Alex Bouchard](https://github.com/abouchard11) · [@AlexBouchardAI](https://x.com/AlexBouchardAI) · [midnightdev.dev](https://midnightdev.dev)
