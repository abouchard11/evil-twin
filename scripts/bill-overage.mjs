#!/usr/bin/env node
// Bills last month's Vision overage as Stripe invoice items: $10 per 1,000 solves = 1 cent per solve.
//   node scripts/bill-overage.mjs [YYYY-MM] [--dry-run]
// Idempotent: overage_daily rows are stamped billed_in = month after the invoice item is created.
import { neon } from '@neondatabase/serverless';
import { stripe } from '../deploy/lib/stripe.js';
import fs from 'node:fs';

const url = process.env.DATABASE_URL || (fs.existsSync('/tmp/et-db-url') ? fs.readFileSync('/tmp/et-db-url', 'utf8').trim() : '');
if (!url) { console.error('DATABASE_URL is not set'); process.exit(2); }
const sql = neon(url);

function previousMonth() {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const args = process.argv.slice(2);
const dry = args.includes('--dry-run');
const month = args.find((a) => /^\d{4}-\d{2}$/.test(a)) || previousMonth();
const [y, m] = month.split('-').map(Number);
const start = `${month}-01`;
const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);

const rows = await sql`
  select o.key, sum(o.solves)::int as solves, l.stripe_customer_id, l.email, l.plan
  from overage_daily o
  left join licenses l on l.key = o.key
  where o.billed_in is null and o.day >= ${start}::date and o.day < ${next}::date
  group by o.key, l.stripe_customer_id, l.email, l.plan
  order by solves desc`;

if (!rows.length) { console.log(`No unbilled overage for ${month}.`); process.exit(0); }
let billed = 0, skipped = 0;
for (const row of rows) {
  const cents = row.solves; // 1 cent per solve = $10 / 1,000
  if (!row.stripe_customer_id) { console.log(`skip ${row.key}: no Stripe customer`); skipped++; continue; }
  console.log(`${dry ? '[dry] ' : ''}${row.email || row.key}: ${row.solves} overage solves → $${(cents / 100).toFixed(2)}`);
  if (!dry) {
    await stripe('/invoiceitems', {
      method: 'POST',
      params: {
        customer: row.stripe_customer_id,
        amount: cents,
        currency: 'usd',
        description: `Evil Twin Vision overage — ${row.solves} solves (${month}) at $10 per 1,000`,
      },
    });
    await sql`update overage_daily set billed_in = ${month} where key = ${row.key} and day >= ${start}::date and day < ${next}::date and billed_in is null`;
    billed++;
  }
}
console.log(`${dry ? 'Would bill' : 'Billed'} ${dry ? rows.length : billed} licence(s) for ${month}${skipped ? `, skipped ${skipped}` : ''}.`);
