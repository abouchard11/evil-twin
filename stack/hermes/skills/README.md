# Hermes skills

`freefall-desktop-agent/` and `mac-screen-control/` are the two operating
manuals we run our agent from. They are copied from our own Hermes profile and
describe the Evil Twin stack in detail: background clicks, cua-driver's blue
agent cursor, coordinate spaces, OCR, captchas, rebuilds and troubleshooting.

Machine-specific paths were generalised to `~`; anything that says "this Mac"
or mentions dates is what we observed on macOS 26 in December 2026. Install
them into your profile:

```bash
cp -R stack/hermes/skills/freefall-desktop-agent stack/hermes/skills/mac-screen-control \
      stack/hermes/skills/evil-twin ~/.hermes/profiles/<profile>/skills/
```

`mcp.json` is the MCP entry; `prompt.md` is the short agent contract.
