# Partner programme

Share Evil Twin, get paid. Page: <https://eviltwin.midnightdev.dev/partners.html>.

## The deal

| What | Rate | How long |
|---|---|---|
| **Evil Twin Pro** (self-serve licences attributed to your link) | **50%** of every payment (before tax) | **first 12 months** of that licence — monthly plans pay monthly, yearly plans pay 50% of each yearly payment inside the window |
| **Evil Twin Studio** (pilot + monthly) | **20%** of every payment | **for as long as the client stays** (minimum 12 months of payments) |

- Free to join: name + email → a code like `maria-k7` and one link `https://eviltwin.midnightdev.dev/r/maria-k7`.
- Attribution: `/r/<code>` sets a 90-day first-party cookie (`et_ref`) and redirects to `/?ref=<code>`; the site stamps `client_reference_id=<code>` on every `buy.stripe.com` link. Stripe checkout sessions carry it into the webhook and the licence row (`licenses.partner_code`). Last partner link wins; one partner per licence; no self-referrals.
- If a webhook is missed, `/v1/license/claim` recovers `client_reference_id` from the Stripe checkout session (or the claim body `ref` sent by the account page from the same cookie).
- Payouts: monthly around the 10th for the previous month's paid invoices, once the balance is $20+; PayPal / Stripe / bank (partner sets a payout email in the dashboard, `POST /v1/partners/me`). Refunds/chargebacks reverse commission.
- Your audience pays the normal price — no coupon codes. Partners never touch the code, keys or packs; the hosted Vision API and packs stay behind licence keys.

## How the tracking is built (deploy/)

- `api/v1/partners/join.js` — `POST /v1/partners/join {name,email,audience}` → creates `partners` row, returns `{code, link, dashboard}` (idempotent by email).
- `api/v1/partners/me.js` — `GET /v1/partners/me?code=` → partner info + stats (clicks, referrals, active Pro seats, Studio referrals, earned/pending/paid) + last 25 commissions. `POST /v1/partners/me {code, payout_email, name?, audience?}` updates details.
- `api/v1/r.js` + rewrite `/r/([^/]+)` → `GET /r/<code>`: counts the click in `partner_clicks` and 302s to `/?ref=<code>` with the `et_ref` cookie.
- `api/v1/stripe/webhook.js` — adds partner handling on top of licence issuing:
  - `checkout.session.completed` (subscription) → stores `partner_code` from `client_reference_id` on the licence; Studio subscriptions ($900 / $795) go to `studio_referrals`.
  - `checkout.session.completed` (payment) → Studio pilot $1,500: 20% commission (`studio_pilot`) immediately.
  - `invoice.paid` → Pro licences: 50% of `subtotal` for months 1–12 from `licenses.created_at`; Studio: 20% of every invoice while the referral exists (no end date).
  - Commissions are deduped by `stripe_invoice_id` and land in `commissions` with `payout_status = 'pending'`.
- Tables: `partners`, `partner_clicks`, `commissions`, `studio_referrals`, and `licenses.partner_code`.
- Ops: `node scripts/commissions.mjs` lists unpaid balances; `node scripts/commissions.mjs mark-paid <code>` marks a payout done (add a `paid_at` column if you want timestamps).

## Share kit (on the page)

Three copy-paste posts (one for technical audiences, one for non-technical operators, one DM) that swap `YOUR LINK` for the partner's link automatically, plus the demo media downloads in `assets/share/`: 16:9 master (43s), 9:16 vertical, 1:1 square, 6s loop GIF and 1280×720 thumbnail.
