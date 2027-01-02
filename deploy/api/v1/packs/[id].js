import { db } from '../../../lib/db.js';
import { bearer, cors, send } from '../../../lib/http.js';
import { getLicense, isActive } from '../../../lib/keys.js';
import { PACKS } from '../../../lib/packs.js';

export default async function handler(req, res) {
  cors(req, res);
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (req.method !== 'GET') return send(res, 405, { error: 'method not allowed' });

  try {
    const id = String((req.query && req.query.id) || '').trim();
    const pack = PACKS.find((p) => p.id === id);
    if (!pack) return send(res, 404, { error: 'pack not found' });

    const key = (req.query && req.query.key) || bearer(req);
    const sql = db();
    const lic = await getLicense(sql, key);
    if (!isActive(lic)) return send(res, 401, { error: 'an active Pro licence key is required for packs' });

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(pack.recipe, null, 2));
  } catch (err) {
    console.error('packs error', err && err.stack || err);
    return send(res, 500, { error: 'pack service error' });
  }
}
