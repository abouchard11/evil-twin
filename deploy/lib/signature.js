import { createHmac, timingSafeEqual } from 'node:crypto';

// Stripe-Signature: t=<unix>,v1=<hex hmac-sha256(secret, "t.payload")>. Reject anything older than 5 min.
export function verifySignature(rawBody, header) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return { ok: false, reason: 'STRIPE_WEBHOOK_SECRET is not set' };
  const parts = { t: [], v1: [] };
  for (const piece of String(header || '').split(',')) {
    const [k, v] = piece.split('=');
    if (k && v) (parts[k.trim()] = parts[k.trim()] || []).push(v.trim());
  }
  const ts = Number(parts.t[0] || 0);
  if (!ts || Math.abs(Date.now() / 1000 - ts) > 300) return { ok: false, reason: 'timestamp outside tolerance' };
  const expected = createHmac('sha256', secret).update(`${ts}.${rawBody}`).digest('hex');
  const match = parts.v1.some((sig) => sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected)));
  return match ? { ok: true } : { ok: false, reason: 'signature mismatch' };
}
