import { db, monthStartUTC, todayUTC } from '../../../lib/db.js';
import { bearer, cors, parseBody, send } from '../../../lib/http.js';
import { getLicense, isActive } from '../../../lib/keys.js';

export const config = { maxDuration: 60 };

// Above the monthly allowance, solves are allowed and tracked in overage_daily (billed at
// $10 per 1,000 = 1 cent per solve by scripts/bill-overage.mjs). Hard safety cap: +20,000 over.
const HARD_CAP = 20000;
const MAX_TOKENS = 1500;

export default async function handler(req, res) {
  cors(req, res);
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
    const allowed = ['', 'evil-twin-vision', 'evil-twin', defaultModel];
    if (!allowed.includes(requested)) {
      return send(res, 400, { error: { message: 'model must be evil-twin-vision', type: 'invalid_request_error', code: 'model_not_allowed' } });
    }
    const model = defaultModel;
    const asked = Number(body.max_tokens);
    const maxTokens = Number.isFinite(asked) && asked >= 1 ? Math.min(Math.floor(asked), MAX_TOKENS) : 1200;

    // Reserve the solve atomically BEFORE the upstream call (a concurrent pair cannot both read 499/500),
    // and release it if the call fails. The subquery in RETURNING sees the total before this increment.
    const today = todayUTC();
    const allowance = Number(lic.allowance) || 500;
    const reserved = await sql`
      insert into usage_daily (key, day, solves) values (${lic.key}, ${today}::date, 1)
      on conflict (key, day) do update set solves = usage_daily.solves + 1
      returning (select coalesce(sum(u.solves), 0)::int from usage_daily u
                 where u.key = ${lic.key} and u.day >= ${monthStartUTC()}::date) as used_before`;
    const used = ((reserved[0] && reserved[0].used_before) || 0) + 1;
    const overage = used > allowance;
    const release = async () => {
      try {
        await sql`update usage_daily set solves = greatest(solves - 1, 0) where key = ${lic.key} and day = ${today}::date`;
      } catch (err) {
        console.error('usage release failed', err && err.message);
      }
    };
    if (used > allowance + HARD_CAP) {
      await release();
      return send(res, 402, { error: { message: 'monthly allowance reached — email alex@midnightdev.dev', type: 'invalid_request_error', code: 'quota_exhausted' } });
    }

    const upstream = { ...body, model, max_tokens: maxTokens };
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
      await release();
      const timedOut = err && err.name === 'AbortError';
      return send(res, timedOut ? 504 : 502, {
        error: { message: timedOut ? 'vision upstream timed out' : 'vision upstream unreachable', type: 'upstream_error' },
      });
    }
    clearTimeout(timer);
    const text = await r.text();

    if (r.ok) {
      if (overage) {
        try {
          await sql`
            insert into overage_daily (key, day, solves) values (${lic.key}, ${today}::date, 1)
            on conflict (key, day) do update set solves = overage_daily.solves + 1`;
        } catch (err) {
          console.error('overage meter failed', err && err.message);
        }
      }
    } else {
      await release();
    }

    res.statusCode = r.status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-EvilTwin-Allowance', String(allowance));
    res.setHeader('X-EvilTwin-Overage', overage ? '1' : '0');
    res.end(text);
  } catch (err) {
    console.error('chat error', err && err.stack || err);
    return send(res, 500, { error: { message: 'vision service error', type: 'server_error' } });
  }
}
