#!/usr/bin/env node
// Logical export of the Evil Twin database to ~/Documents/EvilTwin-backups/evil-twin-YYYY-MM-DD.json (0600).
//   node scripts/backup-db.mjs [--out DIR]
// Tables exported: licences, usage, partners, clicks, commissions, studio referrals, leads, overage, auth codes.
// Old exports (30 days+) are pruned. Neon also keeps point-in-time history on the plan; this is the portable copy.
import { neon } from '@neondatabase/serverless';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const cfg = path.join(os.homedir(), '.config/evil-twin/db-url');
const url = process.env.DATABASE_URL
  || (fs.existsSync(cfg) ? fs.readFileSync(cfg, 'utf8').trim() : '')
  || (fs.existsSync('/tmp/et-db-url') ? fs.readFileSync('/tmp/et-db-url', 'utf8').trim() : '');
if (!url) { console.error('DATABASE_URL is not set (or ~/.config/evil-twin/db-url missing)'); process.exit(2); }
const sql = neon(url);

const outIdx = process.argv.indexOf('--out');
const outDir = outIdx > 0 ? process.argv[outIdx + 1] : path.join(os.homedir(), 'Documents', 'EvilTwin-backups');

const tables = [
  ['licenses', () => sql`select * from licenses order by created_at`],
  ['usage_daily', () => sql`select * from usage_daily order by day, key`],
  ['partners', () => sql`select * from partners order by created_at`],
  ['partner_clicks', () => sql`select * from partner_clicks order by day, partner_code`],
  ['commissions', () => sql`select * from commissions order by id`],
  ['studio_referrals', () => sql`select * from studio_referrals order by created_at`],
  ['leads', () => sql`select * from leads order by id`],
  ['overage_daily', () => sql`select * from overage_daily order by day, key`],
  ['overage_bills', () => sql`select * from overage_bills order by month, key`],
  ['auth_codes', () => sql`select * from auth_codes order by id`],
];

const dump = { exported_at: new Date().toISOString(), tables: {} };
let rows = 0;
for (const [name, query] of tables) {
  const data = await query();
  dump.tables[name] = data;
  rows += data.length;
}

fs.mkdirSync(outDir, { recursive: true, mode: 0o700 });
const stamp = new Date().toISOString().slice(0, 10);
const file = path.join(outDir, `evil-twin-${stamp}.json`);
fs.writeFileSync(file, JSON.stringify(dump, null, 1), { mode: 0o600 });
fs.chmodSync(file, 0o600);

// prune exports older than 30 days
const cutoff = Date.now() - 30 * 86400 * 1000;
for (const name of fs.readdirSync(outDir)) {
  if (!/^evil-twin-\d{4}-\d{2}-\d{2}\.json$/.test(name)) continue;
  const p = path.join(outDir, name);
  if (fs.statSync(p).mtimeMs < cutoff) fs.unlinkSync(p);
}
console.log(`Wrote ${file} (${rows} rows, ${(fs.statSync(file).size / 1024).toFixed(1)} KB)`);
