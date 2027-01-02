import { db } from '../../../lib/db.js';
import { bearer, cors, parseBody, send, siteUrl } from '../../../lib/http.js';
import { emailOk, getPartner, partnerTokenOk } from '../../../lib/partners.js';
import { stripe } from '../../../lib/stripe.js';

// Partner payouts via Stripe Connect Express.
// POST /v1/partners/payouts { code, token, action: "connect" | "dashboard" }
//   connect   → creates the Express account if needed, returns a Stripe onboarding URL
//   dashboard → returns a Stripe Express dashboard login link (once connected)
export default async function handler(req, res) {
  cors(req, res);
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });

  try {
    const sql = db();
    const body = parseBody(req) || {};
    const partner = await getPartner(sql, body.code);
    const token = String(body.token || bearer(req) || '').trim();
    if (!partner || !partnerTokenOk(partner, token)) {
      return send(res, 401, { error: 'partner sign-in expired — request a new code on the partner page' });
    }
    const action = String(body.action || 'connect');

    if (!process.env.STRIPE_SECRET_KEY) return send(res, 500, { error: 'payouts are not configured' });

    let accountId = partner.stripe_account_id;

    if (action === 'dashboard') {
      if (!accountId) return send(res, 400, { error: 'connect Stripe payouts first' });
      const link = await stripe(`/accounts/${accountId}/login_links`, { method: 'POST' });
      return send(res, 200, { ok: true, url: link.url });
    }

    if (action !== 'connect') return send(res, 400, { error: 'unknown action' });

    if (!accountId) {
      const email = partner.payout_email || partner.email;
      if (!email || !emailOk(email)) return send(res, 400, { error: 'add a valid email before connecting payouts' });
      const cleanEmail = email.toLowerCase();
      let acct;
      try {
        acct = await stripe('/accounts', {
          method: 'POST',
          params: {
            type: 'express',
            email: cleanEmail,
            business_type: 'individual',
            capabilities: { transfers: { requested: true } },
            metadata: { partner_code: partner.code },
          },
        });
      } catch (err) {
        return send(res, 502, { error: 'Stripe payouts are being switched on — try again in a few minutes, or email alex@midnightdev.dev' });
      }
      accountId = acct.id;
      await sql`update partners set stripe_account_id = ${accountId}, payout_email = COALESCE(payout_email, ${cleanEmail}) where code = ${partner.code}`;
    }

    const origin = siteUrl(req);
    const link = await stripe('/account_links', {
      method: 'POST',
      params: {
        account: accountId,
        refresh_url: `${origin}/partners.html?p=${encodeURIComponent(partner.code)}&payouts=refresh`,
        return_url: `${origin}/partners.html?p=${encodeURIComponent(partner.code)}&payouts=return`,
        type: 'account_onboarding',
      },
    });
    return send(res, 200, { ok: true, url: link.url });
  } catch (err) {
    console.error('partner payouts error', err && err.stack || err);
    return send(res, 500, { error: 'payout service error' });
  }
}
