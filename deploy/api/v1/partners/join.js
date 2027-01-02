import { db } from '../../../lib/db.js';
import { cors, parseBody, send, siteUrl } from '../../../lib/http.js';
import { cleanCode, emailOk, newPartnerToken, randomCodeSuffix, slugifyName } from '../../../lib/partners.js';
import { issueCode, normalizeCode, requestIp, verifyCode } from '../../../lib/codes.js';
import { sendLoginCodeEmail } from '../../../lib/mail.js';

// POST /v1/partners/join
//   { name, email, audience }        → new partner: creates the link, returns { code, link, dashboard, token }
//   { email } for an existing email  → emails a 6-digit code, returns { already: true, sent: true } (never the code)
//   { email, code }                  → verifies the code and returns a fresh session { code, link, dashboard, token }
export default async function handler(req, res) {
  cors(req, res);
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });

  try {
    const sql = db();
    const body = parseBody(req) || {};
    const email = String(body.email || '').trim().toLowerCase();
    if (!emailOk(email)) return send(res, 400, { error: 'add a valid email' });
    const origin = siteUrl(req);
    const code = normalizeCode(body.code);

    if (code) {
      const verified = await verifyCode(sql, { purpose: 'partner', email, code });
      if (!verified) return send(res, 400, { error: 'that code is wrong or has expired — request a new one' });
      const rows = await sql`select * from partners where lower(email) = ${email} limit 1`;
      const p = rows[0];
      if (!p) return send(res, 404, { error: 'no partner account for that email' });
      const { token, hash } = newPartnerToken();
      await sql`update partners set session_hash = ${hash} where code = ${p.code}`;
      return send(res, 200, {
        ok: true,
        already: true,
        code: p.code,
        name: p.name,
        link: `${origin}/r/${p.code}`,
        dashboard: `${origin}/partners.html?p=${p.code}`,
        token,
      });
    }

    const existing = await sql`select code from partners where lower(email) = ${email} limit 1`;
    if (existing[0]) {
      const issued = await issueCode(sql, { purpose: 'partner', email, ip: requestIp(req) });
      if (!issued) return send(res, 429, { error: 'too many codes requested — wait a few minutes and try again' });
      const sent = await sendLoginCodeEmail(email, { code: issued, purpose: 'partner' });
      if (!sent) {
        console.error('partner code email not sent', email);
        return send(res, 503, { error: 'could not send a code right now — try again in a minute' });
      }
      return send(res, 200, {
        ok: true,
        already: true,
        sent: true,
        message: 'We sent a 6-digit code to that email to open your partner dashboard.',
      });
    }

    const name = String(body.name || '').trim().slice(0, 80);
    const audience = String(body.audience || '').trim().slice(0, 300);
    if (!name) return send(res, 400, { error: 'add your name' });

    const base = slugifyName(name);
    let codeOut = '';
    for (let i = 0; i < 8; i++) {
      codeOut = `${base}-${randomCodeSuffix(3)}`;
      const clash = await sql`select 1 from partners where code = ${codeOut} limit 1`;
      if (!clash.length) break;
      codeOut = '';
    }
    if (!codeOut) codeOut = `${base}-${randomCodeSuffix(5)}`;

    const { token, hash } = newPartnerToken();
    await sql`insert into partners (code, email, name, audience, session_hash)
              values (${cleanCode(codeOut)}, ${email}, ${name}, ${audience || null}, ${hash})`;
    return send(res, 200, {
      ok: true,
      already: false,
      code: codeOut,
      name,
      link: `${origin}/r/${codeOut}`,
      dashboard: `${origin}/partners.html?p=${codeOut}`,
      token,
    });
  } catch (err) {
    console.error('partner join error', err && err.stack || err);
    return send(res, 500, { error: 'could not create your partner link — try again' });
  }
}
