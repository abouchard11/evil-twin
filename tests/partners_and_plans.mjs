import test from 'node:test';
import assert from 'node:assert/strict';
import { PRO_PRICES } from '../deploy/lib/stripe.js';
import { STUDIO_AMOUNTS, STUDIO_PILOT_AMOUNTS, withinProWindow, addMonths, cleanCode } from '../deploy/lib/partners.js';
import { cors } from '../deploy/lib/http.js';

test('Pro licences are recognised by Stripe price id (not by amount on the shared account)', () => {
  assert.deepEqual(Object.keys(PRO_PRICES).sort(), [
    'price_1UsnyfF4AnhghO8Odi9lp7jZ',
    'price_1UsnyhF4AnhghO8OCMYSeskk',
    'price_1UsnyjF4AnhghO8OOfiOm0Zz',
    'price_1UsnylF4AnhghO8OHwdfsoqq',
  ].sort());
  assert.equal(PRO_PRICES.price_1UsnyjF4AnhghO8OOfiOm0Zz.allowance, 250);
  assert.equal(PRO_PRICES.price_1UsnyfF4AnhghO8Odi9lp7jZ.allowance, 500);
  for (const v of Object.values(PRO_PRICES)) assert.equal(typeof v.plan, 'string');
});

test('Studio amounts include the founding rates, and pilots are only $1,500', () => {
  for (const amount of [150000, 90000, 79500, 70000, 60000]) {
    assert.ok(STUDIO_AMOUNTS.includes(amount), `missing ${amount}`);
  }
  assert.deepEqual(STUDIO_PILOT_AMOUNTS, [150000]);
});

test('CORS reflects only the Evil Twin site, localhost, or an allowlisted origin', () => {
  const mk = () => {
    const headers = {};
    return { headers, res: { setHeader: (k, v) => { headers[k] = v; } } };
  };
  let a = mk();
  cors({ headers: { origin: 'https://evil.example' } }, a.res);
  assert.equal(a.headers['Access-Control-Allow-Origin'], 'https://eviltwin.midnightdev.dev');
  let b = mk();
  cors({ headers: { origin: 'https://eviltwin.midnightdev.dev' } }, b.res);
  assert.equal(b.headers['Access-Control-Allow-Origin'], 'https://eviltwin.midnightdev.dev');
  assert.equal(b.headers.Vary, 'Origin');
  let c = mk();
  cors({ headers: { origin: 'http://localhost:5173' } }, c.res);
  assert.equal(c.headers['Access-Control-Allow-Origin'], 'http://localhost:5173');
  let d = mk();
  cors({}, d.res);
  assert.equal(d.headers['Access-Control-Allow-Origin'], 'https://eviltwin.midnightdev.dev');
});

test('partner helpers', () => {
  assert.equal(cleanCode(' Maria-K7 '), 'maria-k7');
  assert.equal(withinProWindow(new Date()), true);
  assert.equal(withinProWindow(addMonths(new Date(), -13)), false);
});
