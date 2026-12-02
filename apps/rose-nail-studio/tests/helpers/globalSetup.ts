import pg from 'pg';
import { adminUrl, testDbName, dbUrl, applyShim, migrate } from './db';

// Fresh database per test run: shim (Supabase emulation) + dummy non-rn objects + all migrations.
export default async function setup() {
  const admin = new pg.Client({ connectionString: adminUrl() });
  await admin.connect();
  await admin.query(`drop database if exists ${testDbName} with (force)`);
  await admin.query(`create database ${testDbName}`);
  await admin.end();
  const c = new pg.Client({ connectionString: dbUrl() });
  await c.connect();
  await applyShim(c);
  await migrate(c);
  await c.end();
  process.env.RN_TEST_DB_URL = dbUrl();
}
