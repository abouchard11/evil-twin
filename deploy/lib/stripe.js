const API = 'https://api.stripe.com/v1';

function encode(params) {
  const out = new URLSearchParams();
  (function walk(value, prefix) {
    if (value === undefined || value === null) return;
    if (Array.isArray(value)) {
      value.forEach((v, i) => walk(v, `${prefix}[${i}]`));
    } else if (typeof value === 'object') {
      Object.entries(value).forEach(([k, v]) => walk(v, prefix ? `${prefix}[${k}]` : k));
    } else {
      out.append(prefix, String(value));
    }
  })(params, '');
  return out;
}

export async function stripe(path, { method = 'GET', params, query, idempotencyKey } = {}) {
  let url = API + path;
  if (query) {
    const q = encode(query);
    if (q.toString()) url += '?' + q.toString();
  }
  const headers = { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` };
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  const opts = { method, headers };
  if (params) {
    opts.body = encode(params);
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
  }
  const r = await fetch(url, opts);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = new Error((data && data.error && data.error.message) || `Stripe ${r.status}`);
    err.status = r.status;
    err.data = data;
    throw err;
  }
  return data;
}

// Evil Twin Pro prices, keyed by Stripe PRICE ID (not amount — the Stripe account sells
// other products, so a $19 subscription from another product must not claim an Evil Twin key).
export const PRO_PRICES = {
  price_1UsnyjF4AnhghO8OOfiOm0Zz: { plan: 'Pro · launch yearly', plan_note: '$99/yr launch price, first 100', allowance: 250, amount: 9900 },
  price_1UsnyhF4AnhghO8OCMYSeskk: { plan: 'Pro · yearly', plan_note: '$190/year', allowance: 500, amount: 19000 },
  price_1UsnyfF4AnhghO8Odi9lp7jZ: { plan: 'Pro · monthly', plan_note: '$19/month', allowance: 500, amount: 1900 },
  price_1UsnylF4AnhghO8OHwdfsoqq: { plan: 'Pro · agency seat', plan_note: '$39/seat/month', allowance: 500, amount: 3900 },
};

export function stripeStatusToLicense(status) {
  if (status === 'active' || status === 'trialing') return 'active';
  if (status === 'past_due') return 'past_due';
  return 'canceled';
}

export function subscriptionPeriodEnd(sub) {
  if (!sub) return null;
  const direct = sub.current_period_end;
  const item = sub.items && sub.items.data && sub.items.data[0];
  const fromItem = item && (item.current_period_end || (item.price && item.price.recurring && item.price.recurring.current_period_end));
  const secs = direct || fromItem;
  return secs ? new Date(secs * 1000).toISOString() : null;
}
