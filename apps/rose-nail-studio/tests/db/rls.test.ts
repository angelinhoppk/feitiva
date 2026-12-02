import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { clean, connect, tryAs, type Ctx } from '../helpers/db';
import { at, insertAppt, mkCustomer, mkPro, mkService, mkUser, nextDow } from '../helpers/fixtures';

let c: pg.Client;
let owner: Ctx, staff1: Ctx, staff2: Ctx, stranger: Ctx, anon: Ctx;
let pro1: string, pro2: string, svc: string, cust1: string, cust2: string, a1: string, a2: string, exc2: string;

beforeAll(async () => {
  c = await connect();
  await clean(c);
  const o = await mkUser(c, 'owner'), s1 = await mkUser(c, 'staff', 'ana'), s2 = await mkUser(c, 'staff', 'bia');
  const x = randomUUID();                                     // authenticated user of ANOTHER demo: no rn_members row
  await c.query('insert into auth.users (id, email) values ($1, $2)', [x, 'outro@demo.test']);
  owner = { role: 'authenticated', sub: o }; staff1 = { role: 'authenticated', sub: s1 };
  staff2 = { role: 'authenticated', sub: s2 }; stranger = { role: 'authenticated', sub: x }; anon = { role: 'anon' };
  pro1 = await mkPro(c, { user_id: s1 }); pro2 = await mkPro(c, { user_id: s2 });
  svc = await mkService(c, { pros: [pro1, pro2] });
  cust1 = await mkCustomer(c, '+5511988880001', 'Cliente Um'); cust2 = await mkCustomer(c, '+5511988880002', 'Cliente Dois');
  const day = await nextDow(c, 3);
  a1 = await insertAppt(c, { pro: pro1, svc, customer: cust1, start: await at(c, day, '10:00') });
  a2 = await insertAppt(c, { pro: pro2, svc, customer: cust2, start: await at(c, day, '10:00') });
  await c.query(`insert into rn_payments (appointment_id, kind, amount_cents, method, received_on, recorded_by) values ($1,'payment',8000,'pix',current_date,$2)`, [a1, o]);
  exc2 = (await c.query(`insert into rn_schedule_exceptions (professional_id, kind, period) values ($1,'block', tstzrange(now() + interval '3 days', now() + interval '3 days 1 hour')) returning id`, [pro2])).rows[0].id;
  await c.query(`insert into rn_gallery_items (storage_path, alt, width, height) values ('x.webp','Foto de exemplo', 100, 100)`);
  await c.query(`insert into storage.buckets (id, name) values ('outro','outro') on conflict do nothing`);
});
afterAll(async () => { await c.end(); });

const rnTables = ['rn_studio','rn_studio_hours','rn_members','rn_professionals','rn_service_categories','rn_services','rn_professional_services',
  'rn_work_rules','rn_schedule_exceptions','rn_customers','rn_appointments','rn_appointment_events','rn_gallery_items','rn_payments',
  'rn_booking_attempts','rn_audit_log','rn_idempotency_results'];
const count = async (ctx: Ctx, t: string) => { const r = await tryAs(c, ctx, `select count(*)::int n from ${t}`); return r.error ? `ERR:${r.error.code}` : r.rows[0].n; };

describe('anon', () => {
  it.each(rnTables)('cannot read %s', async (t) => { expect(await count(anon, t)).toBe('ERR:42501'); });
  it('cannot write anything', async () => {
    for (const q of [`insert into rn_services (category_id, name, duration_min, price_cents) values (gen_random_uuid(),'x',30,1)`,
      `update rn_studio set name='hack'`, `delete from rn_appointments`, `insert into rn_customers (name, phone_e164) values ('Zé Zé','+5511988880009')`])
      expect((await tryAs(c, anon, q)).error?.code ?? 'none').toBe('42501');
  });
  it('cannot call role helpers', async () => { expect((await tryAs(c, anon, 'select rn_is_owner()')).error?.code).toBe('42501'); });
  it('cannot touch the rn-gallery bucket objects', async () => {
    expect((await tryAs(c, anon, `insert into storage.objects (bucket_id, name) values ('rn-gallery','a.webp')`)).error?.code).toBe('42501');
  });
});

