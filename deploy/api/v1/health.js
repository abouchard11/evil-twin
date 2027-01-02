import { db } from '../../lib/db.js';
import { stripe } from '../../lib/stripe.js';
import { cors, send } from '../../lib/http.js';

const VERSION = '1.3.0';

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Real probes, not env-presence: DB runs `select 1`, Stripe calls /balance. 503 when either fails.
export default async function handler(req, res) {
  cors(req, res);
  if (req.method === 'OPTIONS') return send(res, 204, {});

  const probeDb = async () => {
    if (!process.env.DATABASE_URL) return false;
    try {
      const sql = db();
      await withTimeout(sql`select 1 as ok`, 2500);
      return true;
    } catch (err) {
      console.error('health db failed', err && err.message);
      return false;
    }
  };
  const probeStripe = async () => {
    if (!process.env.STRIPE_SECRET_KEY) return false;
    try {
      await withTimeout(stripe('/balance'), 2500);
      return true;
    } catch (err) {
      console.error('health stripe failed', err && err.message);
      return false;
    }
  };
  const probeVision = async () => {
    if (!process.env.OPENAI_API_KEY) return false;
    try {
      const base = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
      const r = await withTimeout(
        fetch(`${base}/models`, { headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` } }),
        2500,
      );
      if (!r.ok) { console.error('health vision failed', r.status); return false; }
      await r.arrayBuffer().catch(() => {});
      return true;
    } catch (err) {
      console.error('health vision failed', err && err.message);
      return false;
    }
  };
  const [vision, dbOk, stripeOk] = await Promise.all([probeVision(), probeDb(), probeStripe()]);
  const ok = vision && dbOk && stripeOk;
  return send(res, ok ? 200 : 503, {
    ok,
    service: 'evil-twin',
    version: VERSION,
    vision,
    db: dbOk,
    stripe: stripeOk,
  });
}
