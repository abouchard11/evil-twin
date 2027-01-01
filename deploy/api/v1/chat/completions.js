import { db, todayUTC } from '../../../lib/db.js';
import { bearer, cors, parseBody, send } from '../../../lib/http.js';
import { getLicense, isActive } from '../../../lib/keys.js';

export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (req.method !== 'POST') return send(res, 405, { error: { message: 'POST only', type: 'invalid_request_error' } });

  try {
    const sql = db();
    const lic = await getLicense(sql, bearer(req));
    if (!lic) {
      return send(res, 401, { error: { message: 'licence key not recognised', type: 'invalid_request_error', code: 'invalid_api_key' } });
    }
    if (!isActive(lic)) {
      return send(res, 402, { error: { message: `licence is ${lic.status}`, type: 'invalid_request_error', code: 'license_inactive' } });
    }

    const body = parseBody(req);
    const requested = String(body.model || '').trim();
    const defaultModel = process.env.EVIL_TWIN_VISION_MODEL || 'google/gemini-helium';
    const model = !requested || requested === 'evil-twin-vision' || requested === 'evil-twin' ? defaultModel : requested;

    const upstream = { ...body, model, max_tokens: body.max_tokens || 1200 };
    const base = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 54000);
    let r;
    try {
      r = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(upstream),
        signal: ctrl.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      const timedOut = err && err.name === 'AbortError';
      return send(res, timedOut ? 504 : 502, {
        error: { message: timedOut ? 'vision upstream timed out' : 'vision upstream unreachable', type: 'upstream_error' },
      });
    }
    clearTimeout(timer);
    const text = await r.text();

    if (r.ok) {
      try {
        await sql`
          insert into usage_daily (key, day, solves) values (${lic.key}, ${todayUTC()}::date, 1)
          on conflict (key, day) do update set solves = usage_daily.solves + 1`;
      } catch (err) {
        console.error('usage meter failed', err && err.message);
      }
    }

    res.statusCode = r.status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(text);
  } catch (err) {
    console.error('chat error', err && err.stack || err);
    return send(res, 500, { error: { message: 'vision service error', type: 'server_error' } });
  }
}