describe('authenticated user without rn_members row (other demo)', () => {
  it.each(rnTables.filter((t) => t !== 'rn_idempotency_results'))('sees zero rows of %s', async (t) => { expect(await count(stranger, t)).toBe(0); });
  it('cannot write', async () => {
    expect((await tryAs(c, stranger, `insert into rn_service_categories (name) values ('x')`)).error?.code).toBe('42501');
    expect((await tryAs(c, stranger, `update rn_studio set name='hack'`)).rowCount).toBe(0);
    expect((await tryAs(c, stranger, `insert into rn_members (user_id, role, display_name) values ($1,'owner','x')`, [stranger.sub])).error?.code).toBe('42501');
  });
});

describe('staff (own professional only)', () => {
  it('reads only its own appointments, customers and history', async () => {
    expect((await tryAs(c, staff1, 'select id from rn_appointments')).rows.map((r) => r.id)).toEqual([a1]);
    expect((await tryAs(c, staff1, 'select id from rn_customers')).rows.map((r) => r.id)).toEqual([cust1]);
    expect((await tryAs(c, staff1, 'select distinct appointment_id from rn_appointment_events')).rows.map((r) => r.appointment_id)).toEqual([a1]);
    expect((await tryAs(c, staff1, 'select id from rn_appointments where id=$1', [a2])).rowCount).toBe(0);
  });
  it('sees only its own member row; cannot promote itself', async () => {
    expect((await tryAs(c, staff1, 'select user_id from rn_members')).rows.map((r) => r.user_id)).toEqual([staff1.sub]);
    expect((await tryAs(c, staff1, `update rn_members set role='owner' where user_id=$1`, [staff1.sub])).rowCount).toBe(0);
    expect((await tryAs(c, staff1, `insert into rn_members (user_id, role, display_name) values (gen_random_uuid(),'owner','x')`)).error?.code).toBe('42501');
  });
  it('has no finance, audit or abuse-log access', async () => {
    expect(await count(staff1, 'rn_payments')).toBe(0);
    expect(await count(staff1, 'rn_audit_log')).toBe(0);
    expect(await count(staff1, 'rn_booking_attempts')).toBe(0);
    expect(await count(staff1, 'rn_idempotency_results')).toBe('ERR:42501');
    expect((await tryAs(c, staff1, `insert into rn_payments (appointment_id, kind, amount_cents, method, received_on, recorded_by) values ($1,'payment',1,'pix',current_date,$2)`, [a1, staff1.sub])).error?.code).toBe('42501');
  });
  it('reads the catalog but cannot change services, team, hours, studio or gallery', async () => {
    expect(await count(staff1, 'rn_services')).toBeGreaterThan(0);
    for (const q of [`update rn_services set price_cents = 1`, `update rn_professionals set name='x'`, `update rn_studio set name='x'`,
      `update rn_work_rules set ends='23:00'`, `update rn_studio_hours set closes='23:00'`, `update rn_gallery_items set visible = true`,
      `delete from rn_services`, `delete from rn_gallery_items`])
      expect((await tryAs(c, staff1, q)).rowCount, q).toBe(0);
    expect((await tryAs(c, staff1, `insert into rn_services (category_id, name, duration_min, price_cents) select id,'x',30,1 from rn_service_categories limit 1`)).error?.code).toBe('42501');
    expect((await tryAs(c, staff1, `insert into rn_gallery_items (storage_path, alt, width, height) values ('y','alt texto',1,1)`)).error?.code).toBe('42501');
  });
  it('cannot write appointments directly (RPC only)', async () => {
    expect((await tryAs(c, staff1, `update rn_appointments set status='canceled' where id=$1`, [a1])).error?.code).toBe('42501');
    expect((await tryAs(c, staff1, `delete from rn_appointments where id=$1`, [a1])).error?.code).toBe('42501');
  });
  it('edits notes of own customers only, nothing else', async () => {
    expect((await tryAs(c, staff1, `update rn_customers set notes='prefere cor nude' where id=$1`, [cust1])).rowCount).toBe(1);
    expect((await tryAs(c, staff1, `update rn_customers set notes='x' where id=$1`, [cust2])).rowCount).toBe(0);
    expect((await tryAs(c, staff1, `update rn_customers set name='Outro Nome' where id=$1`, [cust1])).error?.code).toBe('42501');
    expect((await tryAs(c, staff1, `update rn_customers set phone_e164='+5511988889999' where id=$1`, [cust1])).error?.code).toBe('42501');
    expect((await tryAs(c, staff1, `insert into rn_customers (name, phone_e164) values ('Novo Cliente','+5511988880077')`)).error?.code).toBe('42501');
  });
  it('can block its own time (block only), not others and not other kinds', async () => {
    const ins = (pro: string, kind: string) => tryAs(c, staff1, `insert into rn_schedule_exceptions (professional_id, kind, period) values ($1,$2, tstzrange(now() + interval '5 days', now() + interval '5 days 1 hour'))`, [pro, kind]);
    expect((await ins(pro1, 'block')).error).toBeUndefined();
    expect((await ins(pro2, 'block')).error?.code).toBe('42501');
    expect((await ins(pro1, 'time_off')).error?.code).toBe('42501');
    expect((await ins(pro1, 'holiday')).error?.code).toBe('42501');
    expect((await tryAs(c, staff1, `delete from rn_schedule_exceptions where id=$1`, [exc2])).rowCount).toBe(0);
  });
  it('storage: cannot write the rn-gallery bucket', async () => {
    expect((await tryAs(c, staff1, `insert into storage.objects (bucket_id, name) values ('rn-gallery','s.webp')`)).error?.code).toBe('42501');
  });
});

