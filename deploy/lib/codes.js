import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

// Sign-in codes: 6 digits, emailed, single-use, 10-minute life, 5 tries.
// Tokens (partner dashboard sessions): 192-bit random, stored as a SHA-256 hash.
export const CODE_MINUTES = 10;
export const MAX_ATTEMPTS = 5;
export const RATE_WINDOW_MINUTES = 15;
export const RATE_PER_EMAIL = 5;
export const RATE_PER_IP = 30;

export function sha256(value) {
  return createHash('sha256').update(String(value)).digest('hex');
}

export function normalizeCode(raw) {
  return String(raw == null ? '' : raw).replace(/\D/g, '').slice(0, 6);
}

export function randomCode() {
  return String(randomInt(0, 1000000)).padStart(6, '0');
}

export function randomToken() {
  return randomBytes(24).toString('base64url');
}

export function sameHash(a, b) {
  const x = Buffer.from(String(a || ''), 'utf8');
  const y = Buffer.from(String(b || ''), 'utf8');
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

export function codeHash(purpose, email, code) {
  return sha256(`${purpose}:${String(email).toLowerCase()}:${normalizeCode(code)}`);
}

export function requestIp(req) {
  const h = (req && req.headers && (req.headers['x-forwarded-for'] || req.headers['x-real-ip'])) || '';
  return String(h).split(',')[0].trim().slice(0, 64);
}

// Returns a fresh 6-digit code, or null when this email or IP asked too often.
export async function issueCode(sql, { purpose, email, ip }) {
  const mail = String(email).toLowerCase();
  const recent = await sql`
    select
      count(*) filter (where lower(email) = ${mail})::int as by_email,
      count(*) filter (where ip = ${ip || ''})::int as by_ip
    from auth_codes
    where created_at > now() - ${`${RATE_WINDOW_MINUTES} minutes`}::interval`;
  const row = (recent && recent[0]) || { by_email: 0, by_ip: 0 };
  if (Number(row.by_email) >= RATE_PER_EMAIL || Number(row.by_ip) >= RATE_PER_IP) return null;

  const code = randomCode();
  try { await sql`delete from auth_codes where created_at < now() - interval '30 days'`; }
  catch (err) { console.error('auth_codes prune failed', err && err.message); }
  // Only the newest code for an email is valid.
  await sql`update auth_codes set used_at = now()
            where purpose = ${purpose} and lower(email) = ${mail} and used_at is null`;
  await sql`
    insert into auth_codes (purpose, email, ip, code_hash, expires_at)
    values (${purpose}, ${mail}, ${ip || null}, ${codeHash(purpose, mail, code)},
            now() + ${`${CODE_MINUTES} minutes`}::interval)`;
  return code;
}

export async function verifyCode(sql, { purpose, email, code }) {
  const mail = String(email).toLowerCase();
  const digits = normalizeCode(code);
  if (digits.length !== 6) return false;
  const rows = await sql`
    select id, code_hash, attempts from auth_codes
    where purpose = ${purpose} and lower(email) = ${mail}
      and used_at is null and expires_at > now()
    order by created_at desc limit 1`;
  const row = rows && rows[0];
  if (!row) return false;
  if (Number(row.attempts) >= MAX_ATTEMPTS) {
    await sql`update auth_codes set used_at = now() where id = ${row.id}`;
    return false;
  }
  if (!sameHash(row.code_hash, codeHash(purpose, mail, digits))) {
    await sql`update auth_codes set attempts = attempts + 1 where id = ${row.id}`;
    return false;
  }
  await sql`update auth_codes set used_at = now() where id = ${row.id}`;
  return true;
}
