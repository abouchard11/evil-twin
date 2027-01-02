#!/usr/bin/env node
// Exit 0 only if every reference checks out. A receipt is a reproducible comparison, not an authorization.
import { publish } from './closeout-packet.mjs';
import { open } from 'node:fs/promises';
import '../site/closeout/check.js';
const { reconcile, MAX_BYTES } = globalThis.EvilCloseout;
async function read(path, limit = MAX_BYTES) {
  const f = await open(path, 'r');
  try {
    const stat = await f.stat();
    if (!stat.isFile() || stat.size > limit) throw Error('Expected a regular file within the size limit.');
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await f.readFile());
  } finally {
    await f.close();
  }
}
try {
  const args = process.argv.slice(2);
  const example = args[0] === '--example';
  if (example) args.shift();
  const target = args[0] === '--deliver' ? args.splice(0, 2)[1] : undefined;
  let baseline;
  if (args[0] === '--against') {
    args.shift();
    const prior = JSON.parse(await read(args.shift(), 20 * 1024 * 1024));
    if (!prior || example) throw Error('Use an original receipt for non-example work.');
    baseline = prior;
  }
  if (args.length < 4 || args.length > 5)
    throw Error(
      'Use node scripts/closeout.mjs [--example] [--deliver private-folder] [--against prior.json] YYYY-MM USD payouts.csv bank.csv [agent.csv]',
    );
  const [period, currency, ...paths] = args;
  const [expected, bank, claim] = await Promise.all(paths.map((path) => read(path)));
  const result = await reconcile({ period, currency, expected, bank, claim, baseline });
  if (target !== undefined) {
    if (!target.trim()) throw Error('Choose a private output folder.');
    const packet = await publish(target, result, example);
    console.log(JSON.stringify({ packet, example, decision: result.decision, held: result.totals.held }));
  } else console.log(JSON.stringify({ example, report: result }));
  if (result.decision === 'hold') {
    console.error('Hold: ' + result.totals.held + ' reference(s) need review.');
    process.exitCode = 2;
  }
} catch (e) {
  console.error(
    e.code ? 'Cannot load input: ' + e.code : e instanceof SyntaxError ? 'Invalid receipt JSON.' : e.message,
  );
  process.exitCode = 1;
}
