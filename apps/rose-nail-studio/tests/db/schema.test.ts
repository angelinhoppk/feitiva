import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { clean, connect } from '../helpers/db';
import { at, insertAppt, link, mkCustomer, mkPro, mkService, nextDow } from '../helpers/fixtures';

let c: pg.Client;
let pro: string, svc: string, cust: string, day: string;
beforeAll(async () => { c = await connect(); });
afterAll(async () => { await c.end(); });
beforeEach(async () => {
  await clean(c);
  pro = await mkPro(c); svc = await mkService(c, { pros: [pro] }); cust = await mkCustomer(c);
  day = await nextDow(c, 2);
});
const code = async (p: Promise<unknown>) => p.then(() => 'ok', (e) => e.code ?? e.message);

describe('overlap constraint', () => {
  it('rejects overlap (23P01) and accepts after the first is canceled', async () => {
    const a = await insertAppt(c, { pro, svc, customer: cust, start: await at(c, day, '10:00') });
    expect(await code(insertAppt(c, { pro, svc, customer: cust, start: await at(c, day, '10:30') }))).toBe('23P01');
    await c.query(`update rn_appointments set status='canceled' where id=$1`, [a]);
    expect(await code(insertAppt(c, { pro, svc, customer: cust, start: await at(c, day, '10:30') }))).toBe('ok');
  });
  it('accepts back-to-back and different professionals at the same time', async () => {
    await insertAppt(c, { pro, svc, customer: cust, start: await at(c, day, '10:00') });
    expect(await code(insertAppt(c, { pro, svc, customer: cust, start: await at(c, day, '11:00') }))).toBe('ok');
    const other = await mkPro(c);
    expect(await code(insertAppt(c, { pro: other, svc, customer: cust, start: await at(c, day, '10:00') }))).toBe('ok');
  });
  it('buffers count toward the blocked range', async () => {
    await insertAppt(c, { pro, svc, customer: cust, start: await at(c, day, '10:00'), ba: 15 });
    expect(await code(insertAppt(c, { pro, svc, customer: cust, start: await at(c, day, '11:10') }))).toBe('23P01');
    expect(await code(insertAppt(c, { pro, svc, customer: cust, start: await at(c, day, '11:15') }))).toBe('ok');
  });
  it('completed/no_show/canceled free the slot', async () => {
    const past = await at(c, '2020-01-07', '10:00');
    const a = await insertAppt(c, { pro, svc, customer: cust, start: past });
    await c.query(`update rn_appointments set status='completed' where id=$1`, [a]);
    expect(await code(insertAppt(c, { pro, svc, customer: cust, start: past }))).toBe('ok');
  });
});

describe('status transitions', () => {
  const past = () => at(c, '2020-01-07', '10:00');
  const set = (id: string, s: string) => c.query(`update rn_appointments set status=$2 where id=$1`, [id, s]);
  it('allows pending->confirmed->completed and pending->canceled', async () => {
    const a = await insertAppt(c, { pro, svc, customer: cust, start: await past(), status: 'pending' });
    await set(a, 'confirmed'); await set(a, 'completed');
    const b = await insertAppt(c, { pro, svc, customer: cust, start: await at(c, day, '12:00'), status: 'pending' });
    await set(b, 'canceled');
  });
  it.each([
    ['pending', 'completed'], ['pending', 'no_show'], ['confirmed', 'pending'],
    ['completed', 'canceled'], ['canceled', 'confirmed'], ['no_show', 'completed'],
  ])('rejects %s -> %s', async (from, to) => {
    const a = await insertAppt(c, { pro, svc, customer: cust, start: await past(), status: from === 'completed' || from === 'no_show' ? 'confirmed' : from });
    if (from === 'completed' || from === 'no_show') await set(a, from);
    expect(await code(set(a, to))).toBe('P0001');
  });
  it('completed/no_show only after the start time', async () => {
    const a = await insertAppt(c, { pro, svc, customer: cust, start: await at(c, day, '14:00') });
    expect(await code(set(a, 'completed'))).toBe('P0001');
    expect(await code(set(a, 'no_show'))).toBe('P0001');
  });
  it('reopen needs the rn.reopen switch (set only by the owner RPC)', async () => {
    const a = await insertAppt(c, { pro, svc, customer: cust, start: await past() });
    await set(a, 'canceled');
    expect(await code(set(a, 'confirmed'))).toBe('P0001');
    await c.query('begin'); await c.query(`select set_config('rn.reopen','on',true)`);
    await set(a, 'confirmed'); await c.query('commit');
  });
  it('terminal appointments cannot be moved', async () => {
    const a = await insertAppt(c, { pro, svc, customer: cust, start: await at(c, day, '15:00') });
    await set(a, 'canceled');
    expect(await code(c.query(`update rn_appointments set start_at = start_at + interval '1 hour', end_at = end_at + interval '1 hour' where id=$1`, [a]))).toBe('P0001');
  });
});

describe('snapshot + history + audit', () => {
  it('snapshot columns are immutable', async () => {
    const a = await insertAppt(c, { pro, svc, customer: cust, start: await at(c, day, '10:00') });
    for (const col of ['quoted_price_cents = 1', 'duration_min = 30', `service_name = 'x'`, 'buffer_after_min = 5', 'price_is_from = true'])
      expect(await code(c.query(`update rn_appointments set ${col} where id=$1`, [a])), col).toBe('23514');
  });
  it('end_at must equal start_at + duration', async () => {
    expect(await code(c.query(`insert into rn_appointments (customer_id, professional_id, service_id, service_name, duration_min, buffer_before_min,
      buffer_after_min, quoted_price_cents, price_is_from, start_at, end_at, status, source) values ($1,$2,$3,'x',60,0,0,1,false, now(), now() + interval '30 min','confirmed','dashboard')`, [cust, pro, svc]))).toBe('23514');
  });
  it('writes appointment events automatically', async () => {
    const a = await insertAppt(c, { pro, svc, customer: cust, start: await at(c, day, '10:00') });
    await c.query(`update rn_appointments set start_at = start_at + interval '1 hour', end_at = end_at + interval '1 hour' where id=$1`, [a]);
    await c.query(`update rn_appointments set status='canceled' where id=$1`, [a]);
    const ev = (await c.query('select event from rn_appointment_events where appointment_id=$1 order by id', [a])).rows.map((r) => r.event);
    expect(ev).toEqual(['created', 'rescheduled', 'status_changed']);
  });
  it('audits service edits', async () => {
    await c.query(`update rn_services set price_cents = 9999 where id=$1`, [svc]);
    const r = await c.query(`select diff from rn_audit_log where tbl='rn_services' and action='UPDATE' and row_id=$1`, [svc]);
    expect(r.rows[0].diff.new.price_cents).toBe(9999);
  });
});

describe('helpers', () => {
  it.each([
    ['(11) 98888-7777', '+5511988887777'], ['+55 11 98888-7777', '+5511988887777'], ['11988887777', '+5511988887777'],
    ['(11) 3888-7777', '+551138887777'], ['5511988887777', '+5511988887777'],
    ['98888-7777', null], ['(11) 88888-7777', null], ['+1 415 555 0100', null], ['', null],
  ])('rn_normalize_phone(%s)', async (inp, out) => {
    expect((await c.query('select rn_normalize_phone($1) p', [inp])).rows[0].p).toBe(out);
  });
  it('singleton studio row', async () => {
    expect(await code(c.query(`insert into rn_studio (id, name) values (2, 'x')`))).toBe('23514');
  });
});
