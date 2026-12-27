# Freefall stack map (this Mac)

## Processes, launchd, ports

| Piece | Where |
| --- | --- |
| Source clone | `~/dev/freefall` (origin: vendor GitHub repo, `main` at the release commit plus working-tree patches) |
| Venv / CLI | `~/dev/freefall/.venv/bin/freefall`; symlinked at `~/.local/bin/freefall` |
| Brain launcher | `~/.local/bin/freefall-brain` (wrapper that sets the provider environment then runs `freefall serve`) |
| Login jobs | `~/Library/LaunchAgents/com.midnightdev.freefall-brain.plist` (RunAtLoad, keepalive on failure) and `com.midnightdev.freefall-client.plist` (`open -W -a` the app, keepalive) |
| Brain endpoint | loopback port 8765, path `/v1/session`; brain log `~/Library/Logs/freefall-brain.log` |
| Control channel | Unix socket `~/.freefall/control-8765.sock` (JSON lines: `{"op": ...}`); Windows uses a token file `control-<port>.json` |
| App bundle | `~/dev/freefall/app/build/Freefall.app`, bundle id `ai.freefall.app`, log `~/Library/Logs/freefall-client.log`, `NSLog` lines land in Console |
| App history | `~/Library/Application Support/Freefall/history.json` (list of tasks with `state`, `title`, steps) |
| Config | `~/.config/freefall/config.toml` (`provider`, `decider`, `max_tokens`, `max_turns`, `max_seconds`, `live_provider`, `[base_urls]`) |
| Backups | `~/.config/freefall/config.toml.bak-venice`; app bundles under `~/.freefall/app-backup-*/` (take one before every rebuild) |
| Hermes MCP entry | `mcp_servers.freefall` in the profile's `config.yaml` (runs `/usr/bin/env -u PYTHONPATH ~/.local/bin/freefall mcp`) |

## Label and mic flow (app)

- Brain session status starts as `Listening` and returns to it after every task (`src/freefall/server/session.py`).
- The client routes every label event to the companion overlay (`app/Sources/FreefallClient/ClientSession.swift` -> `overlay?.model.setLabel`), so the floating buddy says `Listening` whenever the brain is idle.
- `MenuBarActivity.displayLabel` maps brain `Listening` to idle unless the microphone is open (`listening || live`); the popover header shows `Ready` when idle, and the menu-bar title is the disclosure sentence (e.g. `Shared with OpenAI when you ask`), never `Listening`.
- Live toggle (`setLive`) keeps the mic running continuously and sets the overlay to `Listening`; its failure is logged as `Live startup failed: ...` in the brain log and reported as `liveState.error`.
- `showBuddy` defaults to true, so the overlay is on screen unless switched off in Settings.

## Mode table (from the README)

| Mode | Acts via | Pointer moves | User touch |
| --- | --- | --- | --- |
| dry-run | plans only, posts nothing | no | stops current command |
| background (app default) | Accessibility press/focus/insert in the target app, else targeted input | never | ignored |
| drive | real mouse/keyboard | yes | you take over |
| guide | points/draws only, never acts | never | ignored |

## Local patches on the clone (what is ours)

Local branches on the clone: the stacked `fix/jev-images-header` → `effd2e4` (idle CPU) → `40ad859` (multi-rect change gate) over the old 0.2.0 base; `main` tracks that old base. Rebased copies for upstream PRs: `pr/changed-rects` and `pr/idle-cpu`, each in a worktree under `~/projects/_wt/freefall-pr-*`; remote `fork` is `abouchard11/freefall`. The installed Mac build comes from `local/installed-wait-1225` (6fa1f30, app binary 25 Dec 06:30) plus `local/shared-use-1227` (e03a203, brain config switch `always_ask`); the brain's Python copy in `.venv/lib/python3.13/site-packages/freefall` is installed from the repo and must be reinstalled after a code change (see SKILL.md).

- `app/Sources/FreefallClient/FrameGate.swift`: reports the separate changed rects (`changedRects`) alongside the bounding box; baseline moves only for cells reported as changed so a slow fade accumulates while other regions update; `maxRects` cap falls back to the bounding box.
- `app/Sources/FreefallClient/Capture.swift`: carries `changedRects` into `CapturedFrame` and the media meta; caches the last encoded frame (`lastEncoded`, cleared in `stop()`) and resends it for heartbeat frames whose `changed` list is empty instead of re-encoding a JPEG.
- `app/Sources/FreefallClient/ClientSession.swift`: records `changedRects` into `FrameHistory`.
- `app/Sources/FreefallCore/Safety.swift`: `FrameHistory.Entry.changedRects`; `isStale(point:)` tests each changed rect instead of the bounding box, so two far-apart changes do not mark the whole screen stale; falls back to `changedRect` when rects are nil.
- `app/Sources/FreefallClient/UI/Overlay.swift`: `OverlayController` re-arms a one-shot `Timer` per step instead of a repeating 60 Hz timer — `stepInterval(visible:fast:)` gives 60 Hz when `fast` (pointer moved within the last 0.4 s, `BuddyModel.wantsFastSteps`, or drawings on screen), 12 Hz for the idle breath, 0.25 s when the companion is hidden.
- `app/Sources/FreefallClient/UI/BuddyModel.swift`: `wantsFastSteps` is true for any state other than idle/listening, mic level above ~0, a flight/trace/landing callback, bubble, confirm, error, ripple, burst or ink.
- Tests: `app/Tests/FreefallClientTests/FrameGateDriftTests.swift` (`reportsSeparateChangesSeparately`, `aChangeElsewhereDoesNotHideASlowFade`), `app/Tests/FreefallCoreTests/SafetyTests.swift` (`farApartChangesDoNotMakeTheSpaceBetweenThemStale`, `withoutSeparateRectsTheBoundingBoxStillDecides`), and `app/Tests/FreefallClientTests/ClientTests.swift` (`overlayStepsFasterOnlyWhileSomethingAnimates`).

## Checking Freefall's own MCP path from Hermes

Call `mcp__freefall__freefall_tasks` (small, no image) or `freefall_observe` (returns an image). An empty list with a connected app is normal. If the brain is up but no app session is attached, the control socket answers `{"offline": true}` and MCP sessions run their own dry-run capture — say so rather than reporting the app state.
