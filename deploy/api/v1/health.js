import { db } from '../../lib/db.js';
import { stripe } from '../../lib/stripe.js';
import { cors, send } from '../../lib/http.js';

const VERSION = '1.0.0';

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Real probes, not env-presence: DB runs `select 1`, Stripe calls /balance. 503 when either fails.
export default async function handler(req, res) {
  cors(req, res);
  if (req.method === 'OPTIONS') return send(res, 204, {});

  const vision = !!process.env.OPENAI_API_KEY;
  let dbOk = !!process.env.DATABASE_URL;
  let stripeOk = !!process.env.STRIPE_SECRET_KEY;
  if (dbOk) {
    try {
      const sql = db();
      await withTimeout(sql`select 1 as ok`, 2500);
    } catch (err) {
      console.error('health db failed', err && err.message);
      dbOk = false;
    }
  }
  if (stripeOk) {
    try {
      await withTimeout(stripe('/balance'), 2500);
    } catch (err) {
      console.error('health stripe failed', err && err.message);
      stripeOk = false;
    }
  }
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
