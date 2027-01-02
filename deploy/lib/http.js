const DEFAULT_ORIGINS = ['https://eviltwin.midnightdev.dev', 'https://evil-twin-lilac.vercel.app'];

// Only browser origins on the Evil Twin site (plus local dev and EVIL_TWIN_ALLOWED_ORIGINS) get CORS.
export function cors(req, res) {
  const origin = String((req && req.headers && (req.headers.origin || req.headers.Origin)) || '');
  const extra = String(process.env.EVIL_TWIN_ALLOWED_ORIGINS || '')
    .split(',').map((s) => s.trim()).filter(Boolean);
  const allowed = new Set([...DEFAULT_ORIGINS, ...extra]);
  const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  if (origin && (allowed.has(origin) || local)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  } else {
    res.setHeader('Access-Control-Allow-Origin', DEFAULT_ORIGINS[0]);
  }
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Expose-Headers', 'X-EvilTwin-Allowance, X-EvilTwin-Overage');
}

export function send(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

export function bearer(req) {
  const h = req.headers && (req.headers['authorization'] || req.headers['Authorization']);
  const m = /^Bearer\s+(.+)$/i.exec(String(h || ''));
  return m ? m[1].trim() : '';
}

export function parseBody(req) {
  if (req.body == null) return {};
  if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  try {
    return JSON.parse(String(req.body));
  } catch {
    return {};
  }
}

export function siteUrl(req) {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/+$/, '');
  const host = (req.headers && (req.headers['x-forwarded-host'] || req.headers.host)) || 'eviltwin.midnightdev.dev';
  const proto = (req.headers && req.headers['x-forwarded-proto']) || 'https';
  return `${proto}://${host}`;
}
