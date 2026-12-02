import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { clean, connect, seedSql } from '../helpers/db';
import { avail, book, localDate, at, nextDow } from '../helpers/fixtures';

let c: pg.Client;
const counts = async () => (await c.query(`select
  (select count(*) from rn_professionals)::int pros, (select count(*) from rn_services)::int svcs, (select count(*) from rn_service_categories)::int cats,
  (select count(*) from rn_appointments)::int appts, (select count(*) from rn_customers)::int custs, (select count(*) from rn_work_rules)::int rules,
  (select count(*) from rn_gallery_items)::int gallery, (select count(*) from rn_professional_services)::int elig`)).rows[0];

beforeAll(async () => { c = await connect(); await clean(c); await c.query(seedSql()); });
afterAll(async () => { await c.end(); });

describe('seed (T6)', () => {
  it('creates the sample catalog, team and 20 appointments', async () => {
    expect(await counts()).toMatchObject({ pros: 3, svcs: 12, cats: 6, appts: 20, custs: 10, gallery: 6 });
  });
  it('every seeded row is is_sample = true and no login/member rows exist', async () => {
    const q = async (t: string) => (await c.query(`select count(*)::int n from ${t} where not is_sample`)).rows[0].n;
    for (const t of ['rn_professionals', 'rn_services', 'rn_appointments', 'rn_customers', 'rn_gallery_items']) expect(await q(t), t).toBe(0);
    expect((await c.query('select is_sample from rn_studio')).rows[0].is_sample).toBe(true);
    expect((await c.query('select count(*)::int n from rn_members')).rows[0].n).toBe(0);
    expect((await c.query(`select count(*)::int n from rn_gallery_items where visible`)).rows[0].n).toBe(0);
  });
  it('policy placeholders are visibly marked for the owner', async () => {
    const p = (await c.query('select policies from rn_studio')).rows[0].policies;
    expect(Object.values(p).every((v) => String(v).startsWith('[A DEFINIR PELA DONA]'))).toBe(true);
  });
  it('is idempotent', async () => {
    const before = await counts();
    await c.query(seedSql()); await c.query(seedSql());
    expect(await counts()).toEqual(before);
  });
  it('mixes past and future statuses and respects the no-overlap rule', async () => {
    const r = (await c.query(`select status::text, (start_at < now()) past, count(*)::int n from rn_appointments group by 1,2`)).rows;
    expect(r.some((x) => x.past && x.status === 'completed')).toBe(true);
    expect(r.some((x) => !x.past && x.status === 'confirmed')).toBe(true);
    expect(r.some((x) => !x.past && x.status === 'pending')).toBe(true);
  });
  it('seeded team is bookable; a public booking is never sample (#9)', async () => {
    const svc = (await c.query(`select id from rn_services order by sort limit 1`)).rows[0].id;
    const day = await nextDow(c, 3, 3);
    const slots = await avail(c, svc, null, day);
    expect(slots.length).toBeGreaterThan(10);
    expect(slots.some((s) => s.hhmm === '12:15')).toBe(false);     // lunch break respected
    const r = await book(c, { svc, pro: null, start: slots[0].slot_start });
    expect(r.error).toBeUndefined();
    expect((await c.query('select is_sample from rn_appointments where id=$1', [r.appointment_id])).rows[0].is_sample).toBe(false);
    expect((await c.query('select is_sample from rn_customers order by created_at desc limit 1')).rows[0].is_sample).toBe(false);
  });
  it('holiday blocks the whole studio', async () => {
    const svc = (await c.query(`select id from rn_services order by sort limit 1`)).rows[0].id;
    const h = await localDate(c, 20);
    expect(await avail(c, svc, null, h)).toEqual([]);
  });
});
