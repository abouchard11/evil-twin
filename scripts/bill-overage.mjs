#!/usr/bin/env node
// Bills last month's Vision overage as Stripe invoice items: $10 per 1,000 solves = 1 cent per solve.
//   node scripts/bill-overage.mjs [YYYY-MM] [--dry-run]
// Idempotent: an overage_bills row (key, month) is written before the Stripe call, the invoice item is
// created with a deterministic Idempotency-Key, and overage_daily rows are stamped billed_in = month.
import { neon } from '@neondatabase/serverless';
import { stripe } from '../deploy/lib/stripe.js';
import fs from 'node:fs';

const cfg = `${process.env.HOME}/.config/evil-twin/db-url`;
const url = process.env.DATABASE_URL || (fs.existsSync(cfg) ? fs.readFileSync(cfg, 'utf8').trim() : '') || (fs.existsSync('/tmp/et-db-url') ? fs.readFileSync('/tmp/et-db-url', 'utf8').trim() : '');
if (!url) { console.error('DATABASE_URL is not set'); process.exit(2); }
const sql = neon(url);

function ym(d) {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
function previousMonth() {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return ym(d);
}
function mask(v) {
  const s = String(v || '');
  return s.length <= 6 ? s : `${s.slice(0, 4)}…${s.slice(-2)}`;
}

const args = process.argv.slice(2);
const dry = args.includes('--dry-run');
const monthArgs = args.filter((a) => a !== '--dry-run');
if (monthArgs.length > 1 || (monthArgs[0] && !/^\d{4}-(0[1-9]|1[0-2])$/.test(monthArgs[0]))) {
  console.error('usage: node scripts/bill-overage.mjs [YYYY-MM] [--dry-run]');
  process.exit(2);
}
const month = monthArgs[0] || previousMonth();
if (month >= ym(new Date())) {
  console.error(`${month} is the current or a future month — bill a closed month only (the latest is ${previousMonth()}).`);
  process.exit(2);
}
const [y, m] = month.split('-').map(Number);
const start = `${month}-01`;
const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);

const rows = await sql`
  select o.key, sum(o.solves)::int as solves, l.stripe_customer_id, l.email
  from overage_daily o
  left join licenses l on l.key = o.key
  where o.billed_in is null and o.day >= ${start}::date and o.day < ${next}::date
  group by o.key, l.stripe_customer_id, l.email
  order by solves desc`;

if (!rows.length) { console.log(`No unbilled overage for ${month}.`); process.exit(0); }
let billed = 0, pending = 0, skipped = 0;

for (const row of rows) {
  const cents = row.solves; // 1 cent per solve = $10 / 1,000
  if (!row.stripe_customer_id) { console.log(`skip ${mask(row.key)}: no Stripe customer`); skipped++; continue; }
  if (dry) {
    console.log(`[dry] ${mask(row.email || row.key)}: ${row.solves} overage solves → $${(cents / 100).toFixed(2)}`);
    continue;
  }

  // Claim this licence+month first; a prior crashed run leaves a row with no invoice_item_id to resume.
  await sql`
    insert into overage_bills (key, month, solves, amount_cents)
    values (${row.key}, ${month}, ${row.solves}, ${cents})
    on conflict (key, month) do nothing`;
  const billRows = await sql`select * from overage_bills where key = ${row.key} and month = ${month}`;
  const bill = billRows[0];
  if (!bill) continue;
  if (bill.invoice_item_id) { console.log(`already billed ${mask(row.email || row.key)} (${bill.invoice_item_id})`); continue; }

  const item = await stripe('/invoiceitems', {
    method: 'POST',
    idempotencyKey: `evil-twin-overage-${row.key}-${month}`,
    params: {
      customer: row.stripe_customer_id,
      amount: bill.amount_cents,
      currency: 'usd',
      description: `Evil Twin Vision overage — ${bill.solves} solves (${month}) at $10 per 1,000`,
    },
  });
  await sql`update overage_bills set invoice_item_id = ${item.id} where key = ${row.key} and month = ${month}`;
  await sql`update overage_daily set billed_in = ${month}
            where key = ${row.key} and day >= ${start}::date and day < ${next}::date and billed_in is null`;
  console.log(`billed ${mask(row.email || row.key)}: ${bill.solves} solves → $${(bill.amount_cents / 100).toFixed(2)} (${item.id})`);
  billed++;
  pending += bill.invoice_item_id ? 0 : 1;
}

if (dry) console.log(`Would bill ${rows.length - skipped} licence(s) for ${month}${skipped ? `, skipped ${skipped}` : ''}.`);
else console.log(`Billed ${billed} licence(s) for ${month}${skipped ? `, skipped ${skipped}` : ''}.`);
