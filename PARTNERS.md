# Partner programme

Share Evil Twin, get paid. Page: <https://eviltwin.midnightdev.dev/partners.html>.

## The deal

| What | Rate | How long |
|---|---|---|
| **Evil Twin Pro** (self-serve licences attributed to your link) | **50%** of every payment (before tax) | **first 12 months** of that licence — monthly plans pay monthly, yearly plans pay 50% of each yearly payment inside the window |
| **Evil Twin Studio** (pilot + monthly) | **20%** of every payment | **for as long as the client stays** (minimum 12 months of payments) |

- Free to join: name + email → a code like `maria-k7` and one link `https://eviltwin.midnightdev.dev/r/maria-k7`, plus a dashboard session token. Returning partners (or anyone reopening the dashboard on a new device) verify a 6-digit code emailed to them; the code rotates the session token.
- Attribution: `/r/<code>` sets a 90-day first-party cookie (`et_ref`) and redirects to `/?ref=<code>`; the site stamps `client_reference_id=<code>` on every `buy.stripe.com` link. Stripe checkout sessions carry it into the webhook and the licence row (`licenses.partner_code`). Last partner link wins; one partner per licence; no self-referrals.
- If a webhook is missed, `/v1/license/claim` recovers `client_reference_id` from the Stripe checkout session (or the claim body `ref` sent by the account page from the same cookie).
- Payouts (**Stripe Connect Express**, primary): partners click **Connect Stripe payouts** in their dashboard → `POST /v1/partners/payouts {code, token, action:"connect"}` creates an Express account (if needed) and returns a Stripe onboarding link; after onboarding `payouts_enabled` turns true and the dashboard shows "Open Stripe dashboard" (`action:"dashboard"` → Express login link). `GET /v1/partners/me` returns `payouts: {connected, details_submitted, payouts_enabled}`. Commissions are sent via `stripe('/transfers')` with the ops script below, monthly around the 10th, once the balance is $20+; Stripe handles KYC/tax. **PayPal fallback:** partners can leave a PayPal email (still saved on the partner row) and be paid manually with `mark-paid`.
- Payout ops script (`scripts/commissions.mjs`, needs `DATABASE_URL` + `STRIPE_SECRET_KEY`):
  - `node scripts/commissions.mjs` — list partners + unpaid balances, payout email, connected account id.
  - `node scripts/commissions.mjs payout <code> [--dry-run] [--force] [--source-transaction <ch_id>]` — transfers the full unpaid balance to the partner's Express account via `/v1/transfers`, marks those commissions `paid` with `paid_at` + `payout_ref` (transfer id). Skips balances under $20 or accounts whose `payouts_enabled` is false unless `--force`. If the platform's available balance is low (e.g. yesterday's sales are still pending), pass `--source-transaction ch_…` from a paid charge — Stripe makes that charge's net funds transferable immediately.
  - `node scripts/commissions.mjs payout-all [--dry-run] [--force] [--source-transaction <ch_id>]` — same for every partner with a balance (the monthly run).
  - `node scripts/commissions.mjs mark-paid <code>` — manual (PayPal) payout, no transfer.
- **Platform prerequisite (live):** Stripe requires Connect platform setup on the live account, which includes verifying the owner's identity document (Stripe Identity: photo ID + selfie at dashboard.stripe.com/connect/accounts) and confirming the integration choices (done — business model Marketplace, Stripe-hosted onboarding, Express Dashboard).
- **Live test (2026-12-31):** Express onboarding completed → account `acct_…` showed `details_submitted=true, payouts_enabled=true, transfers=active`; `payout <code> --force --source-transaction ch_…` created transfer `tr_…` ($1), marked the commission paid with `payout_ref`, dashboard showed paid $1 / pending $0; reversal `POST /v1/transfers/tr_…/reversals` returned the $1 and the test account was deleted. Platform note: if the Stripe available balance is negative/pending, use `--source-transaction` from a paid charge.
- Your audience pays the normal price — no coupon codes. Partners never touch the code, keys or packs; the hosted Vision API and packs stay behind licence keys.

## How the tracking is built (deploy/)

- `api/v1/partners/join.js` — `POST /v1/partners/join {name,email,audience}` → creates `partners` row, returns `{code, link, dashboard, token}`. For an existing email it emails a 6-digit code and returns `{already:true, sent:true}` (never the code or token); `POST {email, code}` verifies the code and returns a fresh `token` (the old one stops working).
- `api/v1/partners/me.js` — `GET /v1/partners/me?code=&token=` → partner info + stats (clicks, referrals, active Pro seats, Studio referrals, earned/pending/paid) + last 25 commissions. `POST /v1/partners/me {code, token, payout_email, name?, audience?}` updates details. `code` alone is not accepted; a bad or missing token is 401. `api/v1/partners/payouts.js` takes the same `{code, token, action}`.
- `api/v1/r.js` + rewrite `/r/([^/]+)` → `GET /r/<code>`: counts the click in `partner_clicks` and 302s to `/?ref=<code>` with the `et_ref` cookie.
- `api/v1/stripe/webhook.js` — adds partner handling on top of licence issuing:
  - `checkout.session.completed` (subscription) → stores `partner_code` from `client_reference_id` on the licence; Studio subscriptions ($900 / $795) go to `studio_referrals`.
  - `checkout.session.completed` (payment) → Studio pilot $1,500: 20% commission (`studio_pilot`) immediately.
  - `invoice.paid` → Pro licences: 50% of `subtotal` for months 1–12 from `licenses.created_at`; Studio: 20% of every invoice while the referral exists (no end date).
  - Commissions are deduped by `stripe_invoice_id` and land in `commissions` with `payout_status = 'pending'`.
- Tables: `partners` (incl. `session_hash`), `partner_clicks`, `commissions`, `studio_referrals`, `auth_codes` (sign-in codes), `leads` (pilot email capture from the vertical pages), and `licenses.partner_code`. `scripts/init-db.mjs` creates all of them idempotently.
- Ops: `node scripts/commissions.mjs` lists unpaid balances; `node scripts/commissions.mjs mark-paid <code>` marks a payout done (`commissions.paid_at` exists; use `payout` for Stripe transfers).

## Share kit (on the page)

Three copy-paste posts (one for technical audiences, one for non-technical operators, one DM) that swap `YOUR LINK` for the partner's link automatically, plus the demo media downloads in `assets/share/`: 16:9 master (43s), 9:16 vertical, 1:1 square, 6s loop GIF and 1280×720 thumbnail.
