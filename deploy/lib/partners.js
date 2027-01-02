import { randomToken, sameHash, sha256 } from './codes.js';

// Partner programme constants + helpers.
// Pro: 50% of every payment for the first 12 months of the licence.
// Studio: 20% of every payment for as long as the client stays (minimum 12 months of payments).
export const PRO_RATE = 0.5;
export const PRO_MONTHS = 12;
export const STUDIO_RATE = 0.2;
export const REF_COOKIE = 'et_ref';
export const REF_COOKIE_MAX_AGE = 90 * 24 * 60 * 60;
export const STUDIO_AMOUNTS = [150000, 90000, 79500, 70000, 60000];
export const STUDIO_PILOT_AMOUNTS = [150000];

const CODE_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';

export function cleanCode(c) {
  return String(c || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40);
}

export function slugifyName(name) {
  const base = String(name || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .split('-')[0]
    .slice(0, 16);
  return base || 'partner';
}

export function randomCodeSuffix(len = 3) {
  const bytes = new Uint8Array(len);
  globalThis.crypto.getRandomValues(bytes);
  let s = '';
  for (let i = 0; i < len; i++) s += CODE_CHARS[bytes[i] % CODE_CHARS.length];
  return s;
}

export async function getPartner(sql, rawCode) {
  const code = cleanCode(rawCode);
  if (!code) return null;
  const rows = await sql`select * from partners where code = ${code} limit 1`;
  return rows[0] || null;
}

// A partner dashboard session: 192-bit token, stored as a SHA-256 hash on the partner row.
export function newPartnerToken() {
  const token = randomToken();
  return { token, hash: sha256(token) };
}

export function partnerTokenOk(partner, token) {
  if (!partner || !partner.session_hash || !token) return false;
  return sameHash(partner.session_hash, sha256(String(token).trim()));
}

export function addMonths(dateLike, months) {
  const d = new Date(dateLike);
  if (Number.isNaN(d.getTime())) return new Date();
  d.setUTCMonth(d.getUTCMonth() + months);
  return d;
}

export function withinProWindow(createdAt) {
  return Date.now() <= addMonths(createdAt, PRO_MONTHS).getTime();
}

export function emailOk(e) {
  return typeof e === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 200;
}
