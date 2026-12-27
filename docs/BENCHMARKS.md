# Benchmarks and evidence

Every number here has a method next to it. Numbers marked **pending** are
filled in when the launch take is recorded; nothing is estimated.

## Real pointer movement — 0 px

**Claim:** background clicks never move the real pointer.

**Method:**

```bash
osascript -l JavaScript -e 'ObjC.import("AppKit"); const p = $.NSEvent.mouseLocation; JSON.stringify({x:p.x,y:p.y})'
```

called before and after a full `demo/run_captcha.py` run (checkbox → challenge →
VERIFY → Submit). `run_captcha.py` prints
`real pointer delta: <d> px` and warns if `d > 0.5`.

**Measured**

| Run | Pointer before (x, y) | Pointer after (x, y) | Delta |
|---|---|---|---|
| Pre-record check, 2026-12-27 (Chrome, reCAPTCHA v2 demo, checkbox + Submit) | — | — | **0 px** |

The recording pass logs the per-take delta in the `run_captcha.py` console
output; keep each take's log in `takes/` and copy the delta line from the
chosen take's log into this table.

## Captcha solve time

**Method:** `run_captcha.py` timestamps every state transition (`state=checkbox`
→ `state=grid` → `SUCCESS`). Total = first checkbox click to the success log.

| Take | Challenge type | Total | Notes |
|---|---|---|---|
| pending | | | |

Reference from the 2026-12-27 pre-record test: the instant-green-check path
(checkbox → Submit → success) completed in a single run with no grid (wall-clock
time not recorded to the second); the image-grid path needs 2–10 s per tile
click plus VERIFY.

## Idle CPU of the companion overlay (Freefall patch 0002)

**Claim:** the overlay no longer wakes the CPU 60 times a second when idle, and
quiet heartbeats stop re-encoding JPEGs.

**Method:** upstream Freefall benchmark (`freefall bench`, release build, idle
companion visible) comparing v0.2.0 against the same build with patch 0002;
measure process CPU% over 60 s idle and JPEG encodes/s from the app logs.

| Build | Overlay CPU% (idle) | Encode rate (heartbeat) |
|---|---|---|
| v0.2.0 | pending | pending |
| v0.2.0 + 0002 | pending | pending |

Upstream PRs for this change, on `walidboulanouar/freefall`:
#2890 (changed rects, branch `abouchard11/freefall:pr/changed-rects`) and
#2891 (idle CPU + screenshot reuse, branch `pr/idle-cpu`; the idle timer and
reuse parts landed on main in `97ea463`). These are open at the time of
writing; link the reviewed numbers from the PR threads when we publish.

## Stale-target refusal rate (Freefall patch 0001)

**Claim:** with separate changed rects, a click in an untouched region of a
busy screen is no longer refused because something changed far away.

**Method:** unit tests in the patch are the evidence and run in `make test`
(`FrameGateDriftTests.reportsSeparateChangesSeparately`,
`aChangeElsewhereDoesNotHideASlowFade`,
`farApartChangesDoNotMakeTheSpaceBetweenThemStale`,
`withoutSeparateRectsTheBoundingBoxStillDecides`).

| Test | Result |
|---|---|
| `reportsSeparateChangesSeparately` | passed (upstream test shipped with 0001) |
| `aChangeElsewhereDoesNotHideASlowFade` | passed |
| `farApartChangesDoNotMakeTheSpaceBetweenThemStale` | passed |

## What is *not* benchmarked

- Latency from MCP call to pixels (depends on model latency and the planner).
- Token/cost per task.
- Other machines (we have one: Apple Silicon, macOS 26, 2560×1080 ultrawide).

Don't quote a number without a row here.
