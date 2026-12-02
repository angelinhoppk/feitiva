import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { clean, connect, tryAs, type Ctx } from '../helpers/db';
import { at, avail, book, insertAppt, mkCategory, mkCustomer, mkPro, mkService, mkUser, nextDow, workEveryDay } from '../helpers/fixtures';

let c: pg.Client;
let owner: Ctx, staff1: Ctx, staff2: Ctx, anon: Ctx;
let pro1: string, pro2: string, svc: string, day: string, cust: string;

beforeAll(async () => { c = await connect(); });
afterAll(async () => { await c.end(); });
beforeEach(async () => {
  await clean(c);
  const o = await mkUser(c, 'owner'), s1 = await mkUser(c, 'staff', 'ana'), s2 = await mkUser(c, 'staff', 'bia');
  owner = { role: 'authenticated', sub: o }; staff1 = { role: 'authenticated', sub: s1 }; staff2 = { role: 'authenticated', sub: s2 }; anon = { role: 'anon' };
  pro1 = await mkPro(c, { name: 'Ana', sort: 1, user_id: s1 }); pro2 = await mkPro(c, { name: 'Bia', sort: 2, user_id: s2 });
  svc = await mkService(c, { duration: 60, price: 10000, pros: [pro1, pro2] });
  await workEveryDay(c, pro1); await workEveryDay(c, pro2);
  day = await nextDow(c, 4); cust = await mkCustomer(c);
});
// call an RPC as a role, committing; returns jsonb result or the pg error
const rpc = async (ctx: Ctx, call: string, params: unknown[] = []) => {
  const r = await tryAs(c, ctx, `select ${call} r`, params, { commit: true });
  return r.error ? { error: r.error.code as string, msg: r.error.message } : { ok: r.rows[0].r };
};
const PAST = () => at(c, '2020-01-07', '10:00');
const status = async (id: string) => (await c.query('select status from rn_appointments where id=$1', [id])).rows[0].status;

