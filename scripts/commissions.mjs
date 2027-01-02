// Partner commission ledger + Stripe Connect payouts (ops).
//   node scripts/commissions.mjs                         list partners + unpaid balances
//   node scripts/commissions.mjs payout CODE [--dry-run] [--force]
//                                                        transfer a partner's unpaid balance via Stripe Connect
//   node scripts/commissions.mjs payout-all [--dry-run] [--force]
//                                                        pay every partner with >= $20 unpaid and payouts enabled
//   node scripts/commissions.mjs mark-paid CODE          mark pending commissions paid without a transfer (PayPal/manual)
//
// Env: DATABASE_URL (or /tmp/et-db-url for local ops), STRIPE_SECRET_KEY (falls back to ~/projects/garment-gui/.env.local).
import fs from 'node:fs';
import { neon } from '@neondatabase/serverless';

const MIN_PAYOUT_CENTS = 2000;

function dbUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const cfg = `${process.env.HOME}/.config/evil-twin/db-url`;
  if (fs.existsSync(cfg)) return fs.readFileSync(cfg, 'utf8').trim();
  if (fs.existsSync('/tmp/et-db-url')) return fs.readFileSync('/tmp/et-db-url', 'utf8').trim();
  throw new Error('set DATABASE_URL (or write ~/.config/evil-twin/db-url)');
}

function stripeKey() {
  if (process.env.STRIPE_SECRET_KEY) return process.env.STRIPE_SECRET_KEY;
  const p = `${process.env.HOME}/projects/garment-gui/.env.local`;
  if (fs.existsSync(p)) {
    const m = fs.readFileSync(p, 'utf8').match(/^STRIPE_SECRET_KEY=(.+)$/m);
    if (m) return m[1].trim();
  }
  throw new Error('set STRIPE_SECRET_KEY');
}

