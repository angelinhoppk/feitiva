import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { clean, connect, TZ } from '../helpers/db';
import { addRule, at, avail, insertAppt, link, localDate, mkCustomer, mkPro, mkService, nextDow, setStudioHours, times, workEveryDay } from '../helpers/fixtures';

let c: pg.Client; let A: string, B: string, svc: string, day: string;
beforeAll(async () => { c = await connect(); });
afterAll(async () => { await c.end(); });
beforeEach(async () => {
  await clean(c);
  A = await mkPro(c, { name: 'Ana', sort: 1 }); B = await mkPro(c, { name: 'Bia', sort: 2 });
  svc = await mkService(c, { duration: 60, pros: [A, B] });
  await workEveryDay(c, A); await workEveryDay(c, B);
  day = await nextDow(c, 2);
});
const withPro = async (hhmm: string, pro: string) => (await avail(c, svc, null, day)).find((r) => r.hhmm === hhmm)?.professional_ids.includes(pro) ?? false;

describe('availability', () => {
  it('lists 15-min grid slots that fit inside work hours', async () => {
    const t = times(await avail(c, svc, A, day));
    expect(t[0]).toBe('09:00'); expect(t.at(-1)).toBe('17:00'); expect(t).toHaveLength(33);
  });
  it('merges professionals per slot, ordered by sort', async () => {
    const r = (await avail(c, svc, null, day))[0];
    expect(r.professional_ids).toEqual([A, B]);
  });
  it('hides a professional during a block, time off and a studio holiday', async () => {
    const d0 = await at(c, day, '10:00'), d1 = await at(c, day, '12:00');
    await c.query(`insert into rn_schedule_exceptions (professional_id, kind, period) values ($1,'block', tstzrange($2,$3))`, [A, d0, d1]);
    expect(await withPro('10:00', A)).toBe(false); expect(await withPro('10:00', B)).toBe(true);
    expect(await withPro('09:15', A)).toBe(false);        // 09:15 + 60min overlaps the block
    expect(await withPro('09:00', A)).toBe(true);
    expect(await withPro('12:00', A)).toBe(true);
    await c.query(`insert into rn_schedule_exceptions (professional_id, kind, period) values ($1,'time_off', tstzrange($2,$3))`, [B, await at(c, day, '00:00'), await at(c, day, '23:59')]);
    expect(times(await avail(c, svc, B, day))).toEqual([]);
    await c.query(`insert into rn_schedule_exceptions (professional_id, kind, period, reason) values (null,'holiday', tstzrange($1,$2),'Feriado de exemplo')`, [await at(c, day, '00:00'), await at(c, day, '23:59')]);
    expect(times(await avail(c, svc, null, day))).toEqual([]);
  });
  it('respects breaks, studio hours, inactive pros, qualification and archived services', async () => {
    await addRule(c, A, null, '12:00', '13:00', 'break');
    expect(await withPro('11:15', A)).toBe(false); expect(await withPro('11:00', A)).toBe(true); expect(await withPro('12:00', A)).toBe(false); expect(await withPro('13:00', A)).toBe(true);
    await setStudioHours(c, '08:00', '12:00');
    expect(times(await avail(c, svc, B, day)).at(-1)).toBe('11:00');
    await setStudioHours(c, '08:00', '20:00');
    await c.query(`update rn_professionals set active=false where id=$1`, [B]);
    expect((await avail(c, svc, null, day)).every((r) => !r.professional_ids.includes(B))).toBe(true);
    await c.query(`delete from rn_professional_services where professional_id=$1`, [A]);
    expect(times(await avail(c, svc, A, day))).toEqual([]);
    await link(c, A, svc); await c.query(`update rn_professionals set active=true where id=$1`, [B]);
    await c.query(`update rn_services set archived_at = now() where id=$1`, [svc]);
    expect(times(await avail(c, svc, null, day))).toEqual([]);
  });
  it('removes slots taken by pending/confirmed appointments but not canceled ones', async () => {
    const cu = await mkCustomer(c);
    const id = await insertAppt(c, { pro: A, svc, customer: cu, start: await at(c, day, '10:00') });
    expect(await withPro('10:30', A)).toBe(false); expect(await withPro('09:15', A)).toBe(false);
    expect(await withPro('09:00', A)).toBe(true); expect(await withPro('11:00', A)).toBe(true);
    await c.query(`update rn_appointments set status='canceled' where id=$1`, [id]);
    expect(await withPro('10:30', A)).toBe(true);
  });
  it('applies service buffers on both sides', async () => {
    const s2 = await mkService(c, { duration: 60, bb: 10, ba: 10, pros: [A] });
    const t = times(await avail(c, s2, A, day));
    expect(t[0]).toBe('09:15');                      // 09:00 - 10min buffer would start before work
    expect(t.at(-1)).toBe('16:45');                  // 16:45 + 60 + 10 = 17:55 <= 18:00
  });
  it('applies minimum lead time, horizon and the 14-day clamp', async () => {
    const today = await localDate(c, 0);
    const now = (await c.query('select now() n')).rows[0].n as Date;
    const rows = await avail(c, svc, A, today);
    expect(rows.every((r) => r.slot_start.getTime() >= now.getTime() + 120 * 60000 - 1000)).toBe(true);
    await c.query(`update rn_studio set horizon_days = 10`);
    expect(times(await avail(c, svc, A, await localDate(c, 11)))).toEqual([]);
    expect((await avail(c, svc, A, await localDate(c, 10))).length).toBeGreaterThan(0);
    await c.query(`update rn_studio set horizon_days = 60`);
    const wide = await c.query(`select count(distinct (slot_start at time zone '${TZ}')::date)::int n from rn_get_availability($1,$2,$3,$4)`, [svc, A, await localDate(c, 1), await localDate(c, 50)]);
    expect(wide.rows[0].n).toBeLessThanOrEqual(14);
  });
  it('extra_work adds hours on a day without a rule', async () => {
    const C = await mkPro(c, { name: 'Cris' }); await link(c, C, svc);
    expect(times(await avail(c, svc, C, day))).toEqual([]);
    await c.query(`insert into rn_schedule_exceptions (professional_id, kind, period) values ($1,'extra_work', tstzrange($2,$3))`, [C, await at(c, day, '10:00'), await at(c, day, '12:00')]);
    expect(times(await avail(c, svc, C, day))).toEqual(['10:00', '10:15', '10:30', '10:45', '11:00']);
  });
  it('is independent of the session time zone', async () => {
    const base = times(await avail(c, svc, A, day));
    await c.query(`set timezone = 'Asia/Tokyo'`);
    expect(times(await avail(c, svc, A, day))).toEqual(base);
    await c.query(`set timezone = 'UTC'`);
  });
});

describe('timezone boundaries', () => {
  it('23:30 local is offered and is the next UTC day', async () => {
    await setStudioHours(c, '00:00', '23:59:59'); await c.query('delete from rn_work_rules');
    await addRule(c, A, null, '20:00', '23:59');
    const s15 = await mkService(c, { duration: 15, pros: [A] });
    const rows = await avail(c, s15, A, day);
    expect(rows.at(-1)!.hhmm).toBe('23:30');
    const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1);
    expect(rows.at(-1)!.slot_start.toISOString()).toBe(`${d.toISOString().slice(0, 10)}T02:30:00.000Z`);
  });
});
