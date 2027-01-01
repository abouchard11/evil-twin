import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import '../site/closeout/check.js';

const { reconcile, repair } = globalThis.EvilCloseout;
const period = '2026-12',
  currency = 'USD';
const due = 'period,currency,payout_id,gross,fee\n';
const deposits = 'period,currency,payout_id,deposit_id,amount\n';
const input = {
  currency,
  period,
  expected: due + '2026-12,USD,0001,19.05,1.05\n2026-12,USD,2,18,0',
  bank: deposits + '2026-12,USD,0001,D1,18\n2026-12,USD,2,D2,18.00',
  claim: 'id,status\n0001,matched\n2,matched',
};
const run = (over) => reconcile({ ...input, ...over });
test('matches one to one, keeps leading zeros and exact cents, deterministic receipt', async () => {
  const r = await run();
  assert.equal(r.decision, 'matched');
  assert.equal(r.entries[0].id, '0001');
  assert.deepEqual(r.totals, { expected: 3600, deposited: 3600, held: 0, references: 2 });
  assert.deepEqual(await run(), r);
  assert.equal((await run({ claim: null })).sources.length, 2);
});
test('equal totals conceal two wrong references and two wrong agent decisions', async () => {
  const r = await run({ bank: input.bank.replace(',2,D2', ',0001,D2') });
  assert.equal(r.totals.expected, r.totals.deposited);
  assert.equal(r.decision, 'hold');
  assert.deepEqual(
    r.entries.map((x) => x.issues),
    [
      ['duplicate_deposit', 'claim_conflict'],
      ['missing', 'claim_conflict'],
    ],
  );
  assert.match(repair(r), /0001/);
  assert.doesNotMatch(repair(r), /D1|D2|18\.00/);
});
test('reused bank receipt holds every affected ID', async () => {
  const r = await run({ bank: input.bank.replace('D2', 'D1') });
  assert.ok(r.entries.every((e) => e.issues.includes('reused_receipt')));
});
test('one cent off, missing and extra claims, unexpected bank rows and repeated payouts', async () => {
  for (const [change, flag] of [
    [{ bank: input.bank.replace('18.00', '17.99') }, 'mismatch'],
    [{ bank: input.bank + '\n2026-12,USD,3,D3,18' }, 'unexpected'],
    [{ expected: input.expected + '\n2026-12,USD,2,18,0' }, 'duplicate_payout'],
    [{ claim: input.claim.split('\n').slice(0, 2).join('\n') }, 'no_claim'],
    [{ claim: input.claim + '\n2,matched' }, 'duplicate_claim'],
    [{ claim: input.claim + '\n77,matched' }, 'claim_conflict'],
    [{ claim: input.claim.replace('2,matched', '2,fee_verified') }, 'claim_conflict'],
    [{ claim: 'id,status,paid_cents\n0001,matched,1799\n2,matched,1800' }, 'claim_conflict'],
  ])
    assert.ok(
      (await run(change)).entries.some((r) => r.issues.includes(flag)),
      flag,
    );
});
test('quoted fields, newlines, BOM, CRLF and cents retain source line numbers', async () => {
  const x = await run({
    expected:
      '\uFEFFperiod,currency,id,gross_cents,fee_cents,note\r\n2026-12,USD,0001,1905,105,"a, ""b""\r\nc"\r\n2026-12,USD,2,1800,0,ok\r\n',
  });
  assert.equal(x.decision, 'matched');
  assert.equal(x.entries[1].due[0].line, 4);
  assert.notEqual(x.sources[0], (await run()).sources[0]);
});
test('a corrective export cannot drop an obligation, omit the review or hide a new mistake', async () => {
  const baseline = { example: false, report: await run({ bank: input.bank.split('\n').slice(0, 2).join('\n') }) };
  assert.equal((await run({ baseline })).decision, 'matched');
  await assert.rejects(run({ baseline, expected: input.expected.replace('0001', '1') }), /original/);
  await assert.rejects(run({ baseline, claim: null }), /assistant/);
  await assert.rejects(run({ baseline: { ...baseline, example: true } }), /non-example/);
  assert.equal((await run({ baseline, bank: input.bank.replace('D1,18', 'D1,19') })).decision, 'hold');
});
test('malformed input never produces a clean report', async () => {
  for (const over of [
    { period: '2026-13' },
    { currency: 'JPY' },
    { bank: '' },
    { claim: '' },
    { expected: due },
    { bank: input.bank.replace('USD', 'GBP') },
    { bank: input.bank.replace('12', '11') },
    { bank: input.bank.replace('D1', '') },
    { expected: input.expected.replace('19.05', '1.05') },
    { bank: input.bank.replace('18.00', '18.001') },
    { bank: input.bank.replace('18.00', '1.8e1') },
    { bank: input.bank.replace('18.00', '-18.00') },
    { expected: input.expected.replace('fee', 'gross') },
    { bank: input.bank + '\n"no closing quote' },
    { bank: input.bank + '\n"bad"suffix' },
    { bank: input.bank + '\nbad,width' },
    { bank: input.bank.replace('0001', '=SUM(B:B)') },
    { bank: 'x'.repeat(2 ** 21 + 1) },
    { bank: deposits + '2026-12,USD,1,D,1\n'.repeat(10001) },
    { claim: input.claim.replace('matched', 'ok') },
    { claim: 'id,status,paid_cents\n2,matched,' },
  ])
    await assert.rejects(run(over));
});
test('Jev trial schema, honest missing decision still holds', async () => {
  const r = await run({
    claim:
      'id,gross_cents,paid_cents,fee_cents,source,status,code\n0001,1905,1800,105,F,fee_verified,1\n2,1800,,0,,missing,1',
    bank: input.bank.split('\n').slice(0, 2).join('\n'),
  });
  assert.deepEqual(
    r.entries.map((x) => x.issues),
    [[], ['missing']],
  );
  assert.equal(r.decision, 'hold');
});
test('agent process exits 0 for a match, 2 on hold, 1 on error and supports locked rerun', () => {
  const dir = mkdtempSync(join(tmpdir(), 'closeout-'));
  const cmd = fileURLToPath(new URL('../scripts/closeout.mjs', import.meta.url));
  const go = (extra = []) =>
    spawnSync(process.execPath, [cmd, ...extra, period, currency, 'a', 'b', 'c'], { cwd: dir, encoding: 'utf8' });
  try {
    const write = (f, x) => writeFileSync(join(dir, f), x);
    write('a', input.expected);
    write('b', input.bank);
    write('c', input.claim);
    const r = go();
    assert.equal(r.status, 0, r.stderr);
    write('prior', r.stdout);
    write('b', input.bank.replace('18.00', '17.99'));
    assert.equal(go(['--against', 'prior']).status, 2);
    write('a', input.expected + '\n');
    assert.equal(go(['--against', 'prior']).status, 1);
    write('a', 'error');
    assert.equal(go().status, 1);
    assert.equal(go().stdout, '');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('concurrent retries publish one complete phone packet, preserve holds and detect changed output', async () => {
  const { publish } = await import('../scripts/closeout-packet.mjs');
  const { readdirSync, readFileSync } = await import('node:fs');
  const dir = mkdtempSync(join(tmpdir(), 'closeout-packet-'));
  try {
    const held = await run({ bank: input.bank.replace('D2,18', 'D2,17') });
    const keys = await Promise.all(Array.from({ length: 8 }, () => publish(dir, held)));
    assert.deepEqual(readdirSync(dir), [keys[0]]);
    const read = (name) => readFileSync(join(dir, keys[0], name), 'utf8');
    assert.equal(read('receipt.json'), JSON.stringify({ example: false, report: held }));
    assert.match(read('review.html'), /Hold for review/);
    assert.match(read('recheck.txt'), /Amount|fee/);
    const done = await publish(dir, await run());
    assert.notEqual(done, keys[0]);
    assert.deepEqual(readdirSync(join(dir, done)).sort(), ['receipt.json', 'review.html']);
    writeFileSync(join(dir, keys[0], 'receipt.json'), 'changed');
    await assert.rejects(publish(dir, held), /differs/);
    assert.equal(read('receipt.json'), 'changed');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