async function stripe(path, { method = 'GET', params } = {}) {
  const headers = { Authorization: `Bearer ${stripeKey()}` };
  let body;
  if (params) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    const out = new URLSearchParams();
    (function walk(v, prefix) {
      if (v === undefined || v === null) return;
      if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${prefix}[${i}]`));
      else if (typeof v === 'object') Object.entries(v).forEach(([k, x]) => walk(x, prefix ? `${prefix}[${k}]` : k));
      else out.append(prefix, String(v));
    })(params, '');
    body = out.toString();
  }
  const r = await fetch('https://api.stripe.com/v1' + path, { method, headers, body });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((d.error && d.error.message) || `Stripe ${r.status}`);
  return d;
}

const sql = neon(dbUrl());
const args = process.argv.slice(2);
const cmd = args[0] || 'list';
const dryRun = args.includes('--dry-run');
const force = args.includes('--force');
let sourceTransaction = '';
{
  const i = args.findIndex((a) => a === '--source-transaction' || a.startsWith('--source-transaction='));
  if (i >= 0) sourceTransaction = args[i].includes('=') ? args[i].split('=')[1] : (args[i + 1] || '');
}
const codeArg = args[1] && !args[1].startsWith('--') ? args[1].trim().toLowerCase() : '';

async function partnerRow(code) {
  const rows = await sql`
    select p.*, coalesce(sum(c.commission_cents) filter (where c.payout_status = 'pending'), 0)::int as unpaid_cents,
           count(c.id) filter (where c.payout_status = 'pending')::int as pending_count
    from partners p left join commissions c on c.partner_code = p.code
    where p.code = ${code}
    group by p.code`;
  return rows[0] || null;
}

async function payoutPartner(p) {
  if (!p) { console.log('  partner not found'); return false; }
  const label = `${p.code} (${p.name})`;
  if (!p.unpaid_cents) { console.log(`  ${label}: nothing unpaid`); return false; }
  if (p.unpaid_cents < MIN_PAYOUT_CENTS && !force) {
    console.log(`  ${label}: $${(p.unpaid_cents / 100).toFixed(2)} unpaid — under the $${MIN_PAYOUT_CENTS / 100} minimum (use --force)`);
    return false;
  }
  if (!p.stripe_account_id) {
    console.log(`  ${label}: no Stripe Connect account yet (partner needs to click "Connect Stripe payouts")`);
    return false;
  }
  let acct;
  try {
    acct = await stripe(`/accounts/${p.stripe_account_id}`);
  } catch (err) {
    console.log(`  ${label}: Stripe account lookup failed — ${err.message}`);
    return false;
  }
  if (!acct.payouts_enabled && !force) {
    console.log(`  ${label}: Stripe onboarding not complete (payouts_enabled=false; use --force to transfer into their Stripe balance anyway)`);
    return false;
  }
  if (dryRun) {
    console.log(`  ${label}: would transfer $${(p.unpaid_cents / 100).toFixed(2)} → ${p.stripe_account_id}`);
    return true;
  }
  const transfer = await stripe('/transfers', {
    method: 'POST',
    params: {
      amount: p.unpaid_cents,
      currency: 'usd',
      destination: p.stripe_account_id,
      description: `Evil Twin partner commissions — ${p.code}`,
      metadata: { partner_code: p.code },
      ...(sourceTransaction ? { source_transaction: sourceTransaction } : {}),
    },
  });
  const updated = await sql`
    update commissions set payout_status = 'paid', paid_at = now(), payout_ref = ${transfer.id}
    where partner_code = ${p.code} and payout_status = 'pending'
    returning commission_cents`;
  const total = updated.reduce((a, r) => a + r.commission_cents, 0);
  console.log(`  ${label}: transferred $${(total / 100).toFixed(2)} (${transfer.id}) — ${updated.length} commissions marked paid`);
  return true;
}

if (cmd === 'list') {
  const rows = await sql`
    select p.code, p.name, p.email, p.payout_email, p.stripe_account_id,
           coalesce(sum(c.commission_cents) filter (where c.payout_status = 'pending'), 0)::int as unpaid_cents,
           count(c.id) filter (where c.payout_status = 'pending')::int as pending_count
    from partners p left join commissions c on c.partner_code = p.code
    group by p.code order by unpaid_cents desc, p.created_at desc`;
  for (const r of rows) {
    console.log(
      `${r.code.padEnd(22)} ${(r.unpaid_cents / 100).toFixed(2).padStart(9)} USD  (${r.pending_count} pending)  ${r.name} <${r.email}> payout=${r.payout_email || '—'} stripe=${r.stripe_account_id || '—'}`
    );
  }
} else if (cmd === 'mark-paid') {
  if (!codeArg) throw new Error('usage: node scripts/commissions.mjs mark-paid CODE');
  const rows = await sql`
    update commissions set payout_status = 'paid', paid_at = now()
    where partner_code = ${codeArg} and payout_status = 'pending'
    returning id, commission_cents`;
  console.log(`marked ${rows.length} commissions paid for ${codeArg} (${(rows.reduce((a, r) => a + r.commission_cents, 0) / 100).toFixed(2)} USD)`);
} else if (cmd === 'payout') {
  if (!codeArg) throw new Error('usage: node scripts/commissions.mjs payout CODE [--dry-run] [--force]');
  const p = await partnerRow(codeArg);
  await payoutPartner(p);
} else if (cmd === 'payout-all') {
  const rows = await sql`
    select p.code from partners p join commissions c on c.partner_code = p.code
    where c.payout_status = 'pending' group by p.code
    having sum(c.commission_cents) > 0`;
  console.log(`paying ${rows.length} partner(s)${dryRun ? ' (dry run)' : ''}…`);
  for (const r of rows) await payoutPartner(await partnerRow(r.code));
} else {
  console.log('usage: node scripts/commissions.mjs [list|payout CODE|payout-all|mark-paid CODE] [--dry-run] [--force]');
}
