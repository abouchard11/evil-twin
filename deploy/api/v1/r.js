import { db, todayUTC } from '../../lib/db.js';
import { cleanCode, getPartner, REF_COOKIE, REF_COOKIE_MAX_AGE } from '../../lib/partners.js';

export default async function handler(req, res) {
  const raw = cleanCode(req.query && req.query.code);
  let ok = false;
  try {
    const sql = db();
    const p = await getPartner(sql, raw);
    if (p) {
      ok = true;
      await sql`
        insert into partner_clicks (partner_code, day, clicks) values (${p.code}, ${todayUTC()}::date, 1)
        on conflict (partner_code, day) do update set clicks = partner_clicks.clicks + 1`;
      res.setHeader('Set-Cookie', `${REF_COOKIE}=${p.code}; Path=/; Max-Age=${REF_COOKIE_MAX_AGE}; SameSite=Lax; Secure`);
    }
  } catch (err) {
    console.error('r redirect error', err && err.message);
  }
  res.statusCode = 302;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Location', ok ? '/?ref=' + encodeURIComponent(raw) : '/');
  res.end();
}
