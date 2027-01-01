import { db } from '../../../lib/db.js';
import { cors, parseBody, send } from '../../../lib/http.js';
import { generateKey, isActive, normalizeKey } from '../../../lib/keys.js';
import { PRO_PLANS, stripe, stripeStatusToLicense, subscriptionPeriodEnd } from '../../../lib/stripe.js';

function emailOk(e) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 200;
}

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

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' });

  try {
    const sql = db();
    const email = String((parseBody(req) || {}).email || '').trim().toLowerCase();
    if (!emailOk(email)) return send(res, 400, { error: 'enter the email you used at checkout' });

    const existing = await sql`select * from licenses where lower(email) = ${email} and status = 'active' order by created_at asc limit 1`;
    if (existing[0]) {
      return send(res, 200, { ok: true, key: existing[0].key, plan: existing[0].plan, found: true });
    }

    const hit = await findProSubscription(email);
    if (!hit) {
      return send(res, 404, {
        error: 'No active Evil Twin Pro subscription found for that email. Paid with a different email? Email alex@midnightdev.dev.',
      });
    }

    const { customerId, sub, meta, amount } = hit;

    // Idempotent: a webhook may have created the licence already.
    const bySub = await sql`select * from licenses where stripe_subscription_id = ${sub.id} limit 1`;
    if (bySub[0]) {
      return send(res, 200, { ok: true, key: bySub[0].key, plan: bySub[0].plan, found: true });
    }

    const key = generateKey();
    const inserted = await sql`
      insert into licenses (key, email, plan, plan_note, status, allowance, overage_per_1000,
                            stripe_customer_id, stripe_subscription_id, price_amount, renews_at)
      values (${key}, ${email}, ${meta.plan}, ${meta.plan_note}, ${stripeStatusToLicense(sub.status)},
              ${meta.allowance}, 10, ${customerId}, ${sub.id}, ${amount}, ${subscriptionPeriodEnd(sub)})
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
