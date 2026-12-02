import pg from 'pg';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(__dirname, '../..');
export const testDbName = 'rn_test';
export const adminUrl = () => process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:5432/postgres';
export const dbUrl = () => {
  const u = new URL(adminUrl());
  u.pathname = '/' + testDbName;
  return u.toString();
};

export const TZ = 'America/Sao_Paulo';

export async function connect(): Promise<pg.Client> {
  const c = new pg.Client({ connectionString: process.env.RN_TEST_DB_URL ?? dbUrl(), options: '-c timezone=UTC' });
  await c.connect();
  return c;
}

const sql = (p: string) => readFileSync(resolve(root, p), 'utf8');
export const migrationFiles = () =>
  readdirSync(resolve(root, 'supabase/migrations')).filter((f) => f.endsWith('.sql')).sort();

export async function applyShim(c: pg.Client) {
  await c.query(sql('tests/db/shim.sql'));
  await c.query(sql('tests/db/dummy_catalog.sql'));
}
export async function migrate(c: pg.Client) {
  for (const f of migrationFiles()) await c.query(sql('supabase/migrations/' + f));
}
export async function rollback(c: pg.Client) {
  await c.query(sql('supabase/rollback.sql'));
}
export const seedSql = () => sql('supabase/seed.sql');

export type Ctx = { role: 'anon' | 'authenticated' | 'service_role'; sub?: string };

/** Run statements as a Supabase role inside a transaction (what PostgREST does per request). */
export async function as<T>(c: pg.Client, ctx: Ctx, fn: (c: pg.Client) => Promise<T>, opts: { commit?: boolean } = {}): Promise<T> {
  await c.query('begin');
  try {
    await c.query(`set local role ${ctx.role}`);
    const claims = JSON.stringify({ role: ctx.role, ...(ctx.sub ? { sub: ctx.sub } : {}) });
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [claims]);
    const r = await fn(c);
    await c.query(opts.commit ? 'commit' : 'rollback');
    return r;
  } catch (e) {
    await c.query('rollback');
    throw e;
  }
}

/** Run one statement as role; resolves {rows} or {error: pg error}. Always rolled back unless commit. */
export async function tryAs(c: pg.Client, ctx: Ctx, text: string, params: unknown[] = [], opts: { commit?: boolean } = {}) {
  try {
    const r = await as(c, ctx, (x) => x.query(text, params), opts);
    return { rows: r.rows, rowCount: r.rowCount ?? 0, error: undefined as pg.DatabaseError | undefined };
  } catch (e) {
    return { rows: [] as any[], rowCount: 0, error: e as pg.DatabaseError };
  }
}

export async function clean(c: pg.Client) {
  await c.query(`truncate rn_payments, rn_appointment_events, rn_idempotency_results, rn_appointments, rn_booking_attempts,
    rn_customers, rn_schedule_exceptions, rn_work_rules, rn_professional_services, rn_services, rn_service_categories,
    rn_professionals, rn_members, rn_gallery_items, rn_studio_hours, rn_audit_log restart identity cascade`);
  await c.query(`delete from auth.users`);
  await c.query(`update rn_studio set name='Estúdio de teste', timezone='${TZ}', approval_mode='auto', slot_step_min=15,
    horizon_days=60, min_lead_min=120, cancel_window_h=24, reschedule_window_h=24, is_sample=true, address='Rua Exemplo, 1' where id=1`);
  await c.query(`insert into rn_studio_hours (weekday, opens, closes) select d, '08:00', '20:00' from generate_series(0,6) d`);
}
