/** Private, read-only, content-addressed packets. A cron job may repeat the same comparison safely. */
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import '../site/closeout/check.js';

const { advice, repair } = globalThis.EvilCloseout;
const escape = (text) => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const digest = (data) => createHash('sha256').update(data).digest('hex');

function render(report, key, example) {
  const { period, currency, totals: t, entries } = report;
  const format = new Intl.NumberFormat('en-US', { style: 'currency', currency });
  const cash = (n) => format.format(n / 100);
  const held = entries.filter((e) => e.issues.length);
  const item = (
    e,
  ) => `<section><h3>${escape(e.id)}</h3>${e.issues.map((k) => `<p><b>${advice[k][0]}</b> · ${advice[k][1]}</p>`).join('')}
  ${e.due.map((r) => `<p>Payouts · line ${r.line} · ${cash(r.gross)} less ${cash(r.fee)} = ${cash(r.amount)}</p>`).join('')}
  ${e.paid.map((r) => `<p>Deposits · line ${r.line} · ${escape(r.deposit)} · ${cash(r.amount)}</p>`).join('')}
  ${e.stated.map((r) => `<p>Assistant · line ${r.line} · ${escape(r.status)}</p>`).join('')}</section>`;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
  <title>${example ? 'Example · ' : ''}Closeout · ${period} · ${currency}</title>
  <style>*{box-sizing:border-box}body{margin:3rem auto;padding:0 5%;max-width:820px;font:16px/1.5 system-ui;color:#ecf4ff;background:#0a101b;overflow-wrap:anywhere}
  h1{font-size:clamp(29px,6vw,48px);letter-spacing:-.045em;line-height:1.1;margin:15px 0}h2,h3{margin:8px 0}p{margin:7px 0;color:#b9cbe4}
  header,code{color:#92bcff;font:bold .85rem/1.6 monospace}section{background:#141f32;border:1px solid #294264;padding:16px 20px;margin:14px 0;border-radius:16px;break-inside:avoid}
  b{color:#ffd592}summary{cursor:pointer;padding:14px 0;font-weight:650}footer{margin-top:28px;font-size:14px}
  @media print{body,p,b,header,code,section{color:black;background:white}body{margin:0}}</style>
  <header>EVIL TWIN &nbsp;/&nbsp; CLOSEOUT &nbsp; · &nbsp; ${period} ${currency}</header>
  ${example ? '<p><b>Fictional example · no customer funds</b></p>' : ''}
  <h1>${held.length ? 'Hold for review' : 'Every reference matched'}</h1>
  <p>${t.references - t.held} of ${t.references} matched · ${t.held} to review</p>
  <section>Expected net &nbsp; ${cash(t.expected)}<br>Bank entries &nbsp; ${cash(t.deposited)}<br>Difference &nbsp; ${cash(t.deposited - t.expected)}</section>
  ${held.map(item).join('')}
  <details><summary>Matched references (${t.references - t.held})</summary>${entries
    .filter((e) => !e.issues.length)
    .map(item)
    .join('')}</details>
  <details><summary>Source fingerprints</summary>${report.sources.map((s, i) => `<p>${['Payouts', 'Deposits', 'Assistant'][i]}</p><code>${s}</code>`).join('')}</details>
  <footer>Receipt SHA-256<br><code>${key}</code><p>Checks supplied records only. No payment was initiated. This does not establish settlement or completeness.</p></footer></html>`;
}

// Readers see the complete directory or no packet. Never replace an earlier receipt on retry.
export async function publish(root, report, example = false) {
  const json = JSON.stringify({ example, report });
  const key = digest(json);
  const out = join(root, key);
  const contents = { 'receipt.json': json, 'review.html': render(report, key, example) };
  if (report.totals.held) contents['recheck.txt'] = (example ? 'FICTIONAL EXAMPLE\n' : '') + repair(report) + '\n';
  await mkdir(root, { recursive: true, mode: 0o700 });
  const temp = await mkdtemp(join(root, '.pending-'));
  try {
    for (const [name, data] of Object.entries(contents)) {
      const file = join(temp, name);
      await writeFile(file, data, { flag: 'wx', mode: 0o600, flush: true });
      if ((await readFile(file, 'utf8')) !== data) throw Error('Packet verification failed.');
    }
    try {
      await rename(temp, out);
    } catch (error) {
      if (!['ENOTEMPTY', 'EEXIST'].includes(error.code)) throw error;
      for (const [name, data] of Object.entries(contents)) {
        if ((await readFile(join(out, name), 'utf8')) !== data)
          throw Error('Existing packet differs. Inspect the original before continuing.');
      }
    }
  } finally {
    await rm(temp, { force: true, recursive: true });
  }
  return key;
}
