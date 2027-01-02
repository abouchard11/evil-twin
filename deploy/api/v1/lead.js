import { db } from '../../lib/db.js';
import { cors, parseBody, send } from '../../lib/http.js';
import { emailOk } from '../../lib/partners.js';
import { requestIp } from '../../lib/codes.js';
import { sendLeadEmail } from '../../lib/mail.js';

// POST /v1/lead { email, page, note? } → saves a pilot interest email and notifies Alex.
// The page tells us which vertical asked (dental, freight, county).
// A lead is only marked notified_at after the email actually went out; unnotified leads are
// retried (oldest first) on the next submission, so a Gmail hiccup never loses a lead.
export default async function handler(req, res) {
  cors(req, res);
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });

  try {
    const body = parseBody(req) || {};
    const email = String(body.email || '').trim().toLowerCase();
    const page = String(body.page || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40);
    const note = String(body.note || '').trim().slice(0, 300);
    if (!emailOk(email)) return send(res, 400, { error: 'add a valid email' });
    if (!page) return send(res, 400, { error: 'missing page' });

    const sql = db();
    const ip = requestIp(req) || null;
    const recent = await sql`select count(*)::int as n from leads where ip = ${ip} and created_at > now() - interval '1 hour'`;
    if (((recent[0] && recent[0].n) || 0) >= 30) return send(res, 429, { error: 'too many requests — try again later' });

    await sql`
      insert into leads (email, page, note, ip)
      values (${email}, ${page}, ${note || null}, ${ip})
      on conflict (lower(email), page) do nothing`;

    // Claim each unnotified lead atomically before sending; revert the claim if Gmail rejects it.
    for (let i = 0; i < 3; i++) {
      const claimed = await sql`
        update leads set notify_lease = now()
        where id = (
          select id from leads
          where notified_at is null and (notify_lease is null or notify_lease < now() - interval '5 minutes')
          order by created_at asc limit 1 for update skip locked
        )
        returning id, email, page, note`;
      const row = claimed[0];
      if (!row) break;
      const ok = await sendLeadEmail(row);
      if (ok) await sql`update leads set notified_at = now(), notify_lease = null where id = ${row.id}`;
      else await sql`update leads set notify_lease = null where id = ${row.id}`;
    }
    return send(res, 200, { ok: true });
  } catch (err) {
    console.error('lead error', err && err.stack || err);
    return send(res, 500, { error: 'could not save that — try again, or email alex@midnightdev.dev' });
  }
}
