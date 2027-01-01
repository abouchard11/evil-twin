import { cors, send } from '../../lib/http.js';

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return send(res, 204, {});
  return send(res, 200, {
    ok: true,
    service: 'evil-twin',
    version: '1.0.0',
    vision: !!process.env.OPENAI_API_KEY,
    db: !!process.env.DATABASE_URL,
    stripe: !!process.env.STRIPE_SECRET_KEY,
  });
}
