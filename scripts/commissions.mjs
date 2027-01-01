// Partner commission ledger helper (ops).
//   node scripts/commissions.mjs                    list partners with unpaid balances
//   node scripts/commissions.mjs mark-paid CODE      mark a partner's pending commissions paid
// Needs DATABASE_URL in the environment.
import fs from 'node:fs';
import { neon } from '@neondatabase/serverless';

const url = process.env.DATABASE_URL || fs.readFileSync('/tmp/et-db-url', 'utf8').trim();
const sql = neon(url);
const [, , cmd, arg] = process.argv;

if (cmd === 'mark-paid' && arg) {
  const rows = await sql`
    update commissions set payout_status = 'paid', paid_at = now()
    where partner_code = ${arg} and payout_status = 'pending'
    returning id, commission_cents`;
  console.log(`marked ${rows.length} commissions paid for ${arg} (${(rows.reduce((a, r) => a + r.commission_cents, 0) / 100).toFixed(2)} USD)`);
} else {
  const rows = await sql`
    select p.code, p.name, p.email, p.payout_email,
           coalesce(sum(c.commission_cents) filter (where c.payout_status = 'pending'), 0)::int as unpaid_cents,
           count(c.id) filter (where c.payout_status = 'pending')::int as pending_count
    from partners p left join commissions c on c.partner_code = p.code
    group by p.code order by unpaid_cents desc, p.created_at desc`;
  for (const r of rows) {
    console.log(
      `${r.code.padEnd(22)} ${(r.unpaid_cents / 100).toFixed(2).padStart(9)} USD  (${r.pending_count} pending)  ${r.name} <${r.email}> payout=${r.payout_email || '—'}`
    );
  }
}
