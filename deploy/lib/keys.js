const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export function normalizeKey(k) {
  return String(k || '').trim().toUpperCase();
}

export function generateKey() {
  const bytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(bytes);
  let s = '';
  for (let i = 0; i < 12; i++) s += ALPHABET[bytes[i] % ALPHABET.length];
  return `ET-PRO-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
}

export function looksLikeKey(k) {
  return /^ET-PRO-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(k);
}

export async function getLicense(sql, rawKey) {
  const key = normalizeKey(rawKey);
  if (!looksLikeKey(key)) return null;
  const rows = await sql`select * from licenses where key = ${key} limit 1`;
  return rows[0] || null;
}

export function isActive(l) {
  return !!l && (l.status === 'active' || l.status === 'trialing');
}
