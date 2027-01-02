# Architecture

Services on this Mac, who talks to whom, and where the pixels come from.

```
┌────────────────────────────── Hermes Agent (or any MCP client) ──────────────────────────────┐
│  system prompt: stack/hermes/prompt.md                                                       │
│  skills: freefall-desktop-agent, mac-screen-control, evil-twin                                          │
│  tools:  mcp__freefall__freefall_run_task / freefall_act / freefall_observe / freefall_tasks │
└───────────────────────────────────────────┬──────────────────────────────────────────────────┘
                                            │ MCP over stdio
                         /usr/bin/env -u PYTHONPATH ~/.local/bin/freefall mcp
                                            │
┌───────────────────────────────────────────▼──────────────────────────────────────────────────┐
│ Freefall brain  (freefall serve, 127.0.0.1:8765, control socket ~/.freefall/control-8765.sock)│
│   planner:  your OpenAI-compatible model  (provider = "openai-compatible:<model>")           │
│   gate:     SafetyGate + TypeSafe Jev decider (decider = "jev")                              │
│   sessions: one per attached client; confirmations=false, always_ask=false in shared-use mode│
└───────────────┬──────────────────────────────────────────────────────┬───────────────────────┘
                │ WebSocket ws://127.0.0.1:8765                        │ (headless) freefall-client
┌───────────────▼───────────────────────────────────┐  ┌───────────────▼───────────────────────┐
│ Freefall.app (companion, mode = background)       │  │ cua-driver serve (daemon)             │
│   AX tree + screen frames                         │  │   agent cursor overlay, com.midnightdev.eviltwin   │
│   CGEvent posted to the target pid                │  │   arc → loop → ripple click           │
│   Safety gate (confirmations off)                 │  └───────────────▲───────────────────────┘
└───────────────┬───────────────────────────────────┘                  │ cua-driver call click …
                │ target process input (AX / CGEvent to pid)          │ (background, window pixels)
┌───────────────▼──────────────────────────────────────────────────────┴───────────────────────┐
│ Chrome (demo window)  ·  TextEdit / VS Code (the owner's window — real pointer stays here)   │
└───────────────────────────────────────────────────────────────────────────────────────────────┘
```

## Components

| Piece | Where | Role |
|---|---|---|
| Freefall source | `~/dev/freefall` (`evil-twin` branch: v0.2.0 + 3 patches) | Brain + app source |
| Brain launcher | `~/.local/bin/freefall-brain` → `freefall serve` | Loads keys from `~/.config/freefall/keys.env`; LaunchAgent `com.midnightdev.freefall-brain` |
| App | `~/dev/freefall/app/build/Freefall.app` | Captures the screen, walks AX, posts background input, shows the companion |
| Brain config | `~/.config/freefall/config.toml` | Planner provider, decider, `confirmations = false`, limits |
| cua-driver daemon | `cua-driver serve --cursor-reduced-motion off` | Agent cursor overlay + tool API (`cua-driver call <tool> '<json>'`) |
| Chrome bridge | `stack/chrome/*.sh` | Open/raise/read a tab through Chrome's own AppleScript-JS bridge |
| Demo script | `demo/run_captcha.py` | Drives cua-driver end-to-end and asserts the success text |

## Two input paths, one pointer rule

1. **Freefall (planner loop):** Hermes asks the brain to run a task; the planner
   emits command lines (`click X Y`, `type "…"`, `press return`), the safety
   gate decides, and the app posts the input. In `background` mode clicks are
   CGEvent-delivered to the target pid (or AX-pressed); the real pointer stays
   where it was.
2. **cua-driver (scripted clicks):** `cua-driver call click` with `pid`,
   `window_id`, `x`, `y` in window-screenshot pixels and
   `delivery_mode: "background"`. Same rule: synth events to the pid, plus the
   overlay draws the blue cursor so a human can see the click.

Both can run at once: the demo used Freefall as the brain/app for capture and
cua-driver for the visible, scripted captcha clicks.

## Why the blue cursor is cua-driver, not Freefall

Freefall's companion has its own buddy overlay (a small sprite), which is a
different thing from the animated pointer that arcs, loops and ripples onto
the click target. That pointer is cua-driver's **agent cursor** overlay
(`theme com.midnightdev.eviltwin`, set up by `stack/cursor/setup-cua.sh`). Hermes's `computer_use`
tool uses the same daemon (`computer_use.no_overlay: false`).

macOS **Reduce Motion** reduces the cursor to a fade, so the daemon is started
with `--cursor-reduced-motion off`; `blue_click.py` and `run_captcha.py` also
set `reduced_motion: "off"` on every session.

## Server-side pieces you can verify

```bash
curl -s http://127.0.0.1:8765/v1/session >/dev/null && echo brain up        # loopback only
python3 - <<'EOF'
import json, os, socket
s = socket.socket(socket.AF_UNIX); s.settimeout(10)
s.connect(os.path.expanduser("~/.freefall/control-8765.sock"))
with s.makefile("rb") as f:
    s.sendall(b'{"op":"observe"}\n')
    d = json.loads(f.readline(2 << 20))
v = d.get("value", d)
print({k: v.get(k) for k in ("seq", "label", "mode")})
EOF
cua-driver status
cua-driver call get_agent_cursor_state '{}' | head -20
```

`observe` returning `{"error": "no screen frame"}` means the app is connected
but not capturing — almost always a pending Screen Recording grant.
