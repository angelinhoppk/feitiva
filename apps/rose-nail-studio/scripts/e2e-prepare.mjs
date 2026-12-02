// Fresh e2e database (shim + migrations + sample seed + sample menu) and a production build wired to the local PostgREST.
import pg from 'pg';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { E2E } from './e2e-env.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sql = (p) => readFileSync(resolve(root, p), 'utf8');

const admin = new pg.Client({ connectionString: E2E.adminUrl });
await admin.connect();
await admin.query(`drop database if exists ${E2E.dbName} with (force)`);
await admin.query(`create database ${E2E.dbName}`);
await admin.end();

const c = new pg.Client({ connectionString: E2E.dbUrl });
await c.connect();
await c.query(sql('tests/db/shim.sql'));
for (const f of readdirSync(resolve(root, 'supabase/migrations')).filter((x) => x.endsWith('.sql')).sort()) await c.query(sql('supabase/migrations/' + f));
await c.query(sql('supabase/seed.sql'));
await c.query(sql('supabase/seed_menu.sql'));
// e2e only: studio phone so the WhatsApp link renders; the dashboard-free approval mode toggles live in the tests
await c.query(`update rn_studio set whatsapp = '+5511912345678', instagram = 'roseexemplo' where id = 1`);
await c.end();

const r = spawnSync('npx', ['vite', 'build', '--outDir', 'dist-e2e-public', '--emptyOutDir'], {
  cwd: root, stdio: 'inherit', shell: process.platform === 'win32', // npx is npx.cmd on Windows
  env: { ...process.env, VITE_SUPABASE_URL: E2E.restUrl, VITE_SUPABASE_ANON_KEY: E2E.anonKey, VITE_DATA_MODE: 'demo' },
});
process.exit(r.status ?? 1);
