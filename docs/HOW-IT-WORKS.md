# How it works

## 1. Background input: why the real pointer never moves

A normal automation click is a system-level mouse event at screen coordinates:
it moves the arrow, steals hover, and fights whatever the person is doing. Freefall
does it differently in **background** mode:

- **AX path** — for an element it can see in the Accessibility tree, the app
  performs the element's AX action (press, focus, set value) on the target
  process. No cursor involved at all.
- **CGEvent path** — for a pixel or a canvas (reCAPTCHA's image tiles are canvas
  divs), it creates a mouse event at the point and posts it **to the target pid**
  with `CGEventPostToPid`. The window receives the click as if the pointer were
  there; the system cursor stays where the owner left it.

cua-driver's `click` tool exposes the same thing: pass `pid`, `window_id`, and
`x, y` in **window-screenshot pixels**, with `delivery_mode: "background"`.
cua-driver converts the pixels to window points and posts them to the pid.

The proof is cheap and nobody has to trust a claim:

```bash
osascript -l JavaScript -e 'ObjC.import("AppKit"); const p = $.NSEvent.mouseLocation; JSON.stringify({x:p.x,y:p.y})'
```

Run it before and after an action. `demo/run_captcha.py` does exactly that and
prints `real pointer delta: 0.00 px`.

## 2. The visible cursor: cua-driver's agent cursor

Freefall's companion overlay is a little companion sprite — nice, but not a
pointer. The animated cursor people notice (a blue arrow that **arcs → loops →
ripples** onto the click target) is cua-driver's **agent cursor**:

- theme `cua.default` (profile `cua-driver-actions-v2`, version 2.0.0)
- enabled per session with `start_session {"cursor_theme": {"theme_id": "cua.default", "reduced_motion": "off"}}`
- the daemon must be started with `--cursor-reduced-motion off`, otherwise
  macOS Reduce Motion (on by default for many people) flattens the animation
  into a fade. `stack/cursor/setup-cua.sh` does that.
- `get_agent_cursor_state` reports position/visibility; after an action it
  sits at the click point, then hides after the idle timeout (20 s).

`stack/cursor/blue_click.py` wraps all of this for a single click:

```bash
python3 stack/cursor/blue_click.py click-text --pid 123 --window-id 456 --label "I'm not a robot"
python3 stack/cursor/blue_click.py click-xy   --pid 123 --window-id 456 --x 540 --y 310
```

## 3. The safety gate, and why we pin 0.2.0

Freefall's brain passes every command through a `SafetyGate` with two layers:

1. a deterministic rule layer (credentials, signatures, payment words, quit and
   close shortcuts, stale frames);
2. a model **decider** (here TypeSafe Jev, `decider = "jev"`) for the actions
   the rules leave open.

With `confirmations = true`, anything risky waits for a click on the companion
popover — useless when nobody is watching the screen. With
`confirmations = false`:

- **Freefall 0.2.0** (756-line gate, the version we pin): only quit and close
  shortcuts still ask. Sign-in fields, sends and submits go through. That is
  what lets the agent solve and submit a form while the owner types elsewhere.
- **Freefall 0.3.1** added an `always_ask` rule that re-confirms credentials,
  signatures and payments even with confirmations off. Our optional patch
  (`stack/freefall/evil-twin-0.3.1-always-ask.patch`) adds `always_ask = false`
  to restore the shared-use behaviour.

`config.toml` in both cases:

```toml
confirmations = false
always_ask = false     # ignored by 0.2.0; needed with the 0.3.1 patch
```

The decider itself matters: the Jev adapter posts screenshots so it can judge
"does this still make sense?" decisions. TypeSafe requires an extra header
whenever images are attached:

```python
headers["TypeSafe-Danger-Zone-Images"] = "true"
```

Without it TypeSafe answers `400` and every check fails open/closed depending on
config. That single header is patch `0003`.

## 4. The three patches on v0.2.0

| Patch | Problem | Fix |
|---|---|---|
| `0001` changed rects | The frame gate reported one bounding box for all changed pixels. Two small changes far apart (a clock in the corner, a captcha panel in the middle) made everything **between** them "stale", so clicks in an untouched area could be refused as unverified. | `FrameGate` now returns a list of changed rects (`changedRects`); `Safety.FrameHistory.isStale(point:)` checks only the rect that contains the point. Falls back to the old box when rects are absent. |
| `0002` idle CPU | The overlay stepped on a repeating 60 Hz timer even when the companion was idle, and every heartbeat re-encoded the same JPEG. | One-shot timers: 60 Hz only while something animates, 12 Hz for the idle breath, 0.25 s hidden. Quiet heartbeats resend the last encoded JPEG (`lastEncoded`) instead of re-encoding. |
| `0003` Jev images header | TypeSafe refused image-bearing Jev requests with `400`. | Sends `TypeSafe-Danger-Zone-Images: true` (not for the OpenRouter route). |

Each patch has its upstream tests included (Swift `FrameGateDriftTests` /
`SafetyTests` / `ClientTests`, Python `test_openai_adapters.py`).

### Upstream status of the patches (better versions exist on GitHub)

