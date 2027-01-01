import { db } from '../../../lib/db.js';
import { send } from '../../../lib/http.js';
import { sendLicenseEmail } from '../../../lib/mail.js';
import { PRO_PLANS, stripe, stripeStatusToLicense, subscriptionPeriodEnd } from '../../../lib/stripe.js';

export const config = { maxDuration: 30 };

async function upsertFromSubscription(subId, emailHint) {
  const sql = db();
  const sub = await stripe(`/subscriptions/${subId}`);
  const item = sub.items && sub.items.data && sub.items.data[0];
  const amount = item && item.price && item.price.unit_amount;
  const meta = PRO_PLANS[amount];
  if (!meta) return { skipped: `not a Pro price (${amount})` };

  let email = emailHint || '';
  if (!email && sub.customer) {
    try {
      const cus = typeof sub.customer === 'string' ? await stripe(`/customers/${sub.customer}`) : sub.customer;
      email = (cus && cus.email) || '';
    } catch (err) {
      console.error('customer lookup failed', err && err.message);
    }
  }
  const status = stripeStatusToLicense(sub.status);
  const renewsAt = subscriptionPeriodEnd(sub);

  const existing = await sql`select * from licenses where stripe_subscription_id = ${subId} limit 1`;
  if (existing[0]) {
    await sql`
      update licenses set status = ${status}, renews_at = ${renewsAt},
        email = COALESCE(NULLIF(${email}, ''), email), plan = ${meta.plan}, plan_note = ${meta.plan_note}, allowance = ${meta.allowance}
      where stripe_subscription_id = ${subId}`;
    return { key: existing[0].key, created: false };
  }

  const crypto = globalThis.crypto;
  const alphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  let s = '';
  for (let i = 0; i < 12; i++) s += alphabet[bytes[i] % alphabet.length];
  const key = `ET-PRO-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;

  const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer && sub.customer.id;
  const inserted = await sql`
    insert into licenses (key, email, plan, plan_note, status, allowance, overage_per_1000,
                          stripe_customer_id, stripe_subscription_id, price_amount, renews_at)
    values (${key}, ${email || null}, ${meta.plan}, ${meta.plan_note}, ${status}, ${meta.allowance}, 10,
            ${customerId || null}, ${subId}, ${amount}, ${renewsAt})
    on conflict (stripe_subscription_id) do nothing
    returning key`;
  const licenceKey = inserted[0] ? inserted[0].key : (await sql`select key from licenses where stripe_subscription_id = ${subId} limit 1`)[0].key;
  const created = !!inserted[0];
  if (created && email) {
    await sendLicenseEmail(email, { key: licenceKey, plan: meta.plan });
  }
  return { key: licenceKey, created };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });

  try {
    let event = req.body;
    if (typeof event === 'string') event = JSON.parse(event);
    if (!event || typeof event === 'object' && !event.id && Buffer.isBuffer(req.body)) event = JSON.parse(req.body.toString('utf8'));
    if (!event || !event.id) return send(res, 400, { error: 'missing event id' });

    // Trust the event from Stripe's API rather than the raw webhook body (no body-parser dependence).
    const verified = await stripe(`/events/${encodeURIComponent(event.id)}`);
    if (!verified || verified.id !== event.id) return send(res, 400, { error: 'event not found' });

    const type = verified.type;
    const obj = (verified.data && verified.data.object) || {};
    let handled = null;

    if (type === 'checkout.session.completed' && obj.mode === 'subscription' && obj.subscription) {
      const email = (obj.customer_details && obj.customer_details.email) || obj.customer_email || '';
      handled = await upsertFromSubscription(String(obj.subscription), email);
    } else if (type === 'customer.subscription.created' || type === 'customer.subscription.updated') {
      handled = await upsertFromSubscription(String(obj.id), '');
    } else if (type === 'customer.subscription.deleted') {
      const sql = db();
      await sql`update licenses set status = 'canceled' where stripe_subscription_id = ${String(obj.id)}`;
      handled = { canceled: String(obj.id) };
    }

    return send(res, 200, { received: true, type, handled });
  } catch (err) {
    console.error('stripe webhook error', err && err.stack || err);
    return send(res, 500, { error: 'webhook error' });
  }
}
