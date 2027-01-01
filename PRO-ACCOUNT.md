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
wasn't recognised) and keeps the key for a retry. A real key works once the
hosted Vision endpoint + licence keys are live.

## Account API contract

`GET {API_BASE}/v1/account` with `Authorization: Bearer <licence key>`.
Default `API_BASE` is `https://api.eviltwin.midnightdev.dev` (`?api=` overrides it).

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
