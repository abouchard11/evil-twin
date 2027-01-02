import { db, monthStartUTC } from '../../../lib/db.js';
import { bearer, cors, send } from '../../../lib/http.js';
import { getLicense, isActive } from '../../../lib/keys.js';

export default async function handler(req, res) {
  cors(req, res);
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (req.method !== 'GET') return send(res, 405, { error: 'method not allowed' });

  try {
    const sql = db();
    const key = bearer(req) || (req.query && req.query.key);
    const lic = await getLicense(sql, key);
    if (!lic) return send(res, 401, { error: 'licence key not recognised' });

    const rows = await sql`
      select coalesce(sum(solves), 0)::int as used
      from usage_daily where key = ${lic.key} and day >= ${monthStartUTC()}::date`;

    return send(res, 200, {
      ok: true,
      key: lic.key,
      status: isActive(lic) ? 'active' : lic.status,
      plan: lic.plan || 'Evil Twin Pro',
      email: lic.email || '',
      allowance: lic.allowance || 500,
      used: (rows[0] && rows[0].used) || 0,
      device_id: lic.device_id || null,
      device_name: lic.device_name || null,
      activated_at: lic.activated_at || null,
    });
  } catch (err) {
    console.error('status error', err && err.stack || err);
    return send(res, 500, { error: 'license service error' });
  }
}
