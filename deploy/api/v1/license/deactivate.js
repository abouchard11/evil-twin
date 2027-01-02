import { db } from '../../../lib/db.js';
import { bearer, cors, parseBody, send } from '../../../lib/http.js';
import { getLicense } from '../../../lib/keys.js';

export default async function handler(req, res) {
  cors(req, res);
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' });

  try {
    const sql = db();
    const body = parseBody(req);
    const rawKey = body.key || bearer(req);
    const deviceId = String(body.device_id || '').trim();

    const lic = await getLicense(sql, rawKey);
    if (!lic) return send(res, 404, { error: 'licence key not recognised' });
    if (deviceId && lic.device_id && lic.device_id !== deviceId) {
      return send(res, 409, { error: 'this key is active on a different Mac' });
    }

    await sql`update licenses set device_id = null, device_name = null, activated_at = null where key = ${lic.key}`;
    return send(res, 200, { ok: true, key: lic.key, status: 'deactivated' });
  } catch (err) {
    console.error('deactivate error', err && err.stack || err);
    return send(res, 500, { error: 'license service error' });
  }
}
