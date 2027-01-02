import { db } from '../../../lib/db.js';
import { send } from '../../../lib/http.js';
import { sendLicenseEmail } from '../../../lib/mail.js';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { generateKey } from '../../../lib/keys.js';
import { PRO_PRICES, stripe, stripeStatusToLicense, subscriptionPeriodEnd } from '../../../lib/stripe.js';
import { PRO_RATE, STUDIO_RATE, STUDIO_AMOUNTS, STUDIO_PILOT_AMOUNTS, getPartner, withinProWindow } from '../../../lib/partners.js';

export const config = { maxDuration: 30, api: { bodyParser: false } };

// The signature is over the exact bytes Stripe sent, so take the body unparsed when the runtime allows it.
async function readRawBody(req) {
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  if (typeof req.body === 'string') return req.body;
  if (req && typeof req.on === 'function') {
    const chunks = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    if (chunks.length) return Buffer.concat(chunks).toString('utf8');
  }
  return req.body && typeof req.body === 'object' ? JSON.stringify(req.body) : '';
}

// The Stripe account sells other products too: only prices/products tagged project=evil-twin count.
async function priceIsEvilTwin(price) {
  if (!price) return false;
  const prod = price.product;
  const prodId = typeof prod === 'string' ? prod : prod && prod.id;
  if (!prodId) return false;
  try {
    const p = prod && typeof prod === 'object' && prod.metadata ? prod : await stripe(`/products/${prodId}`);
    return !!(p && p.metadata && p.metadata.project === 'evil-twin');
  } catch (err) {
    console.error('product lookup failed', err && err.message);
    return false;
  }
}

async function sessionIsEvilTwinStudio(session) {
  if (session.metadata && session.metadata.project === 'evil-twin') return true;
  try {
    const items = await stripe(`/checkout/sessions/${session.id}/line_items`, { query: { limit: 1 } });
    const item = items.data && items.data[0];
    return !!(item && await priceIsEvilTwin(item.price));
  } catch (err) {
    console.error('session items lookup failed', err && err.message);
    return false;
  }
}

async function partnerOrNull(sql, code, buyerEmail) {
  const p = await getPartner(sql, code);
  if (!p) return null;
  // No self-referrals: the partner's own email buying through their own link does not earn commission.
  if (buyerEmail && p.email && String(p.email).toLowerCase() === String(buyerEmail).toLowerCase()) return null;
  return p.code;
}

async function upsertFromSubscription(subId, emailHint, partnerHint) {
  const sql = db();
  const sub = await stripe(`/subscriptions/${subId}`);
  const item = sub.items && sub.items.data && sub.items.data[0];
  const price = item && item.price;
  const amount = price && price.unit_amount;

  let email = emailHint || '';
  if (!email && sub.customer) {
    try {
      const cus = typeof sub.customer === 'string' ? await stripe(`/customers/${sub.customer}`) : sub.customer;
      email = (cus && cus.email) || '';
    } catch (err) {
      console.error('customer lookup failed', err && err.message);
    }
  }
  const partnerCode = await partnerOrNull(sql, partnerHint, email);
  const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer && sub.customer.id;

  // Studio subscriptions are not Pro licences — record the referral for invoicing.
  if (STUDIO_AMOUNTS.includes(amount) && await priceIsEvilTwin(price)) {
    if (partnerCode) {
      await sql`
        insert into studio_referrals (stripe_subscription_id, stripe_customer_id, partner_code, email)
        values (${subId}, ${customerId || null}, ${partnerCode}, ${email || null})
        on conflict (stripe_subscription_id) do update set partner_code = COALESCE(studio_referrals.partner_code, ${partnerCode})`;
    }
    return { studio: true, partner: partnerCode };
  }

  const meta = PRO_PRICES[price && price.id];
  if (!meta) return { skipped: `not a Pro price (${amount})` };
  const status = stripeStatusToLicense(sub.status);
  const renewsAt = subscriptionPeriodEnd(sub);

  const existing = await sql`select * from licenses where stripe_subscription_id = ${subId} limit 1`;
  if (existing[0]) {
    await sql`
      update licenses set status = ${status}, renews_at = ${renewsAt},
        email = COALESCE(NULLIF(${email}, ''), email), plan = ${meta.plan}, plan_note = ${meta.plan_note}, allowance = ${meta.allowance},
        partner_code = COALESCE(partner_code, ${partnerCode})
      where stripe_subscription_id = ${subId}`;
    return { key: existing[0].key, created: false };
  }

  const key = generateKey();
  const inserted = await sql`
    insert into licenses (key, email, plan, plan_note, status, allowance, overage_per_1000,
                          stripe_customer_id, stripe_subscription_id, price_amount, renews_at, partner_code)
    values (${key}, ${email || null}, ${meta.plan}, ${meta.plan_note}, ${status}, ${meta.allowance}, 10,
            ${customerId || null}, ${subId}, ${amount}, ${renewsAt}, ${partnerCode})
    on conflict (stripe_subscription_id) do nothing
    returning key`;
  const licenceKey = inserted[0] ? inserted[0].key : (await sql`select key from licenses where stripe_subscription_id = ${subId} limit 1`)[0].key;
  const created = !!inserted[0];
  if (created && email) {
    await sendLicenseEmail(email, { key: licenceKey, plan: meta.plan });
  }
  return { key: licenceKey, created };
}

