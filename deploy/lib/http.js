export function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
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
