import test from 'node:test';
import assert from 'node:assert/strict';
import { issueCode, verifyCode, normalizeCode, randomCode, randomToken, sha256, sameHash, codeHash } from '../deploy/lib/codes.js';

test('sign-in codes normalize to six digits', () => {
  assert.equal(normalizeCode(' 12-34 56 '), '123456');
  assert.equal(normalizeCode('1234567'), '123456');
  assert.equal(normalizeCode('12'), '12');
  assert.equal(normalizeCode(null), '');
});

test('random codes and tokens have the right shape', () => {
  for (let i = 0; i < 50; i++) {
    const c = randomCode();
    assert.match(c, /^\d{6}$/);
    const t = randomToken();
    assert.ok(t.length >= 30);
    assert.notEqual(t, randomToken());
  }
});

test('hash comparison only matches identical values', () => {
  const h = sha256('token-value');
  assert.equal(sameHash(h, sha256('token-value')), true);
  assert.equal(sameHash(h, sha256('token-valuE')), false);
  assert.equal(sameHash(h, ''), false);
  assert.equal(sameHash('', ''), false);
  assert.equal(codeHash('license', 'A@B.com', '123456'), codeHash('license', 'a@b.com', '123456'));
  assert.notEqual(codeHash('license', 'a@b.com', '123456'), codeHash('partner', 'a@b.com', '123456'));
});

// A tiny in-memory model of the auth_codes SQL used by issueCode / verifyCode.
function fakeDb() {
  const rows = [];
  let id = 0;
  const sql = async (strings, ...values) => {
    const q = strings.join(' ').replace(/\s+/g, ' ').trim();
    if (/^select count/i.test(q)) {
      return [{ by_email: rows.filter((r) => r.email === values[0]).length, by_ip: rows.filter((r) => r.ip === values[1]).length }];
    }
    if (/^update auth_codes set used_at = now\(\) where purpose/i.test(q)) {
      for (const r of rows) if (r.purpose === values[0] && r.email === values[1] && !r.used) r.used = true;
      return [];
    }
    if (/^insert into auth_codes/i.test(q)) {
      rows.push({ id: ++id, purpose: values[0], email: values[1], ip: values[2], hash: values[3], attempts: 0, used: false });
      return [];
    }
    if (/^select id, code_hash, attempts/i.test(q)) {
      const hit = [...rows].reverse().find((r) => r.purpose === values[0] && r.email === values[1] && !r.used);
      return hit ? [{ id: hit.id, code_hash: hit.hash, attempts: hit.attempts }] : [];
    }
    if (/^update auth_codes set used_at = now\(\) where id/i.test(q)) {
      for (const r of rows) if (r.id === values[0]) r.used = true;
      return [];
    }
    if (/^update auth_codes set attempts/i.test(q)) {
      for (const r of rows) if (r.id === values[0]) r.attempts++;
      return [];
    }
    throw new Error('unexpected query: ' + q);
  };
  return { sql, rows };
}

test('a code is single use, purpose-bound and attempt-limited', async () => {
  const { sql } = fakeDb();
  const email = 'user@example.com';
  const code = await issueCode(sql, { purpose: 'license', email, ip: '1.1.1.1' });
  assert.match(code, /^\d{6}$/);
  assert.equal(await verifyCode(sql, { purpose: 'partner', email, code }), false);
  assert.equal(await verifyCode(sql, { purpose: 'license', email, code: '000000' === code ? '111111' : '000000' }), false);
  assert.equal(await verifyCode(sql, { purpose: 'license', email, code }), true);
  assert.equal(await verifyCode(sql, { purpose: 'license', email, code }), false);
});

test('issuing a new code retires the previous one and rate-limits after five', async () => {
  const { sql } = fakeDb();
  const email = 'user@example.com';
  const first = await issueCode(sql, { purpose: 'license', email, ip: '1.1.1.1' });
  const second = await issueCode(sql, { purpose: 'license', email, ip: '1.1.1.1' });
  assert.equal(await verifyCode(sql, { purpose: 'license', email, code: first }), false);
  assert.equal(await verifyCode(sql, { purpose: 'license', email, code: second }), true);
  const all = [];
  for (let i = 0; i < 5; i++) all.push(await issueCode(sql, { purpose: 'license', email, ip: '1.1.1.1' }));
  assert.ok(all.some((c) => c === null));
});

test('five wrong attempts retire the code even if the sixth guess is right', async () => {
  const { sql } = fakeDb();
  const email = 'user@example.com';
  const code = await issueCode(sql, { purpose: 'license', email, ip: '1.1.1.1' });
  const wrong = code === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) assert.equal(await verifyCode(sql, { purpose: 'license', email, code: wrong }), false);
  assert.equal(await verifyCode(sql, { purpose: 'license', email, code }), false);
});