async function recordCommission(sql, { partnerCode, kind, licenseKey, invoiceId, sessionId, amountCents, rate, description }) {
  const commission = Math.round((Number(amountCents) || 0) * rate);
  if (!commission) return null;
  const inserted = await sql`
    insert into commissions (partner_code, kind, license_key, stripe_invoice_id, stripe_session_id, amount_cents, commission_cents, description)
    values (${partnerCode}, ${kind}, ${licenseKey || null}, ${invoiceId || null}, ${sessionId || null}, ${Math.round(Number(amountCents) || 0)}, ${commission}, ${description || null})
    on conflict do nothing
    returning id`;
  return inserted[0] ? commission : null;
}

async function handleInvoicePaid(eventObj) {
  const sql = db();
  const subId = eventObj.subscription ? String(eventObj.subscription) : '';
  if (!subId) return null;

  if (eventObj.currency && eventObj.currency !== 'usd') return null;
  const grossCents = eventObj.subtotal != null ? eventObj.subtotal : eventObj.amount_paid;
  if (!grossCents || grossCents <= 0) return null;

  const licRows = await sql`select * from licenses where stripe_subscription_id = ${subId} limit 1`;
  const lic = licRows[0];
  if (lic) {
    if (!lic.partner_code) return null;
    if (!withinProWindow(lic.created_at)) return null;
    const c = await recordCommission(sql, {
      partnerCode: lic.partner_code,
      kind: 'pro',
      licenseKey: lic.key,
      invoiceId: eventObj.id,
      amountCents: grossCents,
      rate: PRO_RATE,
      description: `Pro — ${lic.plan || 'subscription'} — ${lic.email || ''}`.trim(),
    });
    return { pro: c };
  }

  const studioRows = await sql`select * from studio_referrals where stripe_subscription_id = ${subId} limit 1`;
  const st = studioRows[0];
  if (st && st.partner_code) {
    const c = await recordCommission(sql, {
      partnerCode: st.partner_code,
      kind: 'studio',
      invoiceId: eventObj.id,
      amountCents: grossCents,
      rate: STUDIO_RATE,
      description: `Studio — ${st.email || 'client'}`,
    });
    return { studio: c };
  }
  return null;
}

// Stripe-Signature: t=<unix>,v1=<hex hmac-sha256(secret, "t.payload")>. Reject anything older than 5 min.
export function verifySignature(rawBody, header) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return { ok: false, reason: 'STRIPE_WEBHOOK_SECRET is not set' };
  const parts = { t: [], v1: [] };
  for (const piece of String(header || '').split(',')) {
    const [k, v] = piece.split('=');
    if (k && v) (parts[k.trim()] = parts[k.trim()] || []).push(v.trim());
  }
  const ts = Number(parts.t[0] || 0);
  if (!ts || Math.abs(Date.now() / 1000 - ts) > 300) return { ok: false, reason: 'timestamp outside tolerance' };
  const expected = createHmac('sha256', secret).update(`${ts}.${rawBody}`).digest('hex');
  const match = parts.v1.some((sig) => sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected)));
  return match ? { ok: true } : { ok: false, reason: 'signature mismatch' };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });

  try {
    const rawBody = await readRawBody(req);
    const sig = verifySignature(rawBody, req.headers['stripe-signature'] || req.headers['Stripe-Signature']);
    if (!sig.ok) {
      console.error('stripe webhook signature rejected:', sig.reason);
      return send(res, 400, { error: 'invalid signature' });
    }
    let event;
    try { event = JSON.parse(rawBody); } catch { return send(res, 400, { error: 'invalid JSON' }); }
    if (!event || !event.id) return send(res, 400, { error: 'missing event id' });

    // Trust the event from Stripe's API rather than the raw webhook body (no body-parser dependence).
    const verified = await stripe(`/events/${encodeURIComponent(event.id)}`);
    if (!verified || verified.id !== event.id) return send(res, 400, { error: 'event not found' });

    const sql = db();
    const type = verified.type;
    const obj = (verified.data && verified.data.object) || {};
    let handled = null;

    if (type === 'checkout.session.completed') {
      const ref = obj.client_reference_id || '';
      if (obj.mode === 'subscription' && obj.subscription) {
        const email = (obj.customer_details && obj.customer_details.email) || obj.customer_email || '';
        handled = await upsertFromSubscription(String(obj.subscription), email, ref);
      } else if (obj.mode === 'payment' && obj.payment_status === 'paid' && STUDIO_PILOT_AMOUNTS.includes(obj.amount_total) && await sessionIsEvilTwinStudio(obj)) {
        // Studio pilot (one-time $1,500): credit the partner immediately at 20%.
        const buyerEmail = (obj.customer_details && obj.customer_details.email) || obj.customer_email || '';
        const partnerCode = await partnerOrNull(sql, ref, buyerEmail);
        if (partnerCode) {
          const c = await recordCommission(sql, {
            partnerCode,
            kind: 'studio_pilot',
            sessionId: obj.id,
            amountCents: obj.amount_total,
            rate: STUDIO_RATE,
            description: `Studio pilot — ${(obj.customer_details && obj.customer_details.email) || obj.customer_email || ''}`.trim(),
          });
          handled = { studio_pilot: c, partner: partnerCode };
        }
      }
    } else if (type === 'customer.subscription.created' || type === 'customer.subscription.updated') {
      handled = await upsertFromSubscription(String(obj.id), '', '');
    } else if (type === 'customer.subscription.deleted') {
      await sql`update licenses set status = 'canceled' where stripe_subscription_id = ${String(obj.id)}`;
      handled = { canceled: String(obj.id) };
    } else if (type === 'invoice.paid') {
      handled = await handleInvoicePaid(obj);
    }

    return send(res, 200, { received: true, type, handled });
  } catch (err) {
    console.error('stripe webhook error', err && err.stack || err);
    return send(res, 500, { error: 'webhook error' });
  }
}
