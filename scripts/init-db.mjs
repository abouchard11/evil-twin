import { neon } from '@neondatabase/serverless';
import fs from 'node:fs';

// Re-creates the whole Evil Twin schema (idempotent). Every table the API queries is listed here,
// so a fresh database can be built from the repo alone.
const url = process.env.DATABASE_URL || fs.readFileSync('/tmp/et-db-url', 'utf8').trim();
const sql = neon(url);

await sql`
  CREATE TABLE IF NOT EXISTS licenses (
    key TEXT PRIMARY KEY,
    email TEXT,
    plan TEXT,
    plan_note TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    allowance INTEGER NOT NULL DEFAULT 500,
    overage_per_1000 INTEGER NOT NULL DEFAULT 10,
    stripe_customer_id TEXT,
    stripe_subscription_id TEXT UNIQUE,
    price_amount INTEGER,
    renews_at TIMESTAMPTZ,
    device_id TEXT,
    device_name TEXT,
    activated_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    partner_code TEXT
  )`;
await sql`ALTER TABLE licenses ADD COLUMN IF NOT EXISTS partner_code TEXT`;
await sql`CREATE INDEX IF NOT EXISTS licenses_email_idx ON licenses (lower(email))`;

await sql`
  CREATE TABLE IF NOT EXISTS usage_daily (
    key TEXT NOT NULL,
    day DATE NOT NULL,
    solves INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (key, day)
  )`;

await sql`
  CREATE TABLE IF NOT EXISTS partners (
    code TEXT PRIMARY KEY,
    email TEXT UNIQUE,
    name TEXT,
    audience TEXT,
    payout_email TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    stripe_account_id TEXT,
    session_hash TEXT
  )`;
await sql`ALTER TABLE partners ADD COLUMN IF NOT EXISTS stripe_account_id TEXT`;
await sql`ALTER TABLE partners ADD COLUMN IF NOT EXISTS session_hash TEXT`;

await sql`
  CREATE TABLE IF NOT EXISTS partner_clicks (
    partner_code TEXT NOT NULL,
    day DATE NOT NULL,
    clicks INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (partner_code, day)
  )`;

await sql`
  CREATE TABLE IF NOT EXISTS commissions (
    id SERIAL PRIMARY KEY,
    partner_code TEXT,
    kind TEXT,
    license_key TEXT,
    stripe_invoice_id TEXT UNIQUE,
    stripe_session_id TEXT,
    amount_cents INTEGER NOT NULL DEFAULT 0,
    commission_cents INTEGER NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'usd',
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    payout_status TEXT NOT NULL DEFAULT 'pending',
    paid_at TIMESTAMPTZ,
    payout_ref TEXT
  )`;

await sql`
  CREATE TABLE IF NOT EXISTS studio_referrals (
    stripe_subscription_id TEXT PRIMARY KEY,
    stripe_customer_id TEXT,
    partner_code TEXT,
    email TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`;

await sql`
  CREATE TABLE IF NOT EXISTS auth_codes (
    id BIGSERIAL PRIMARY KEY,
    purpose TEXT NOT NULL,
    email TEXT NOT NULL,
    ip TEXT,
    code_hash TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`;
await sql`CREATE INDEX IF NOT EXISTS auth_codes_email_idx ON auth_codes (purpose, lower(email), created_at DESC)`;

await sql`
  CREATE TABLE IF NOT EXISTS leads (
    id BIGSERIAL PRIMARY KEY,
    email TEXT NOT NULL,
    page TEXT NOT NULL,
    note TEXT,
    ip TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    notified_at TIMESTAMPTZ
  )`;
await sql`ALTER TABLE leads ADD COLUMN IF NOT EXISTS notified_at TIMESTAMPTZ`;
await sql`ALTER TABLE leads ADD COLUMN IF NOT EXISTS notify_lease TIMESTAMPTZ`;
await sql`CREATE UNIQUE INDEX IF NOT EXISTS leads_email_page_key ON leads (lower(email), page)`;

await sql`
  CREATE TABLE IF NOT EXISTS overage_daily (
    key TEXT NOT NULL,
    day DATE NOT NULL,
    solves INTEGER NOT NULL DEFAULT 0,
    billed_in TEXT,
    PRIMARY KEY (key, day)
  )`;

// One commission per Stripe checkout session (the $1,500 pilot had a NULL invoice id and could double on retries).
await sql`CREATE UNIQUE INDEX IF NOT EXISTS commissions_stripe_session_key ON commissions (stripe_session_id) WHERE stripe_session_id IS NOT NULL`;

await sql`
  CREATE TABLE IF NOT EXISTS overage_bills (
    key TEXT NOT NULL,
    month TEXT NOT NULL,
    solves INTEGER NOT NULL,
    amount_cents INTEGER NOT NULL,
    invoice_item_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (key, month)
  )`;

const cols = await sql`select table_name, column_name from information_schema.columns where table_schema = 'public' order by table_name, ordinal_position`;
console.log(cols.map((c) => `${c.table_name}.${c.column_name}`).join('\n'));