describe('owner: bookings', () => {
  it('manual booking, overlap conflict message, forced override still blocked by the constraint', async () => {
    const start = await at(c, day, '10:00');
    const ok = await rpc(owner, 'rn_admin_create_booking($1,$2,$3,$4,$5,null,null)', [svc, pro1, start, 'Joana Dias', '(11) 97777-0001']);
    expect(ok.ok).toMatchObject({ status: 'confirmed', professional_name: 'Ana', manage_token: null });
    expect((await c.query('select source, any_professional from rn_appointments')).rows[0]).toEqual({ source: 'dashboard', any_professional: false });
    const clash = await rpc(owner, 'rn_admin_create_booking($1,$2,$3,$4,$5,null,null)', [svc, pro1, await at(c, day, '10:30'), 'Outra Pessoa', '(11) 97777-0002']);
    expect(clash.ok).toMatchObject({ error: 'slot_taken', message: 'Esse horário já está ocupado por Joana Dias (10:00)' });
    const forced = await rpc(owner, 'rn_admin_create_booking($1,$2,$3,$4,$5,null,null,true)', [svc, pro1, await at(c, day, '10:30'), 'Outra Pessoa', '(11) 97777-0002']);
    expect(forced.ok.error).toBe('slot_taken');
    const offHours = await rpc(owner, 'rn_admin_create_booking($1,$2,$3,$4,$5)', [svc, pro1, await at(c, day, '07:00'), 'Cedo Demais', '(11) 97777-0003']);
    expect(offHours.ok.error).toBe('unavailable');
    const forcedOff = await rpc(owner, 'rn_admin_create_booking($1,$2,$3,$4,$5,null,null,true)', [svc, pro1, await at(c, day, '07:00'), 'Cedo Demais', '(11) 97777-0003']);
    expect(forcedOff.ok.status).toBe('confirmed');
    expect((await rpc(owner, 'rn_admin_create_booking($1,$2,$3,$4,$5)', [svc, pro1, start, 'X', '1'])).ok.field).toBe('name');
  });
  it('reschedule, cancel, complete, no-show, reopen with history', async () => {
    const a = await insertAppt(c, { pro: pro1, svc, customer: cust, start: await at(c, day, '10:00') });
    const mv = await rpc(owner, 'rn_reschedule_appointment($1,$2)', [a, await at(c, day, '15:00')]);
    expect(new Date(mv.ok.start_at).getTime()).toBe((await at(c, day, '15:00')).getTime());
    const taken = await insertAppt(c, { pro: pro1, svc, customer: cust, start: await at(c, day, '12:00') });
    expect((await rpc(owner, 'rn_reschedule_appointment($1,$2)', [a, await at(c, day, '12:30')])).ok).toMatchObject({ error: 'slot_taken' });
    expect((await rpc(owner, 'rn_reschedule_appointment($1,$2,$3)', [a, await at(c, day, '16:00'), pro2])).ok.professional_name).toBe('Bia');
    expect((await rpc(owner, `rn_set_status($1,'canceled')`, [a])).ok.status).toBe('canceled');
    const reopened = await rpc(owner, `rn_set_status($1,'confirmed')`, [a]);
    expect(reopened.ok.status).toBe('confirmed');
    await rpc(owner, `rn_set_status($1,'canceled')`, [taken]);
    const past = await insertAppt(c, { pro: pro1, svc, customer: cust, start: await PAST() });
    expect((await rpc(owner, `rn_set_status($1,'completed')`, [past])).ok.status).toBe('completed');
    const past2 = await insertAppt(c, { pro: pro1, svc, customer: cust, start: await at(c, '2020-01-08', '10:00') });
    expect((await rpc(owner, `rn_set_status($1,'no_show')`, [past2])).ok.status).toBe('no_show');
    const ev = (await c.query(`select event, actor_kind from rn_appointment_events where appointment_id=$1 order by id`, [a])).rows;
    expect(ev.map((e) => e.event)).toEqual(['created', 'rescheduled', 'rescheduled', 'professional_changed', 'status_changed', 'status_changed']);
    expect(new Set(ev.slice(1).map((e) => e.actor_kind))).toEqual(new Set(['owner']));
  });
  it('invalid transitions raise; reopen into an occupied slot is refused', async () => {
    const past = await insertAppt(c, { pro: pro1, svc, customer: cust, start: await PAST(), status: 'pending' });
    expect((await rpc(owner, `rn_set_status($1,'completed')`, [past])).error).toBe('P0001');
    await rpc(owner, `rn_set_status($1,'canceled')`, [past]);
    expect((await rpc(owner, `rn_set_status($1,'completed')`, [past])).error).toBe('P0001');
    const fut = await insertAppt(c, { pro: pro1, svc, customer: cust, start: await at(c, day, '10:00') });
    expect((await rpc(owner, `rn_set_status($1,'completed')`, [fut])).error).toBe('P0001');
    await rpc(owner, `rn_set_status($1,'canceled')`, [fut]);
    await insertAppt(c, { pro: pro1, svc, customer: cust, start: await at(c, day, '10:00') });
    expect((await rpc(owner, `rn_set_status($1,'confirmed')`, [fut])).ok.error).toBe('slot_taken');
    expect(await status(fut)).toBe('canceled');
    expect((await rpc(owner, `rn_set_status(gen_random_uuid(),'canceled')`)).ok.error).toBe('not_found');
  });
});

