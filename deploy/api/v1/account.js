import { db, fmtDate, monthLabelUTC, monthStartUTC, resetsLabelUTC } from '../../lib/db.js';
import { bearer, cors, send, siteUrl } from '../../lib/http.js';
import { getLicense, isActive } from '../../lib/keys.js';
import { stripe } from '../../lib/stripe.js';
import { PACKS, packMeta } from '../../lib/packs.js';

export default async function handler(req, res) {
  cors(req, res);
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (req.method !== 'GET') return send(res, 405, { error: 'method not allowed' });

  try {
    const sql = db();
    const key = bearer(req) || (req.query && req.query.key);
    const lic = await getLicense(sql, key);
    if (!lic) return send(res, 401, { error: 'licence key not recognised' });

    const now = new Date();
    const monthStart = monthStartUTC(now);
    const today = now.toISOString().slice(0, 10);
    const weekAgo = new Date(now.getTime() - 6 * 86400 * 1000).toISOString().slice(0, 10);

    const monthRows = await sql`
      select coalesce(sum(solves), 0)::int as used
      from usage_daily where key = ${lic.key} and day >= ${monthStart}::date`;
    const used = (monthRows[0] && monthRows[0].used) || 0;
    const overRows = await sql`
      select coalesce(sum(solves), 0)::int as n
      from overage_daily where key = ${lic.key} and day >= ${monthStart}::date`;
    const overageSolves = (overRows[0] && overRows[0].n) || 0;

    const dailyRows = await sql`
      select day::text as date, solves::int as solves
      from usage_daily where key = ${lic.key} and day >= ${weekAgo}::date
      order by day`;
    const byDay = new Map(dailyRows.map((r) => [r.date, Number(r.solves) || 0]));
    const daily = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86400 * 1000).toISOString().slice(0, 10);
      daily.push({ date: d, solves: byDay.get(d) || 0 });
    }

    let billing_url = 'mailto:alex@midnightdev.dev?subject=Evil%20Twin%20Pro%20billing';
    if (lic.stripe_customer_id) {
      try {
        const portal = await stripe('/billing_portal/sessions', {
          method: 'POST',
          params: { customer: lic.stripe_customer_id, return_url: `${siteUrl(req)}/account.html` },
        });
        if (portal && portal.url) billing_url = portal.url;
      } catch (err) {
        console.error('billing portal failed', err && err.message);
      }
    }

    const origin = siteUrl(req);
    const packs = PACKS.map((p) => ({
      ...packMeta(p),
      url: `${origin}/v1/packs/${p.id}?key=${encodeURIComponent(lic.key)}`,
    }));

    return send(res, 200, {
      key: lic.key,
      plan: lic.plan || 'Evil Twin Pro',
      plan_note: lic.plan_note || '',
      status: isActive(lic) ? 'active' : lic.status || 'active',
      renews: fmtDate(lic.renews_at),
      email: lic.email || '',
      billing_url,
      allowance: lic.allowance || 500,
      used,
      overage_solves: overageSolves,
      overage_cents: overageSolves,
      overage_per_1000: lic.overage_per_1000 || 10,
      period_label: monthLabelUTC(now),
      resets: resetsLabelUTC(now),
      daily,
      packs,
    });
  } catch (err) {
    console.error('account error', err && err.stack || err);
    return send(res, 500, { error: 'account service error' });
  }
}