describe('owner', () => {
  it('reads every rn_ table the policies allow', async () => {
    expect((await tryAs(c, owner, 'select id from rn_appointments')).rowCount).toBe(2);
    expect((await tryAs(c, owner, 'select id from rn_customers')).rowCount).toBe(2);
    expect(await count(owner, 'rn_payments')).toBe(1);
    expect(await count(owner, 'rn_audit_log')).toBeGreaterThan(0);
    expect(await count(owner, 'rn_members')).toBe(3);
    expect(await count(owner, 'rn_idempotency_results')).toBe('ERR:42501');       // tokens: nobody
  });
  it('edits services, studio, gallery and customers', async () => {
    expect((await tryAs(c, owner, `update rn_services set price_cents = 9000`)).rowCount).toBe(1);
    expect((await tryAs(c, owner, `update rn_studio set name='Novo nome'`)).rowCount).toBe(1);
    expect((await tryAs(c, owner, `update rn_gallery_items set visible = true`)).rowCount).toBe(1);
    expect((await tryAs(c, owner, `update rn_customers set name='Cliente Renomeada' where id=$1`, [cust1])).rowCount).toBe(1);
  });
  it('still cannot write appointments or payments directly (RPC keeps invariants)', async () => {
    expect((await tryAs(c, owner, `update rn_appointments set status='canceled' where id=$1`, [a1])).error?.code).toBe('42501');
    expect((await tryAs(c, owner, `insert into rn_payments (appointment_id, kind, amount_cents, method, received_on, recorded_by) values ($1,'payment',1,'pix',current_date,$2)`, [a1, owner.sub])).error?.code).toBe('42501');
  });
  it('storage: writes rn-gallery only', async () => {
    expect((await tryAs(c, owner, `insert into storage.objects (bucket_id, name) values ('rn-gallery','o.webp')`)).error).toBeUndefined();
    expect((await tryAs(c, owner, `insert into storage.objects (bucket_id, name) values ('outro','o.webp')`)).error?.code).toBe('42501');
  });
});

describe('inactive member loses access', () => {
  it('deactivated staff sees nothing', async () => {
    await c.query(`update rn_members set active=false where user_id=$1`, [staff1.sub]);
    expect(await count(staff1, 'rn_appointments')).toBe(0);
    await c.query(`update rn_members set active=true where user_id=$1`, [staff1.sub]);
  });
});
