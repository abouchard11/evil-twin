import { db } from '../../../lib/db.js';
import { cors, parseBody, send } from '../../../lib/http.js';
import { generateKey, normalizeKey } from '../../../lib/keys.js';
import { STUDIO_AMOUNTS, emailOk, getPartner } from '../../../lib/partners.js';
import { PRO_PRICES, stripe, stripeStatusToLicense, subscriptionPeriodEnd } from '../../../lib/stripe.js';
import { issueCode, normalizeCode, requestIp, verifyCode } from '../../../lib/codes.js';
import { sendLoginCodeEmail } from '../../../lib/mail.js';

async function findProSubscription(email) {
  const customers = await stripe('/customers', { query: { email, limit: 10 } });
  for (const cus of customers.data || []) {
    const subs = await stripe('/subscriptions', { query: { customer: cus.id, status: 'all', limit: 10 } });
    for (const sub of subs.data || []) {
      if (!['active', 'trialing'].includes(sub.status)) continue;
      const item = sub.items && sub.items.data && sub.items.data[0];
      const price = item && item.price;
      const meta = price && PRO_PRICES[price.id];
      if (meta) return { customerId: cus.id, sub, meta, amount: price.unit_amount || meta.amount };
    }
  }
  return null;
}

async function resolvePartner(sql, candidates, buyerEmail) {
  for (const c of candidates) {
    const p = await getPartner(sql, c);
    if (!p) continue;
    if (buyerEmail && p.email && String(p.email).toLowerCase() === String(buyerEmail).toLowerCase()) continue; // no self-referral
    return p.code;
  }
  return null;
}

// Studio buyers get no Pro key. If the webhook missed the checkout, recover the referral here.
async function recoverStudioReferral(sql, email, bodyRef) {
  const customers = await stripe('/customers', { query: { email, limit: 10 } });
  for (const cus of customers.data || []) {
    const subs = await stripe('/subscriptions', { query: { customer: cus.id, status: 'all', limit: 10 } });
    for (const sub of subs.data || []) {
      if (!['active', 'trialing'].includes(sub.status)) continue;
      const item = sub.items && sub.items.data && sub.items.data[0];
      const price = item && item.price;
      if (!price || !STUDIO_AMOUNTS.includes(price.unit_amount)) continue;
      const prodId = typeof price.product === 'string' ? price.product : price.product && price.product.id;
      let evil = false;
      try {
        if (prodId) { const p = await stripe(`/products/${prodId}`); evil = !!(p.metadata && p.metadata.project === 'evil-twin'); }
      } catch (err) { console.error('studio product lookup failed', err && err.message); }
      if (!evil) continue;

      let sessionRef = '';
      try {
        const sessions = await stripe('/checkout/sessions', { query: { subscription: sub.id, limit: 1 } });
        sessionRef = (sessions.data && sessions.data[0] && sessions.data[0].client_reference_id) || '';
      } catch (err) { console.error('studio session lookup failed', err && err.message); }
      const partnerCode = await resolvePartner(sql, [sessionRef, bodyRef], email);
      const existing = await sql`select partner_code from studio_referrals where stripe_subscription_id = ${sub.id}`;
      if (!existing[0]) {
        await sql`
          insert into studio_referrals (stripe_subscription_id, stripe_customer_id, partner_code, email)
          values (${sub.id}, ${cus.id}, ${partnerCode}, ${email})
          on conflict (stripe_subscription_id) do update
            set partner_code = coalesce(studio_referrals.partner_code, excluded.partner_code)`;
      } else if (partnerCode && !existing[0].partner_code) {
        await sql`update studio_referrals set partner_code = ${partnerCode} where stripe_subscription_id = ${sub.id}`;
      }
      return true;
    }
  }
  return false;
}

