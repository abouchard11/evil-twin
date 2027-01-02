import { db } from '../../../lib/db.js';
import { bearer, cors, parseBody, send } from '../../../lib/http.js';
import { getLicense, isActive, normalizeKey } from '../../../lib/keys.js';

export default async function handler(req, res) {
  cors(req, res);
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' });

  try {
    const sql = db();
    const body = parseBody(req);
    const rawKey = body.key || bearer(req);
    const deviceId = String(body.device_id || '').trim().slice(0, 200);
    const deviceName = String(body.device_name || '').trim().slice(0, 200);

    const lic = await getLicense(sql, rawKey);
    if (!lic) return send(res, 404, { error: 'licence key not recognised' });
    if (!isActive(lic)) return send(res, 402, { error: `licence is ${lic.status}` });
    if (deviceId && lic.device_id && lic.device_id !== deviceId) {
      return send(res, 409, {
        error: 'This key is already active on another Mac. Run `eviltwin license deactivate` there first.',
      });
    }

    const rows = await sql`
      update licenses set
        device_id = COALESCE(NULLIF(${deviceId}, ''), device_id),
        device_name = COALESCE(NULLIF(${deviceName}, ''), device_name),
        activated_at = COALESCE(activated_at, now())
      where key = ${lic.key}
      returning key, plan, email, status, device_id, device_name, activated_at`;

    return send(res, 200, {
      ok: true,
      key: normalizeKey(lic.key),
      plan: lic.plan,
      email: lic.email,
      status: rows[0] ? rows[0].status : lic.status,
      device_id: rows[0] ? rows[0].device_id : lic.device_id,
      device_name: rows[0] ? rows[0].device_name : lic.device_name,
      activated_at: rows[0] ? rows[0].activated_at : lic.activated_at,
    });
  } catch (err) {
    console.error('activate error', err && err.stack || err);
    return send(res, 500, { error: 'license service error' });
  }
}
