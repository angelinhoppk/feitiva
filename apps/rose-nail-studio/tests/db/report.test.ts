import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { clean, connect, tryAs, type Ctx } from '../helpers/db';
import { at, insertAppt, mkCustomer, mkPro, mkService, mkUser, workEveryDay } from '../helpers/fixtures';

let c: pg.Client; let owner: Ctx, staff: Ctx; let A: string, B: string, gel: string, esm: string, ownerId: string;
const report = async (from: string, to: string, pro: string | null = null, ctx = owner) => {
  const r = await tryAs(c, ctx, 'select rn_report($1,$2,$3) r', [from, to, pro]);
  if (r.error) throw r.error; return r.rows[0].r;
};
async function appt(pro: string, svc: string, date: string, hhmm: string, status: string, price: number, name: string, sample = false) {
  const id = await insertAppt(c, { pro, svc, customer: cust, start: await at(c, date, hhmm), price, sample, duration: 30, name });
  if (status !== 'confirmed') await c.query(`update rn_appointments set status=$2 where id=$1`, [id, status]);
  return id;
}
let cust: string;
const pay = (appt: string, kind: string, cents: number, on: string, voided = false) =>
  c.query(`insert into rn_payments (appointment_id, kind, amount_cents, method, received_on, recorded_by, voided_at, void_reason) values ($1,$2,$3,'pix',$4,$5,$6,$7)`,
    [appt, kind, cents, on, ownerId, voided ? new Date() : null, voided ? 'erro' : null]);

beforeAll(async () => {
  c = await connect(); await clean(c);
  ownerId = await mkUser(c, 'owner'); owner = { role: 'authenticated', sub: ownerId }; staff = { role: 'authenticated', sub: await mkUser(c, 'staff') };
  A = await mkPro(c); B = await mkPro(c); gel = await mkService(c, { pros: [A, B] }); esm = await mkService(c, { pros: [A, B] }); cust = await mkCustomer(c);
  await c.query('update rn_studio set is_sample = false');                                   // live mode: sample rows excluded
  // January 2025 (all in the past), pro A
  const a1 = await appt(A, gel, '2025-01-10', '10:00', 'completed', 12000, 'Gel');
  const a2 = await appt(A, gel, '2025-01-11', '10:00', 'completed', 12000, 'Gel');
  await appt(A, esm, '2025-01-12', '10:00', 'no_show', 5000, 'Esmaltação');
  await appt(A, esm, '2025-01-13', '10:00', 'canceled', 5000, 'Esmaltação');
  await appt(A, gel, '2025-01-14', '10:00', 'confirmed', 12000, 'Gel');
  const a6 = await appt(A, esm, '2025-01-31', '23:30', 'completed', 5000, 'Esmaltação');   // 02:30 UTC on 1 Feb
  const a7 = await appt(A, esm, '2025-02-01', '00:30', 'completed', 5000, 'Esmaltação');
  await appt(A, gel, '2025-01-15', '14:00', 'completed', 12000, 'Gel', true);               // sample: excluded in live mode
  await appt(B, gel, '2025-01-20', '10:00', 'completed', 12000, 'Gel');
  await appt(A, esm, '2025-01-05', '23:30', 'completed', 5000, 'Esmaltação');                // Sunday night
  await appt(A, esm, '2025-01-06', '00:15', 'completed', 5000, 'Esmaltação');                // Monday just after midnight
  await pay(a1, 'payment', 12000, '2025-01-10'); await pay(a2, 'payment', 6000, '2025-01-11');
  await pay(a2, 'refund', 1000, '2025-01-12'); await pay(a2, 'payment', 2000, '2025-01-11', true);   // voided: ignored
  await pay(a6, 'payment', 5000, '2025-02-01'); await pay(a7, 'payment', 5000, '2025-02-01');
});
afterAll(async () => { await c.end(); });

describe('rn_report (hand-computed fixture)', () => {
  it('January, pro A: counts, statuses, top services, quoted vs received', async () => {
    const r = await report('2025-01-01', '2025-01-31', A);
    expect(r).toMatchObject({ appointments: 8, cancellations: 1, no_shows: 1, demo_mode: false, timezone: 'America/Sao_Paulo',
      by_status: { pending: 0, confirmed: 1, completed: 5, canceled: 1, no_show: 1 },
      quoted_completed_cents: 39000, received_cents: 17000, payments_cents: 18000, refunds_cents: 1000 });
    expect(r.top_services).toEqual([{ service_name: 'Esmaltação', count: 4 }, { service_name: 'Gel', count: 3 }]);   // canceled excluded
  });
  it('all professionals and a single other professional', async () => {
    expect(await report('2025-01-01', '2025-01-31')).toMatchObject({ appointments: 9, quoted_completed_cents: 51000,
      by_status: { completed: 6 }, top_services: [{ service_name: 'Esmaltação', count: 4 }, { service_name: 'Gel', count: 4 }] });
    expect(await report('2025-01-01', '2025-01-31', B)).toMatchObject({ appointments: 1, received_cents: 0 });
  });
  it('month boundary: 31/01 23:30 local belongs to January (although 1 Feb in UTC), 01/02 00:30 to February', async () => {
    const jan = await report('2025-01-01', '2025-01-31', A), feb = await report('2025-02-01', '2025-02-28', A);
    expect(jan.appointments).toBe(8); expect(feb.appointments).toBe(1);
    expect(feb).toMatchObject({ quoted_completed_cents: 5000, received_cents: 10000 });     // payments by received_on date
  });
  it('range ends are inclusive, local dates', async () => {
    expect(await report('2025-01-31', '2025-01-31', A)).toMatchObject({ appointments: 1, received_cents: 0 });
    expect(await report('2025-02-01', '2025-02-01', A)).toMatchObject({ appointments: 1, received_cents: 10000 });
    expect((await report('2025-01-30', '2025-01-30', A)).appointments).toBe(0);
  });
  it('week boundary: Sunday 23:30 and Monday 00:15 fall in different weeks', async () => {
    expect((await report('2024-12-30', '2025-01-05', A)).appointments).toBe(1);   // Mon..Sun
    expect((await report('2025-01-06', '2025-01-12', A)).appointments).toBe(4);   // 06 00:15, 10, 11, 12
  });
  it('empty range returns zeros and an empty top list', async () => {
    expect(await report('2024-06-01', '2024-06-30')).toMatchObject({ appointments: 0, received_cents: 0, quoted_completed_cents: 0, top_services: [] });
  });
  it('sample rows count only in demo mode', async () => {
    await c.query('update rn_studio set is_sample = true');
    const r = await report('2025-01-01', '2025-01-31', A);
    await c.query('update rn_studio set is_sample = false');
    expect(r).toMatchObject({ appointments: 9, demo_mode: true });
  });
  it('is owner only and validates the range', async () => {
    expect((await tryAs(c, staff, 'select rn_report($1,$2,null)', ['2025-01-01', '2025-01-31'])).error?.code).toBe('42501');
    expect((await tryAs(c, { role: 'anon' }, 'select rn_report($1,$2,null)', ['2025-01-01', '2025-01-31'])).error?.code).toBe('42501');
    expect((await tryAs(c, owner, 'select rn_report($1,$2,null)', ['2025-02-01', '2025-01-01'])).error?.code).toBe('22023');
  });
});
