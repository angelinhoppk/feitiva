import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { connect, migrate, rollback } from '../helpers/db';

let c: pg.Client;
beforeAll(async () => { c = await connect(); });
afterAll(async () => { await migrate(c); await c.end(); });   // leave the DB migrated for the next files

// Names of every non-rn object in public + non-rn storage objects/policies + their privileges.
async function nonRnCatalog(): Promise<string[]> {
  const q = async (s: string) => (await c.query(s)).rows.map((r) => r.v as string);
  return [
    ...(await q(`select 'class:' || c.relname || ':' || c.relkind::text v from pg_class c join pg_namespace n on n.oid=c.relnamespace
                 where n.nspname='public' and c.relname not like 'rn\\_%' and c.relname not like '%\\_rn\\_%'`)),
    ...(await q(`select 'proc:' || p.oid::regprocedure::text v from pg_proc p join pg_namespace n on n.oid=p.pronamespace
                 where n.nspname='public' and p.proname not like 'rn\\_%'`)),
    ...(await q(`select 'type:' || t.typname v from pg_type t join pg_namespace n on n.oid=t.typnamespace
                 where n.nspname='public' and t.typname not like 'rn\\_%' and t.typname not like '\\_rn\\_%'`)),
    ...(await q(`select 'column:' || table_name || '.' || column_name || ':' || data_type v from information_schema.columns
                 where table_schema='public' and table_name not like 'rn\\_%'`)),
    ...(await q(`select 'grant:' || table_name || ':' || grantee || ':' || privilege_type v from information_schema.role_table_grants
                 where table_schema='public' and table_name not like 'rn\\_%'`)),
    ...(await q(`select 'policy:' || schemaname || '.' || tablename || '.' || policyname v from pg_policies where policyname not like 'rn\\_%'`)),
    ...(await q(`select 'trigger:' || c.relname || '.' || t.tgname v from pg_trigger t join pg_class c on c.oid=t.tgrelid
                 join pg_namespace n on n.oid=c.relnamespace where not t.tgisinternal and n.nspname='public' and c.relname not like 'rn\\_%'`)),
    ...(await q(`select 'rls:' || c.relname || ':' || c.relrowsecurity v from pg_class c join pg_namespace n on n.oid=c.relnamespace
                 where n.nspname in ('public','storage') and c.relkind='r' and c.relname not like 'rn\\_%'`)),
    ...(await q(`select 'bucket:' || id v from storage.buckets where id <> 'rn-gallery'`)),
    ...(await q(`select 'extension:' || extname v from pg_extension`)),
  ].sort();
}
const rnObjects = async () => (await c.query(
  `select (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname like 'rn\\_%')::int rels,
          (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'rn\\_%')::int procs,
          (select count(*) from pg_type t join pg_namespace n on n.oid=t.typnamespace where n.nspname='public' and t.typname like 'rn\\_%')::int types,
          (select count(*) from pg_policies where policyname like 'rn\\_%')::int policies,
          (select count(*) from storage.buckets where id='rn-gallery')::int buckets`)).rows[0];

describe('migrations + rollback', () => {
  it('apply -> rollback -> apply leaves the non-rn catalog identical and removes every rn_ object', async () => {
    await rollback(c);
    const before = await nonRnCatalog();
    expect(before.some((x) => x.startsWith('class:appointments:'))).toBe(true);      // dummy foreign tables exist
    expect(await rnObjects()).toEqual({ rels: 0, procs: 0, types: 0, policies: 0, buckets: 0 });
    await migrate(c);
    const during = await nonRnCatalog();
    expect(during).toEqual(before);
    expect((await rnObjects()).rels).toBeGreaterThan(10);
    await rollback(c);
    expect(await rnObjects()).toEqual({ rels: 0, procs: 0, types: 0, policies: 0, buckets: 0 });
    expect(await nonRnCatalog()).toEqual(before);
    await migrate(c);
  });
  it('migrations are re-runnable (applied twice, no error, same rn_ object counts)', async () => {
    const a = await rnObjects();
    await migrate(c); await migrate(c);
    expect(await rnObjects()).toEqual(a);
  });
  it('rollback is itself re-runnable', async () => {
    await rollback(c); await rollback(c); await migrate(c);
  });
});
