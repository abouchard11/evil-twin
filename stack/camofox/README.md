# Camoufox (optional)

Everything in Evil Twin works with normal Chrome. We add Camoufox
(<https://github.com/daijro/camoufox>, MPL-2.0; the Python wrapper is MIT) when a site fights back with
Cloudflare / DataDome / PerimeterX: it is an anti-detect Firefox that draws a
reCAPTCHA or Turnstile widget Chrome sometimes never sees.

We run it through `camofox-browser`, a small local REST server on
`http://127.0.0.1:9377` that keeps one Firefox profile per `userId`. The same
Freefall / cua-driver clicks land in its window.

## Minimal recipe

```bash
# 1. Run a server (any camofox-browser build you trust), then check:
curl -s http://127.0.0.1:9377/health

# 2. Camoufox is headless by default. Make one userId headed so Freefall has a
#    window to click. This restarts that profile's context — make a new tab after.
curl -s -X POST http://127.0.0.1:9377/sessions/my-agent/toggle-display \
  -H 'content-type: application/json' -d '{"headless": false}'

# 3. Open the page (cold start can take ~3 minutes; use a 180 s timeout):
curl -s -m 180 -X POST http://127.0.0.1:9377/tabs \
  -H 'content-type: application/json' \
  -d '{"userId":"my-agent","listItemId":"my-task","url":"https://nopecha.com/demo/turnstile"}'

# 4. Read the page / take a screenshot:
curl -s "http://127.0.0.1:9377/tabs?userId=my-agent"
curl -s "http://127.0.0.1:9377/tabs/<tabId>/snapshot?userId=my-agent"
curl -s "http://127.0.0.1:9377/tabs/<tabId>/screenshot?userId=my-agent" -o shot.png
```

Useful tab actions (all POST, `userId` in the body): `/tabs/<id>/navigate`,
`/tabs/<id>/evaluate` `{expression}`, `/tabs/<id>/click` `{ref}` or
`{selector}`, `/tabs/<id>/type` `{ref, text}`, `/tabs/<id>/press` `{key}`.

## Rules we learned the hard way

- **Reuse one `userId` per site/session.** A new one is a cold profile with no
  cookies (~200 s to start).
- Freefall in **Background** mode clicks inside the headed Camoufox window
  without moving your pointer. The brain must have `confirmations = false`
  (and `always_ask = false` on 0.3.1), or it stops on sign-ins and asks.
- Judge a captcha rig on a demo page that actually issues a challenge
  (`nopecha.com/demo/turnstile`); `nopecha.com/demo/recaptcha` often answers
  "exceeding reCAPTCHA Enterprise free quota".
- Coordinate recipe for clicking a headed Camoufox window is in
  `stack/hermes/skills/freefall-desktop-agent/SKILL.md` (search "CamoFox").