describe('owner: blocks, services, hours, payments', () => {
  it('blocks time: hides slots, reports affected appointments, unblocks', async () => {
    await insertAppt(c, { pro: pro1, svc, customer: cust, start: await at(c, day, '10:00') });
    const b = await rpc(owner, `rn_block_time($1,$2,$3,'Curso','block')`, [pro1, await at(c, day, '09:00'), await at(c, day, '12:00')]);
    expect(b.ok.affected_appointments).toBe(1);
    expect((await avail(c, svc, pro1, day)).some((s) => s.hhmm === '11:00')).toBe(false);
    expect((await rpc(owner, 'rn_unblock_time($1)', [b.ok.id])).ok.ok).toBe(true);
    expect((await avail(c, svc, pro1, day)).some((s) => s.hhmm === '11:00')).toBe(true);
    expect((await rpc(owner, `rn_block_time($1,$2,$3)`, [pro1, await at(c, day, '12:00'), await at(c, day, '11:00')])).error).toBe('22023');
  });
  it('creates, edits, reorders and archives services; edits keep appointment snapshots and payment totals (#7)', async () => {
    const cat = await mkCategory(c, 'Gel');
    const created = await rpc(owner, `rn_upsert_service(null, $1::jsonb, $2)`, [JSON.stringify({ category_id: cat, name: 'Alongamento', duration_min: 90, price_cents: 15000, price_is_from: true }), [pro1]]);
    const id = created.ok.id;
    expect((await c.query('select name, duration_min, price_is_from from rn_services where id=$1', [id])).rows[0]).toEqual({ name: 'Alongamento', duration_min: 90, price_is_from: true });
    const r = await book(c, { svc: id, pro: pro1, start: await at(c, day, '10:00') });
    expect(r).toMatchObject({ quoted_price_cents: 15000, price_is_from: true });
    const appt = (await c.query('select id from rn_appointments')).rows[0].id;
    await rpc(owner, `rn_record_payment($1,'payment',15000,'pix',current_date)`, [appt]);
    const edit = await rpc(owner, `rn_upsert_service($1, $2::jsonb)`, [id, JSON.stringify({ price_cents: 20000, duration_min: 120, price_is_from: false })]);
    expect(edit.ok.future_appointments_keeping_snapshot).toBe(1);
    expect((await c.query('select quoted_price_cents, duration_min, price_is_from, end_at - start_at d from rn_appointments')).rows[0])
      .toMatchObject({ quoted_price_cents: 15000, duration_min: 90, price_is_from: true, d: { hours: 1, minutes: 30 } });
    expect((await c.query('select sum(amount_cents)::int s from rn_payments')).rows[0].s).toBe(15000);
    // availability for NEW bookings uses the new duration; edited appointment blocks its original 90 minutes
    const last = (await avail(c, id, pro1, day)).at(-1)!.hhmm; expect(last).toBe('16:00');
    expect((await book(c, { svc: id, pro: pro1, start: await at(c, day, '11:00') })).error).toBe('slot_taken');
    // reorder + archive
    expect(await rpc(owner, 'rn_reorder_services($1)', [[id, svc]])).toEqual({ ok: 2 });
    expect((await c.query('select id from rn_services order by sort')).rows.map((x) => x.id)).toEqual([id, svc]);
    expect((await rpc(owner, 'rn_archive_service($1)', [id])).ok.future_appointments_unchanged).toBe(1);
    expect((await avail(c, id, pro1, day))).toEqual([]);
    expect((await rpc(owner, 'rn_get_booking_by_token($1)', [r.manage_token])).ok.service_name).toBe('Alongamento');
    expect((await rpc(owner, 'rn_archive_service($1,false)', [id])).ok.ok).toBe(true);
    expect((await rpc(owner, 'rn_upsert_service($1,$2::jsonb)', [id, JSON.stringify({ duration_min: 0 })])).error).toBe('23514');
  });
  it('rewrites weekly hours and reports future appointments that no longer fit', async () => {
    await insertAppt(c, { pro: pro1, svc, customer: cust, start: await at(c, day, '16:30') });
    const rows = JSON.stringify([0, 1, 2, 3, 4, 5, 6].map((d) => ({ weekday: d, starts: '09:00', ends: '15:00' })));
    expect((await rpc(owner, 'rn_set_work_rules($1,$2::jsonb)', [pro1, rows])).ok).toEqual({ rules: 7, affected_future_appointments: 1 });
    expect((await avail(c, svc, pro1, day)).at(-1)!.hhmm).toBe('14:00');
    const withBreak = JSON.stringify([{ weekday: 0, starts: '09:00', ends: '18:00' }, { weekday: 0, starts: '12:00', ends: '13:00', kind: 'break' }]);
    expect((await rpc(owner, 'rn_set_work_rules($1,$2::jsonb)', [pro1, withBreak])).ok.rules).toBe(2);
  });
  it('records payments/refunds, forbids over-refund, voids with reason, keeps audit', async () => {
    const a = await insertAppt(c, { pro: pro1, svc, customer: cust, start: await PAST(), price: 10000 });
    const p = await rpc(owner, `rn_record_payment($1,'payment',6000,'pix',date '2020-01-07','sinal')`, [a]);
    expect(p.ok.net_received_cents).toBe(6000);
    expect((await rpc(owner, `rn_record_payment($1,'refund',7000,'pix',date '2020-01-08')`, [a])).ok.error).toBe('refund_exceeds');
    expect((await rpc(owner, `rn_record_payment($1,'refund',1000,'pix',date '2020-01-08')`, [a])).ok.net_received_cents).toBe(5000);
    expect((await rpc(owner, `rn_record_payment($1,'payment',0,'pix',current_date)`, [a])).ok.error).toBe('validation');
    expect((await rpc(owner, 'rn_void_payment($1,$2)', [p.ok.id, 'ok'])).ok.error).toBe('validation');
    expect((await rpc(owner, 'rn_void_payment($1,$2)', [p.ok.id, 'lançado errado'])).ok.error).toBe('refund_exceeds');
    const row = (await c.query(`select id from rn_payments where kind='refund'`)).rows[0].id;
    await rpc(owner, 'rn_void_payment($1,$2)', [row, 'estorno lançado errado']);
    expect((await rpc(owner, 'rn_void_payment($1,$2)', [p.ok.id, 'lançado errado'])).ok).toMatchObject({ ok: true, net_received_cents: 0 });
    expect((await rpc(owner, 'rn_void_payment($1,$2)', [p.ok.id, 'de novo'])).ok.error).toBe('already_voided');
    expect((await c.query(`select count(*)::int n from rn_payments where voided_at is not null`)).rows[0].n).toBe(2);
    expect((await c.query(`select count(*)::int n from rn_audit_log where tbl='rn_payments'`)).rows[0].n).toBe(4);
  });
});

