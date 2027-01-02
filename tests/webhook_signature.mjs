import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';

process.env.STRIPE_WEBHOOK_SECRET = 'whsec_fixture';
const { verifySignature } = await import('../deploy/api/v1/stripe/webhook.js');

function sign(secret, raw, ts = Math.floor(Date.now() / 1000)) {
  const v1 = createHmac('sha256', secret).update(`${ts}.${raw}`).digest('hex');
  return { header: `t=${ts},v1=${v1}`, ts };
}

test('valid compact and formatted payloads pass; wrong secret or stale timestamp fail', () => {
  const compact = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed' });
  const formatted = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed' }, null, 2);
  for (const raw of [compact, formatted]) {
    const { header } = sign('whsec_fixture', raw);
    assert.deepEqual(verifySignature(raw, header), { ok: true });
  }
  const wrong = sign('whsec_other', compact);
  assert.equal(verifySignature(compact, wrong.header).ok, false);

  const stale = sign('whsec_fixture', compact, Math.floor(Date.now() / 1000) - 600);
  assert.equal(verifySignature(compact, stale.header).ok, false);

  assert.equal(verifySignature(compact, '').ok, false);
  assert.equal(verifySignature(compact, 't=abc,v1=zz').ok, false);
});

test('a missing signing secret fails closed', () => {
  const raw = JSON.stringify({ id: 'evt_1' });
  const { header } = sign('whsec_fixture', raw);
  const saved = process.env.STRIPE_WEBHOOK_SECRET;
  delete process.env.STRIPE_WEBHOOK_SECRET;
  try {
    const res = verifySignature(raw, header);
    assert.equal(res.ok, false);
    assert.match(res.reason, /STRIPE_WEBHOOK_SECRET/);
  } finally {
    process.env.STRIPE_WEBHOOK_SECRET = saved;
  }
});
