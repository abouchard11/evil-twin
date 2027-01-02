# Pro account page

`site/account.html` is the Pro subscriber's page: licence key, Vision solves
usage, and recipe pack downloads. It is styled with the vendored Armature kit
(`report/armature/`, MIT) and served at
<https://eviltwin.midnightdev.dev/account.html>.

## States

| URL | What renders |
|---|---|
| `/account.html` | "Enter your licence key" form (key stored in `localStorage` under `eviltwin.pro.key`) |
| `/account.html?key=ET-PRO-…` | stores the key, strips it from the URL, then calls the account API |
| `/account.html?demo=1` | **Preview data** — the demo account below, labelled in the header; no network call |
| `/account.html?api=http://127.0.0.1:8799` | overrides the API base (for local mock tests) |

If the API call fails the page shows an error card (with a 401 it says the key
wasn't recognised) and keeps the key for a retry. Hosted Vision + licence keys
are live (see the end of this file).

## Account API contract

`GET {API_BASE}/v1/account` with `Authorization: Bearer <licence key>`.
`API_BASE` defaults to the page's own origin (`https://eviltwin.midnightdev.dev`) — `?api=` overrides it for local tests.

```json
{
  "key": "ET-PRO-7K2M-9QXA-4T7F",
  "plan": "Pro · launch yearly",
  "plan_note": "$99/yr launch price, first 100",
  "status": "active",
  "renews": "Dec 31, 2027",
  "email": "you@example.com",
  "billing_url": "https://billing.stripe.com/p/login/…",
  "allowance": 250,
  "used": 84,
  "overage_per_1000": 10,
  "period_label": "Dec 2026",
  "resets": "Jan 1, 2027",
  "daily": [
    { "date": "2026-12-25", "solves": 10 },
    { "date": "2026-12-26", "solves": 14 }
  ],
  "packs": [
    {
      "id": "dental-insurance",
      "name": "Dental insurance verification",
      "version": "1.2.0",
      "size": "14 KB",
      "updated": "2026-12-30",
      "url": "https://…/packs/dental-insurance.json"
    }
  ]
}
```

- `allowance` / `used` drive the meter; `daily` is the last up-to-7 days of
  solves; `packs[].url` is the download link (if `url` is missing the page
  builds a minimal pack JSON client-side).
- `401` means the key is not recognised; any other failure shows the
  "account service unavailable" state.
- Plan terms shown in the FAQ: 500 solves/month on $19/mo and $190/yr, 250
  solves/month on the $99/yr launch plan; overage $10 per 1,000.

## Local testing

```bash
# from the repo root — the page loads ../report/armature/* and works over file:// too
python3 -m http.server 8766
# http://127.0.0.1:8766/site/account.html?demo=1
```

`site/index.html` links here from the Pro pricing card ("Already Pro? Open
your account →"). The page uses the same favicon + social card as the main
site (`assets/social-card.png`).

## Hosted API (live)

Everything is served from <https://eviltwin.midnightdev.dev> (Vercel project
`evil-twin`; static site + `api/`) backed by a Neon Postgres database
(`licenses`, `usage_daily`).

| Route | Auth | What it does |
|---|---|---|
| `GET /v1/account` | `Bearer ET-PRO-…` | the JSON above (plan, usage meter, packs) |
| `POST /v1/chat/completions` | `Bearer ET-PRO-…` | hosted **Evil Twin Vision** — OpenAI-compatible chat completions with `image_url` content; `model: "evil-twin-vision"` maps to the private classifier. Each successful call counts as one solve in `usage_daily` |
| `POST /v1/license/activate` | body `{key, device_id, device_name}` | binds the key to one Mac (409 if another device holds it) |
| `POST /v1/license/deactivate` | body `{key, device_id}` | releases the Mac |
| `GET /v1/license/status` | `Bearer ET-PRO-…` | plan, status, solves used this month, device |
| `POST /v1/license/claim` | body `{email}` then `{email, code}` | emails a 6-digit code (10 minutes, once); then verifies the code and returns the active key for that email — or looks up the active Pro subscription in Stripe (by price: $99/yr launch → 250 solves, $19/mo · $190/yr · $39/seat → 500 solves) and issues a key. Every valid email gets the same "code sent" answer (no subscriber oracle) |
| `GET /v1/packs/<id>?key=ET-PRO-…` | key query or Bearer | downloads a Pro recipe pack (`dental-insurance`, `freight-carrier-onboarding`, `county-deed-records`) |
| `POST /v1/stripe/webhook` | verified by re-fetching the event from Stripe | `checkout.session.completed` + `customer.subscription.*` issue/update licences and email the key via Gmail |
| `GET /v1/health` | none | `{ok, vision, db, stripe}` |

Buying: the four Pro Payment Links redirect after payment to
`/account.html?claim=1`; the account page posts the checkout email to
`/v1/license/claim`, which emails a 6-digit sign-in code to that address (10
minutes, single use). Entering the code returns the key, which the page stores
in the browser and loads the account. Keys are `ET-PRO-XXXX-XXXX-XXXX` (40-char alphabet without ambiguous
glyphs). Metering resets on the 1st of each month (UTC); overage is $10 per
1,000 and recorded for billing.

Activating from the CLI (`eviltwin license activate KEY`) posts to
`/v1/license/activate` and writes `~/.config/eviltwin/license.json`; the
captcha classifier (`demo/run_captcha.py`) reads that file when no
`EVIL_TWIN_VISION_API_KEY` is set and calls the hosted endpoint with
`model: "evil-twin-vision"`.
