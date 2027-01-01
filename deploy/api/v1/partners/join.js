import { db } from '../../../lib/db.js';
import { cors, parseBody, send, siteUrl } from '../../../lib/http.js';
import { cleanCode, emailOk, getPartner, randomCodeSuffix, slugifyName } from '../../../lib/partners.js';

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });

  try {
    const sql = db();
    const body = parseBody(req);
    const name = String(body.name || '').trim().slice(0, 80);
    const email = String(body.email || '').trim().toLowerCase();
    const audience = String(body.audience || '').trim().slice(0, 300);
    if (!name) return send(res, 400, { error: 'add your name' });
    if (!emailOk(email)) return send(res, 400, { error: 'add a valid email' });

    const origin = siteUrl(req);
    const existing = await sql`select * from partners where lower(email) = ${email} limit 1`;
    if (existing[0]) {
      const p = existing[0];
      return send(res, 200, {
        ok: true,
        already: true,
        code: p.code,
        name: p.name,
        link: `${origin}/r/${p.code}`,
        dashboard: `${origin}/partners.html?p=${p.code}`,
      });
    }

    const base = slugifyName(name);
    let code = '';
    for (let i = 0; i < 8; i++) {
      code = `${base}-${randomCodeSuffix(3)}`;
      const clash = await sql`select 1 from partners where code = ${code} limit 1`;
      if (!clash.length) break;
      code = '';
    }
    if (!code) code = `${base}-${randomCodeSuffix(5)}`;

    await sql`insert into partners (code, email, name, audience) values (${cleanCode(code)}, ${email}, ${name}, ${audience || null})`;
    return send(res, 200, {
      ok: true,
      already: false,
      code,
      name,
      link: `${origin}/r/${code}`,
      dashboard: `${origin}/partners.html?p=${code}`,
    });
  } catch (err) {
    console.error('partner join error', err && err.stack || err);
    return send(res, 500, { error: 'could not create your partner link — try again' });
  }
}
