import { db } from '../../../lib/db.js';
import { cors, parseBody, send } from '../../../lib/http.js';
import { generateKey, normalizeKey } from '../../../lib/keys.js';
import { emailOk, getPartner } from '../../../lib/partners.js';
import { PRO_PLANS, stripe, stripeStatusToLicense, subscriptionPeriodEnd } from '../../../lib/stripe.js';

async function findProSubscription(email) {
  const customers = await stripe('/customers', { query: { email, limit: 10 } });
  for (const cus of customers.data || []) {
    const subs = await stripe('/subscriptions', { query: { customer: cus.id, status: 'all', limit: 10 } });
    for (const sub of subs.data || []) {
      if (!['active', 'trialing'].includes(sub.status)) continue;
      const item = sub.items && sub.items.data && sub.items.data[0];
      const amount = item && item.price && item.price.unit_amount;
      const meta = PRO_PLANS[amount];
      if (meta) return { customerId: cus.id, sub, meta, amount };
    }
  }
  return null;
}

async function resolvePartner(sql, candidates) {
  for (const c of candidates) {
    const p = await getPartner(sql, c);
    if (p) return p.code;
  }
  return null;
}

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' });

  try {
    const sql = db();
    const body = parseBody(req) || {};
    const email = String(body.email || '').trim().toLowerCase();
    const bodyRef = String(body.ref || '').trim();
    if (!emailOk(email)) return send(res, 400, { error: 'enter the email you used at checkout' });

    const existing = await sql`select * from licenses where lower(email) = ${email} and status = 'active' order by created_at asc limit 1`;
    if (existing[0]) {
      if (!existing[0].partner_code) {
        const ref = await resolvePartner(sql, [bodyRef]);
        if (ref) await sql`update licenses set partner_code = ${ref} where key = ${existing[0].key} and partner_code is null`;
      }
      return send(res, 200, { ok: true, key: existing[0].key, plan: existing[0].plan, found: true });
    }

    const hit = await findProSubscription(email);
    if (!hit) {
      return send(res, 404, {
        error: 'No active Evil Twin Pro subscription found for that email. Paid with a different email? Email alex@midnightdev.dev.',
      });
    }

    const { customerId, sub, meta, amount } = hit;

    // Attribution: checkout session client_reference_id set by partner links (fallback: claim body ref).
    let sessionRef = '';
    try {
      const sessions = await stripe('/checkout/sessions', { query: { subscription: sub.id, limit: 1 } });
      sessionRef = (sessions.data && sessions.data[0] && sessions.data[0].client_reference_id) || '';
    } catch (err) {
      console.error('session lookup failed', err && err.message);
    }
    const partnerCode = await resolvePartner(sql, [sessionRef, bodyRef]);

    // Idempotent: a webhook may have created the licence already.
    const bySub = await sql`select * from licenses where stripe_subscription_id = ${sub.id} limit 1`;
    if (bySub[0]) {
      if (!bySub[0].partner_code && partnerCode) {
        await sql`update licenses set partner_code = ${partnerCode} where key = ${bySub[0].key} and partner_code is null`;
      }
      return send(res, 200, { ok: true, key: bySub[0].key, plan: bySub[0].plan, found: true });
    }

    const key = generateKey();
    const inserted = await sql`
      insert into licenses (key, email, plan, plan_note, status, allowance, overage_per_1000,
                            stripe_customer_id, stripe_subscription_id, price_amount, renews_at, partner_code)
      values (${key}, ${email}, ${meta.plan}, ${meta.plan_note}, ${stripeStatusToLicense(sub.status)},
              ${meta.allowance}, 10, ${customerId}, ${sub.id}, ${amount}, ${subscriptionPeriodEnd(sub)}, ${partnerCode})
      on conflict (stripe_subscription_id) do nothing
      returning key, plan`;

    if (inserted[0]) return send(res, 200, { ok: true, key: normalizeKey(inserted[0].key), plan: inserted[0].plan, found: false });
    const again = await sql`select * from licenses where stripe_subscription_id = ${sub.id} limit 1`;
    return send(res, 200, { ok: true, key: again[0].key, plan: again[0].plan, found: true });
  } catch (err) {
    console.error('claim error', err && err.stack || err);
    return send(res, 500, { error: 'could not look up your subscription — try again, or email alex@midnightdev.dev' });
  }
}
