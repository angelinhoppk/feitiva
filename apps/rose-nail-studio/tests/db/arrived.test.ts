import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { clean, connect, tryAs, type Ctx } from '../helpers/db';
import { at, avail, insertAppt, mkCustomer, mkPro, mkService, mkUser, nextDow, times, workEveryDay } from '../helpers/fixtures';

let c: pg.Client; let owner: Ctx, staff1: Ctx, staff2: Ctx;
let pro1: string, svc: string, day: string, cust: string;

beforeAll(async () => { c = await connect(); });
afterAll(async () => { await c.end(); });
beforeEach(async () => {
  await clean(c);
  const o = await mkUser(c, 'owner'), s1 = await mkUser(c, 'staff', 'ana'), s2 = await mkUser(c, 'staff', 'bia');
  owner = { role: 'authenticated', sub: o }; staff1 = { role: 'authenticated', sub: s1 }; staff2 = { role: 'authenticated', sub: s2 };
  pro1 = await mkPro(c, { name: 'Ana', sort: 1, user_id: s1 }); await mkPro(c, { name: 'Bia', sort: 2, user_id: s2 });
  svc = await mkService(c, { duration: 60, price: 10000, pros: [pro1] });
  await workEveryDay(c, pro1); day = await nextDow(c, 4); cust = await mkCustomer(c);
});
const rpc = async (ctx: Ctx, call: string, params: unknown[] = []) => {
  const r = await tryAs(c, ctx, `select ${call} r`, params, { commit: true });
  return r.error ? { error: r.error.code as string } : { ok: r.rows[0].r };
};
const PAST = () => at(c, '2020-01-07', '10:00');

describe('status arrived (Chegou)', () => {
  it('confirmed|pending -> arrived -> completed | canceled; never no_show', async () => {
    const a = await insertAppt(c, { pro: pro1, svc, customer: cust, start: await PAST() });
    expect((await rpc(owner, `rn_set_status($1,'arrived')`, [a])).ok.status).toBe('arrived');
    expect((await rpc(owner, `rn_set_status($1,'no_show')`, [a])).error).toBe('P0001');
    expect((await rpc(staff1, `rn_set_status($1,'confirmed')`, [a])).ok.status).toBe('confirmed'); // undo of a wrong check-in (staff allowed)
    expect((await rpc(owner, `rn_set_status($1,'arrived')`, [a])).ok.status).toBe('arrived');
    expect((await rpc(owner, `rn_set_status($1,'completed')`, [a])).ok.status).toBe('completed');
    const p = await insertAppt(c, { pro: pro1, svc, customer: cust, start: await at(c, '2020-01-08', '10:00'), status: 'pending' });
    expect((await rpc(owner, `rn_set_status($1,'arrived')`, [p])).ok.status).toBe('arrived');
    expect((await rpc(owner, `rn_set_status($1,'canceled')`, [p])).ok.status).toBe('canceled');
    const ev = (await c.query(`select to_status from rn_appointment_events where appointment_id=$1 and event='status_changed' order by id`, [a])).rows;
    expect(ev.map((e) => e.to_status)).toEqual(['arrived', 'confirmed', 'arrived', 'completed']);
  });
  it('only from 2h before the start; terminal states cannot arrive', async () => {
    const far = await insertAppt(c, { pro: pro1, svc, customer: cust, start: await at(c, day, '10:00') });
    expect((await rpc(owner, `rn_set_status($1,'arrived')`, [far])).error).toBe('P0001');
    const done = await insertAppt(c, { pro: pro1, svc, customer: cust, start: await PAST(), status: 'canceled' });
    expect((await rpc(owner, `rn_set_status($1,'arrived')`, [done])).error).toBe('P0001');
  });
  it('an arrived appointment still blocks the slot and cannot be double-booked or rescheduled', async () => {
    const a = await insertAppt(c, { pro: pro1, svc, customer: cust, start: new Date(Date.now() + 30 * 60000), status: 'arrived' });
    await expect(insertAppt(c, { pro: pro1, svc, customer: cust, start: new Date(Date.now() + 40 * 60000) })).rejects.toMatchObject({ code: '23P01' });
    expect((await rpc(owner, `rn_reschedule_appointment($1,$2)`, [a, await at(c, day, '15:00')])).ok.error).toBe('not_active');
    const hh = (await at(c, day, '10:00'));
    const b = await insertAppt(c, { pro: pro1, svc, customer: cust, start: hh, status: 'arrived' });
    expect(times(await avail(c, svc, pro1, day))).not.toContain('10:00');
    const blk = await rpc(owner, `rn_block_time($1,$2,$3)`, [pro1, await at(c, day, '09:30'), await at(c, day, '10:30')]);
    expect(blk.ok.affected_appointments).toBe(1);
    expect((await rpc(owner, `rn_admin_create_booking($1,$2,$3,'Outra Pessoa','(11) 97777-0002')`, [svc, pro1, await at(c, day, '10:30')])).ok.error).toBe('slot_taken');
    expect(b).toBeTruthy();
  });
  it('staff can mark arrival only on their own appointments; report counts it', async () => {
    const a = await insertAppt(c, { pro: pro1, svc, customer: cust, start: await PAST() });
    expect((await rpc(staff2, `rn_set_status($1,'arrived')`, [a])).error).toBe('42501');
    expect((await rpc(staff1, `rn_set_status($1,'arrived')`, [a])).ok.status).toBe('arrived');
    const r = (await rpc(owner, `rn_report('2020-01-01','2020-01-31')`)).ok;
    expect(r.by_status.arrived).toBe(1);
    expect(r.appointments).toBe(1);
  });
  it('is idempotent: migration 0006 can be applied twice', async () => {
    const { readFileSync } = await import('node:fs');
    await c.query(readFileSync(new URL('../../supabase/migrations/0006_rn_arrived.sql', import.meta.url), 'utf8'));
    expect((await c.query(`select count(*)::int n from pg_enum where enumtypid='rn_appt_status'::regtype and enumlabel='arrived'`)).rows[0].n).toBe(1);
  });
});
