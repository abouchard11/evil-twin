import { neon } from '@neondatabase/serverless';
import fs from 'node:fs';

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
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`;

await sql`CREATE INDEX IF NOT EXISTS licenses_email_idx ON licenses (lower(email))`;

await sql`
  CREATE TABLE IF NOT EXISTS usage_daily (
    key TEXT NOT NULL,
    day DATE NOT NULL,
    solves INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (key, day)
  )`;

const cols = await sql`select table_name, column_name from information_schema.columns where table_name in ('licenses','usage_daily') order by table_name, ordinal_position`;
console.log(cols.map((c) => `${c.table_name}.${c.column_name}`).join('\n'));