// Find (or create) the licence for a verified mailbox. Returns null when the email has no active Pro subscription.
async function licenceForEmail(sql, email, bodyRef) {
  const existing = await sql`select * from licenses where lower(email) = ${email} and status = 'active' order by created_at asc limit 1`;
  if (existing[0]) {
    if (!existing[0].partner_code) {
      const ref = await resolvePartner(sql, [bodyRef], email);
      if (ref) await sql`update licenses set partner_code = ${ref} where key = ${existing[0].key} and partner_code is null`;
    }
    return { ok: true, key: existing[0].key, plan: existing[0].plan, found: true };
  }

  const hit = await findProSubscription(email);
  if (!hit) return null;

  const { customerId, sub, meta, amount } = hit;

  // Attribution: checkout session client_reference_id set by partner links (fallback: claim body ref).
  let sessionRef = '';
  try {
    const sessions = await stripe('/checkout/sessions', { query: { subscription: sub.id, limit: 1 } });
    sessionRef = (sessions.data && sessions.data[0] && sessions.data[0].client_reference_id) || '';
  } catch (err) {
    console.error('session lookup failed', err && err.message);
  }
  const partnerCode = await resolvePartner(sql, [sessionRef, bodyRef], email);

  // Idempotent: a webhook may have created the licence already.
  const bySub = await sql`select * from licenses where stripe_subscription_id = ${sub.id} limit 1`;
  if (bySub[0]) {
    if (!bySub[0].partner_code && partnerCode) {
      await sql`update licenses set partner_code = ${partnerCode} where key = ${bySub[0].key} and partner_code is null`;
    }
    return { ok: true, key: bySub[0].key, plan: bySub[0].plan, found: true };
  }

  const key = generateKey();
  const inserted = await sql`
    insert into licenses (key, email, plan, plan_note, status, allowance, overage_per_1000,
                          stripe_customer_id, stripe_subscription_id, price_amount, renews_at, partner_code)
    values (${key}, ${email}, ${meta.plan}, ${meta.plan_note}, ${stripeStatusToLicense(sub.status)},
            ${meta.allowance}, 10, ${customerId}, ${sub.id}, ${amount}, ${subscriptionPeriodEnd(sub)}, ${partnerCode})
    on conflict (stripe_subscription_id) do nothing
    returning key, plan`;

  if (inserted[0]) return { ok: true, key: normalizeKey(inserted[0].key), plan: inserted[0].plan, found: false };
  const again = await sql`select * from licenses where stripe_subscription_id = ${sub.id} limit 1`;
  return { ok: true, key: again[0].key, plan: again[0].plan, found: true };
}

// POST /v1/license/claim
//   { email }              → emails a 6-digit code. Same 200 answer for every valid email (no subscriber oracle).
//   { email, code }        → verifies the code, then returns (or issues) the licence key.
export default async function handler(req, res) {
  cors(req, res);
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' });

  try {
    const sql = db();
    const body = parseBody(req) || {};
    const email = String(body.email || '').trim().toLowerCase();
    const bodyRef = String(body.ref || '').trim();
    if (!emailOk(email)) return send(res, 400, { error: 'enter the email you used at checkout' });

    const code = normalizeCode(body.code);

    if (!code) {
      const issued = await issueCode(sql, { purpose: 'license', email, ip: requestIp(req) });
      if (!issued) return send(res, 429, { error: 'too many codes requested — wait a few minutes and try again' });
      const sent = await sendLoginCodeEmail(email, { code: issued, purpose: 'license' });
      if (!sent) {
        console.error('claim code email not sent', email);
        return send(res, 503, { error: 'could not send a code right now — try again in a minute' });
      }
      return send(res, 200, {
        ok: true,
        sent: true,
        message: 'If that email has an active Evil Twin Pro subscription, a 6-digit code is on its way.',
      });
    }

    if (code.length !== 6) return send(res, 400, { error: 'enter the 6-digit code from the email' });
    const verified = await verifyCode(sql, { purpose: 'license', email, code });
    if (!verified) return send(res, 400, { error: 'that code is wrong or has expired — request a new one' });

    const result = await licenceForEmail(sql, email, bodyRef);
    if (!result) {
      const studio = await recoverStudioReferral(sql, email, bodyRef);
      return send(res, 404, {
        error: studio
          ? 'That email has an Evil Twin Studio subscription (no Pro key applies). We have recorded your Studio referral and Alex will email you.'
          : 'No active Evil Twin Pro subscription found for that email. Paid with a different email? Email alex@midnightdev.dev.',
      });
    }
    return send(res, 200, result);
  } catch (err) {
    console.error('claim error', err && err.stack || err);
    return send(res, 500, { error: 'could not look up your subscription — try again, or email alex@midnightdev.dev' });
  }
}