The three patch files here are the **first versions**, taken from the v0.2.0
line. The same work has since been developed into review-hardened PRs on
[walidboulanouar/freefall](https://github.com/walidboulanouar/freefall) from
[abouchard11/freefall](https://github.com/abouchard11/freefall):

| Our patch | Upstream PR | What the PR adds over our copy |
|---|---|---|
| `0001` changed rects | [#2890](https://github.com/walidboulanouar/freefall/pull/2890), branch `pr/changed-rects` (`212a803`) | Refuses a click only when main would and the change is within 48 px of the target or in its row/column band (±16 px), or when separate rects are unknown / don't add up to the bounding box (falls back to the box). `FrameGate` keeps a per-cell min/max range since that cell was last reported, so a fade or reversal can't slip under the threshold, and the baseline moves to the last reported frame. Covered by tests for every review case. |
| `0002` idle CPU | [#2891](https://github.com/walidboulanouar/freefall/pull/2891), branch `pr/idle-cpu` (`b61f2da`) | The slower idle timer and the unchanged-screenshot reuse **after the privacy checks** (with a byte-for-byte compare) already landed on main in [`97ea463`](https://github.com/walidboulanouar/freefall/commit/97ea463fa60fb9d44dce1b1114b1c0ff58abacb9) (PR body credits the PR). What is left in the PR is the password-mask change covering only the pixels the mask covers instead of the whole screen. The PR version also clears the cached JPEG before the fresh privacy checks and resets `micLevel` to 0 when input goes quiet, so the overlay actually drops back to the idle step. |
| — | [#3011](https://github.com/walidboulanouar/freefall/pull/3011) | Recover Mac screen capture after a monitor disconnects or the stream stalls (not in our patches). |

The three earlier CodeRabbit notes on our v0.2.0 patch copies (cell baseline,
cache consulted before the privacy checks, `micLevel` stuck above the fast-step
threshold) are all addressed in those PR branches. We pin the v0.2.0 copies
because the whole Evil Twin stack (app build, `always_ask` gate behaviour)
was recorded and tested on 0.2.0; anyone on 0.3.1+ gets the reviewed versions
from main / the PRs.

## 5. The captcha flow, step by step

`demo/run_captcha.py` is the honest version of what the video shows:

1. **Find the window.** `list_windows` → the on-screen Chrome window whose
   title matches (or `--pid` + `--window-id`).
2. **Start a session** with the blue cursor theme and `reduced_motion: off`.
3. **Read** `get_window_state`: AX tree (+ `elements` with indices) and a PNG
   screenshot. The reCAPTCHA "I'm not a robot" checkbox is an `AXCheckBox`
   inside an iframe, so it shows in the AX tree.
4. **Tick the checkbox** with an AX press (`element_index` + `snapshot_id`,
   background). If the AX press doesn't take, fall back to a pixel click on the
   OCR box of the label.
5. Two outcomes:
   - **Image grid** (`Select all images with …`): `demo/run_captcha.py` reads
     the instruction from the panel, gets the tile rectangles from the page
     DOM (Chrome JS bridge, `stack/chrome/run.sh`), asks a vision model which
     tiles match, maps each tile centre to **window-screenshot pixels** (the
     pixel map is calibrated on the instruction text, because window captures
     include a variable shadow margin), clicks each tile with the blue cursor
     and then clicks **VERIFY**.
   - **Instant green check**: nothing more to solve.
6. **Submit** the page's form (reCAPTCHA demo: `Submit`; `demo/page`:
   `Create account`) and **assert** the page text: *Verification Success...
   Hooray!* — from the AX tree, the page DOM, or OCR, whichever is available.
7. **Check the pointer** — `NSEvent.mouseLocation` before vs after: 0 px.

Challenges expire in about two minutes. The script retries the checkbox and
refreshes the challenge when the vision step returns no tiles.

## 6. Coordinate spaces (the part that bites)

| Space | Where you see it |
|---|---|
| Screenshot pixels of a window PNG | What `cua-driver click {x, y}` takes (it rescales to points for you). Includes a shadow margin around the window. |
| Window points | `list_windows` bounds, `window_bounds` from `get_window_state`. |
| Screen points | `NSEvent.mouseLocation`. Top-left origin. |
| Page viewport points | `getBoundingClientRect()`; add `window.screenX + (outerWidth - innerWidth)` and `window.screenY + (outerHeight - innerHeight)` for Chrome (its tab strip) to get screen points. |

For the grid, `run_captcha.py` calibrates the screenshot-pixel map against the
only text that exists in both worlds — the challenge instruction — instead of
assuming a shadow width. If the calibration anchor isn't found it falls back
to a centred shadow and logs that.

## 7. What runs where at login

- `com.midnightdev.freefall-brain` → `~/.local/bin/freefall-brain` →
  `~/dev/freefall/.venv/bin/freefall serve` on `ws://127.0.0.1:8765`
- `Freefall.app` opens and connects to that brain (its own LaunchAgent on our
  Mac; open it once from the app after install if you don't add one)
- `cua-driver serve --cursor-reduced-motion off` (started by `setup-cua.sh`,
  or by Hermes's `computer_use`)

Logs: `~/Library/Logs/freefall-brain.log`, `~/Library/Logs/cua-driver.log`.