describe('staff scope (own professional only), via direct RPC calls', () => {
  let mine: string, theirs: string;
  beforeEach(async () => {
    mine = await insertAppt(c, { pro: pro1, svc, customer: cust, start: await at(c, day, '10:00') });
    theirs = await insertAppt(c, { pro: pro2, svc, customer: cust, start: await at(c, day, '10:00') });
  });
  it('allowed: book, reschedule, set status and block own time', async () => {
    expect((await rpc(staff1, 'rn_admin_create_booking($1,$2,$3,$4,$5)', [svc, pro1, await at(c, day, '14:00'), 'Cliente Nova', '(11) 96666-0001'])).ok.status).toBe('confirmed');
    expect((await rpc(staff1, 'rn_reschedule_appointment($1,$2)', [mine, await at(c, day, '12:00')])).ok.status).toBe('confirmed');
    expect((await rpc(staff1, `rn_block_time($1,$2,$3,'almoço')`, [pro1, await at(c, day, '16:00'), await at(c, day, '17:00')])).ok.id).toBeTruthy();
    expect((await rpc(staff1, `rn_set_status($1,'canceled')`, [mine])).ok.status).toBe('canceled');
    expect((await c.query(`select actor_kind from rn_appointment_events where appointment_id=$1 order by id desc limit 1`, [mine])).rows[0].actor_kind).toBe('staff');
  });
  it('denied with 42501: other professionals appointments, force, pro change, reopen', async () => {
    const calls: [string, string, unknown[]][] = [
      ['set status others', `rn_set_status($1,'canceled')`, [theirs]],
      ['reschedule others', 'rn_reschedule_appointment($1,$2)', [theirs, await at(c, day, '13:00')]],
      ['unknown appointment', `rn_set_status(gen_random_uuid(),'canceled')`, []],
      ['book for others', 'rn_admin_create_booking($1,$2,$3,$4,$5)', [svc, pro2, await at(c, day, '14:00'), 'Cliente Nova', '(11) 96666-0001']],
      ['force booking', 'rn_admin_create_booking($1,$2,$3,$4,$5,null,null,true)', [svc, pro1, await at(c, day, '07:00'), 'Cliente Nova', '(11) 96666-0001']],
      ['move to other pro', 'rn_reschedule_appointment($1,$2,$3)', [mine, await at(c, day, '13:00'), pro2]],
      ['force reschedule', 'rn_reschedule_appointment($1,$2,null,true)', [mine, await at(c, day, '13:00')]],
      ['block others', `rn_block_time($1,$2,$3)`, [pro2, await at(c, day, '16:00'), await at(c, day, '17:00')]],
      ['studio-wide block', `rn_block_time(null,$1,$2)`, [await at(c, day, '16:00'), await at(c, day, '17:00')]],
      ['own time_off', `rn_block_time($1,$2,$3,null,'time_off')`, [pro1, await at(c, day, '16:00'), await at(c, day, '17:00')]],
      ['own holiday', `rn_block_time($1,$2,$3,null,'holiday')`, [pro1, await at(c, day, '16:00'), await at(c, day, '17:00')]],
      ['payment', `rn_record_payment($1,'payment',100,'pix',current_date)`, [mine]],
      ['void', 'rn_void_payment(gen_random_uuid(), $1)', ['qualquer motivo']],
      ['upsert service', `rn_upsert_service($1, '{"price_cents": 1}'::jsonb)`, [svc]],
      ['category', `rn_upsert_category(null,'x')`, []], ['reorder', 'rn_reorder_services($1)', [[svc]]],
      ['archive', 'rn_archive_service($1)', [svc]], ['work rules', `rn_set_work_rules($1,'[]'::jsonb)`, [pro1]],
      ['report', 'rn_report(current_date, current_date)', []],
    ];
    for (const [name, call, p] of calls) expect((await rpc(staff1, call, p)).error, name).toBe('42501');
    expect(await status(theirs)).toBe('confirmed');
  });
  it('cannot reopen a canceled appointment (owner only)', async () => {
    await rpc(staff1, `rn_set_status($1,'canceled')`, [mine]);
    expect((await rpc(staff1, `rn_set_status($1,'confirmed')`, [mine])).error).toBe('42501');
  });
  it('cannot delete other professionals blocks via unblock', async () => {
    const b = await rpc(owner, `rn_block_time($1,$2,$3)`, [pro2, await at(c, day, '16:00'), await at(c, day, '17:00')]);
    expect((await rpc(staff1, 'rn_unblock_time($1)', [b.ok.id])).error).toBe('42501');
    expect((await rpc(staff2, 'rn_unblock_time($1)', [b.ok.id])).ok.ok).toBe(true);
  });
});

describe('anon and strangers cannot call admin RPCs', () => {
  it('permission denied / 42501', async () => {
    const calls = [`rn_admin_create_booking(gen_random_uuid(), gen_random_uuid(), now(), 'Nome Ok', '11977770000')`,
      `rn_set_status(gen_random_uuid(),'canceled')`, `rn_record_payment(gen_random_uuid(),'payment',1,'pix',current_date)`,
      `rn_upsert_service(null,'{}'::jsonb)`, 'rn_report(current_date, current_date)', `rn_block_time(null, now(), now() + interval '1 hour')`];
    const stranger = { role: 'authenticated' as const, sub: '00000000-0000-0000-0000-000000000099' };
    for (const call of calls) {
      expect((await rpc(anon, call)).error, call).toBe('42501');
      expect((await rpc(stranger, call)).error, call + ' stranger').toBe('42501');
    }
    expect((await tryAs(c, anon, 'select rn_require_owner()')).error?.code).toBe('42501');
  });
});
