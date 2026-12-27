# Notice and attribution

Evil Twin is a recipe and a small set of patches that glue three MIT-licensed
projects together. The engines are theirs; the integration, the patches and the
demo are ours.

## Upstream projects

| Project | Author | License | Link |
|---|---|---|---|
| **Freefall** (desktop app + brain, pinned at v0.2.0) | Walid Boulanouar and contributors | MIT, Copyright (c) 2026 Freefall contributors | <https://github.com/walidboulanouar/freefall> |
| **Hermes Agent** (MCP client, model/provider wiring, skills) | Nous Research | MIT, Copyright (c) 2025 Nous Research | <https://github.com/NousResearch/hermes-agent> |
| **cua-driver** (Cua Driver daemon + `cua.default` agent cursor) | Cua AI, Inc. | MIT, Copyright (c) 2025 Cua AI, Inc. | <https://github.com/trycua/cua> |

Optional, not bundled:

| Project | Author | License | Link |
|---|---|---|---|
| **Camoufox / camofox-browser** (anti-detect browser for bot-walled pages) | CamoFox MCP contributors, based on Camoufox | MIT, Copyright (c) 2026 CamoFox MCP Contributors | <https://github.com/daijro/camoufox> |

Each upstream project's own `LICENSE` file travels with its source. If you
redistribute a binary built from this repo, include the upstream MIT notices
above alongside the Evil Twin `LICENSE`.

## What is ours (MIT, this repo)

- `stack/freefall/patches/0001..0003` — three patches on top of Freefall
  v0.2.0: separate changed rectangles in the frame gate, idle-CPU overlay
  stepping with heartbeat JPEG reuse, and the TypeSafe Danger-Zone images
  header for the Jev decider.
- `stack/freefall/evil-twin-0.3.1-always-ask.patch` — optional `always_ask`
  switch on top of Freefall v0.3.1 (lets `confirmations = false` skip the
  forced credential/signature/payment asks; quit and close still ask).
- `stack/freefall/` config example, brain wrapper and LaunchAgent template.
- `stack/cursor/` cua-driver setup script and `blue_click.py`.
- `stack/hermes/` MCP wiring, agent contract and the two operating manuals
  (`freefall-desktop-agent`, `mac-screen-control`).
- `stack/chrome/` the JXA Chrome bridge (simplified from our internal
  social-kit).
- `demo/` the demo page, `run_captcha.py`, recorder and editor scripts.
- Everything under `docs/` and `assets/`.

## Names

"Evil Twin" here means the classic "evil twin" of your own machine: a second
cursor that works the same desktop without touching yours.
