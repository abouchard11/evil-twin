import { db } from '../../../lib/db.js';
import { bearer, cors, parseBody, send, siteUrl } from '../../../lib/http.js';
import { cleanCode, emailOk, getPartner, partnerTokenOk } from '../../../lib/partners.js';
import { stripe } from '../../../lib/stripe.js';

// Partner dashboard API. Every call needs the session token issued at join (or by a sign-in code).
// GET  /v1/partners/me?code=...&token=...   → partner info, stats, commissions
// POST /v1/partners/me { code, token, payout_email, name?, audience? } → update details
export default async function handler(req, res) {
  cors(req, res);
  if (req.method === 'OPTIONS') return send(res, 204, {});
  try {
    const sql = db();
    const origin = siteUrl(req);
    const body = req.method === 'POST' ? (parseBody(req) || {}) : {};
    const code = cleanCode(req.method === 'POST' ? body.code : (req.query && req.query.code));
    const token = String(
      (req.method === 'POST' ? body.token : (req.query && req.query.token)) || bearer(req) || ''
    ).trim();

    const p = await getPartner(sql, code);
    if (!p || !partnerTokenOk(p, token)) {
      return send(res, 401, { error: 'partner sign-in expired — request a new code on the partner page' });
    }

    if (req.method === 'POST') {
      const payoutEmail = String(body.payout_email || '').trim().toLowerCase();
      if (payoutEmail && !emailOk(payoutEmail)) {
        return send(res, 400, { error: 'that payout email does not look right' });
      }
      const name = body.name != null ? String(body.name || '').trim().slice(0, 80) : p.name;
      const audience = body.audience != null ? String(body.audience || '').trim().slice(0, 300) : p.audience;
      await sql`update partners set payout_email = ${payoutEmail || p.payout_email || null}, name = ${name || p.name}, audience = ${audience || p.audience || null} where code = ${p.code}`;
      return send(res, 200, { ok: true });
    }

    if (req.method !== 'GET') return send(res, 405, { error: 'method not allowed' });

    const clickRows = await sql`select coalesce(sum(clicks), 0)::int as total from partner_clicks where partner_code = ${p.code}`;
    const click30 = await sql`select coalesce(sum(clicks), 0)::int as total from partner_clicks where partner_code = ${p.code} and day >= (current_date - 29)`;
    const lic = await sql`select count(*)::int as n, count(*) filter (where status = 'active')::int as active from licenses where partner_code = ${p.code}`;
    const totals = await sql`
      select
        coalesce(sum(commission_cents), 0)::int as earned,
        coalesce(sum(commission_cents) filter (where payout_status = 'pending'), 0)::int as pending,
        coalesce(sum(commission_cents) filter (where payout_status = 'paid'), 0)::int as paid
      from commissions where partner_code = ${p.code}`;
    const recent = await sql`
      select id, kind, description, amount_cents, commission_cents, currency, created_at, payout_status
      from commissions where partner_code = ${p.code}
      order by created_at desc limit 25`;
    const studio = await sql`select count(*)::int as n from studio_referrals where partner_code = ${p.code}`;

    let payouts = { connected: false, details_submitted: false, payouts_enabled: false };
    if (p.stripe_account_id) {
      try {
        const acct = await stripe(`/accounts/${p.stripe_account_id}`);
        payouts = {
          connected: true,
          details_submitted: !!acct.details_submitted,
          payouts_enabled: !!acct.payouts_enabled,
          charges_enabled: !!acct.charges_enabled,
        };
      } catch (err) {
        console.error('stripe account status failed', err && err.message);
        payouts = { connected: true, details_submitted: false, payouts_enabled: false };
      }
    }

    return send(res, 200, {
      partner: {
        code: p.code,
        name: p.name,
        email: p.email,
        audience: p.audience || '',
        payout_email: p.payout_email || '',
        created_at: p.created_at,
      },
      link: `${origin}/r/${p.code}`,
      dashboard: `${origin}/partners.html?p=${p.code}`,
      stats: {
        clicks_total: clickRows[0].total,
        clicks_30d: click30[0].total,
        referrals: lic[0].n,
        active_pro: lic[0].active,
        studio_referrals: studio[0].n,
        earned_cents: totals[0].earned,
        pending_cents: totals[0].pending,
        paid_cents: totals[0].paid,
      },
      commissions: recent,
      payouts,
    });
  } catch (err) {
    console.error('partner me error', err && err.stack || err);
    return send(res, 500, { error: 'partner service error' });
  }
}
