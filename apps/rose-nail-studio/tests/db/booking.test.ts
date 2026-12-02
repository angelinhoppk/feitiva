import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { as, clean, connect, TZ } from '../helpers/db';
import { addRule, at, avail, book, insertAppt, mkCustomer, mkPro, mkService, nextDow, newKey, setStudioHours, uniquePhone, workEveryDay } from '../helpers/fixtures';

let c: pg.Client; let A: string, B: string, svc: string, day: string;
beforeAll(async () => { c = await connect(); });
afterAll(async () => { await c.end(); });
beforeEach(async () => {
  await clean(c);
  A = await mkPro(c, { name: 'Ana', sort: 1 }); B = await mkPro(c, { name: 'Bia', sort: 2 });
  svc = await mkService(c, { duration: 60, price: 12000, from: true, name: 'Gel', pros: [A, B] });
  await workEveryDay(c, A); await workEveryDay(c, B);
  day = await nextDow(c, 2);
});
const n = async (sql: string, p: unknown[] = []) => (await c.query(sql, p)).rows[0].n as number;

describe('create booking', () => {
  it('persists a confirmed booking with snapshot, hashed token and customer event', async () => {
    const start = await at(c, day, '10:00');
    const r = await book(c, { svc, pro: A, start, name: 'Maria Souza', phone: '(11) 98888-1111' });
    expect(r).toMatchObject({ status: 'confirmed', professional_name: 'Ana', service_name: 'Gel', quoted_price_cents: 12000, price_is_from: true, replay: false });
    expect(r.manage_token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const row = (await c.query('select * from rn_appointments where id=$1', [r.appointment_id])).rows[0];
    expect(row).toMatchObject({ status: 'confirmed', source: 'public', is_sample: false, any_professional: false, duration_min: 60 });
    expect(row.manage_token_hash.toString('hex')).not.toContain(r.manage_token);
    expect((await c.query('select phone_e164, is_sample from rn_customers')).rows).toEqual([{ phone_e164: '+5511988881111', is_sample: false }]);
    const ev = (await c.query('select event, actor_kind from rn_appointment_events where appointment_id=$1', [r.appointment_id])).rows;
    expect(ev).toEqual([{ event: 'created', actor_kind: 'customer' }]);
  });
  it('manual approval mode creates a pending request', async () => {
    await c.query(`update rn_studio set approval_mode='manual'`);
    expect((await book(c, { svc, pro: A, start: await at(c, day, '10:00') })).status).toBe('pending');
  });
  it('works for anon through the RPC while tables stay closed', async () => {
    const r = await as(c, { role: 'anon' }, async (x) => (await x.query(`select rn_create_booking($1,$2,null,$3,'Ana Lima',$4,null,null,null) r`, [newKey(), svc, await at(c, day, '11:00'), uniquePhone()])).rows[0].r, { commit: true });
    expect(r.status).toBe('confirmed');
  });
  it('rejects bad input without creating rows', async () => {
    const start = await at(c, day, '10:00');
    expect((await book(c, { svc, pro: A, start, phone: '123' })).field).toBe('phone');
    expect((await book(c, { svc, pro: A, start, name: 'A' })).field).toBe('name');
    expect((await book(c, { svc, pro: A, start, email: 'nao-e-email' })).field).toBe('email');
    expect((await book(c, { svc, pro: A, start, note: 'x'.repeat(501) })).field).toBe('note');
    expect((await book(c, { svc, pro: A, start, honeypot: 'http://spam' })).error).toBe('rejected');
    expect((await book(c, { svc: randomUUID(), pro: A, start })).error).toBe('service_unavailable');
    await c.query(`delete from rn_professional_services where professional_id=$1`, [B]);
    expect((await book(c, { svc, pro: B, start })).error).toBe('professional_unavailable');
    expect(await n('select count(*)::int n from rn_appointments')).toBe(0);
    expect(await n('select count(*)::int n from rn_customers')).toBe(0);
  });
  it('enforces lead time, horizon, grid alignment and working hours', async () => {
    const soon = new Date(Date.now() + 30 * 60000);
    expect((await book(c, { svc, pro: A, start: soon })).error).toMatch(/too_soon|invalid_slot/);
    expect((await book(c, { svc, pro: A, start: await at(c, day, '10:07') })).error).toBe('invalid_slot');
    expect((await book(c, { svc, pro: A, start: await at(c, await nextDow(c, 2, 90), '10:00') })).error).toBe('too_far');
    const off = await book(c, { svc, pro: A, start: await at(c, day, '06:00') });
    expect(off.error).toBe('slot_taken');                                    // outside work hours -> same response, with alternatives
    expect(off.alternatives.length).toBeGreaterThan(0);
  });
  it('failed (slot_taken) attempt leaves no customer behind', async () => {
    await book(c, { svc, pro: A, start: await at(c, day, '10:00') });
    const before = await n('select count(*)::int n from rn_customers');
    await book(c, { svc, pro: A, start: await at(c, day, '10:30'), phone: uniquePhone() });
    expect(await n('select count(*)::int n from rn_customers')).toBe(before);
  });
});

describe('idempotency', () => {
  it('same key twice -> same appointment, same token, one row', async () => {
    const key = newKey(), start = await at(c, day, '10:00'), phone = uniquePhone();
    const a = await book(c, { key, svc, pro: A, start, phone });
    const b = await book(c, { key, svc, pro: A, start, phone });
    expect(b.appointment_id).toBe(a.appointment_id); expect(b.manage_token).toBe(a.manage_token);
    expect(a.replay).toBe(false); expect(b.replay).toBe(true);
    expect(await n('select count(*)::int n from rn_appointments')).toBe(1);
    expect(await n('select count(*)::int n from rn_appointment_events')).toBe(1);
  });
  it('retry still returns the booking after the slot would otherwise be taken (own row)', async () => {
    const key = newKey(), start = await at(c, day, '10:00'), phone = uniquePhone();
    const a = await book(c, { key, svc, pro: A, start, phone });
    await book(c, { svc, pro: A, start: await at(c, day, '10:00') });          // someone else loses
    expect((await book(c, { key, svc, pro: A, start, phone })).appointment_id).toBe(a.appointment_id);
  });
  it('same key for another slot is refused', async () => {
    const key = newKey();
    await book(c, { key, svc, pro: A, start: await at(c, day, '10:00') });
    expect((await book(c, { key, svc, pro: A, start: await at(c, day, '12:00') })).error).toBe('idempotency_conflict');
  });
  it('two identical retries racing in parallel create exactly one row and both get the same token', async () => {
    for (let i = 0; i < 5; i++) {
      const [c1, c2] = await Promise.all([connect(), connect()]);
      const key = newKey(), start = await at(c, day, `${10 + i}:00`), phone = uniquePhone();
      const [r1, r2] = await Promise.all([book(c1, { key, svc, pro: A, start, phone }), book(c2, { key, svc, pro: A, start, phone })]);
      await Promise.all([c1.end(), c2.end()]);
      expect(r1.appointment_id).toBe(r2.appointment_id); expect(r1.manage_token).toBe(r2.manage_token);
      expect(r1.error ?? r2.error).toBeUndefined();
      expect(await n('select count(*)::int n from rn_appointments where idempotency_key=$1', [key])).toBe(1);
    }
  });
  it('purges stored tokens older than 24h on the next booking', async () => {
    const a = await book(c, { svc, pro: A, start: await at(c, day, '10:00') });
    await c.query(`update rn_idempotency_results set created_at = now() - interval '25 hours'`);
    await book(c, { svc, pro: A, start: await at(c, day, '12:00') });
    expect(await n('select count(*)::int n from rn_idempotency_results where appointment_id=$1', [a.appointment_id])).toBe(0);
  });
});

describe('concurrency', () => {
  it('10 rounds: two parallel connections, same slot + professional -> exactly one wins, loser gets slot_taken + alternatives', async () => {
    const [c1, c2] = await Promise.all([connect(), connect()]);
    const s30 = await mkService(c, { duration: 30, pros: [A] });
    try {
      for (let i = 0; i < 10; i++) {
        const start = await at(c, day, `${String(9 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
        const [r1, r2] = await Promise.all([book(c1, { svc: s30, pro: A, start, name: 'Cliente Um' }), book(c2, { svc: s30, pro: A, start, name: 'Cliente Dois' })]);
        const ok = [r1, r2].filter((r) => !r.error), lost = [r1, r2].filter((r) => r.error);
        expect(ok).toHaveLength(1); expect(lost).toHaveLength(1);
        expect(lost[0].error).toBe('slot_taken');
        expect(lost[0].alternatives.length).toBeGreaterThan(0);
        expect(lost[0].alternatives.every((a: any) => new Date(a.start).getTime() !== start.getTime())).toBe(true);
      }
    } finally { await Promise.all([c1.end(), c2.end()]); }
    expect(await n('select count(*)::int n from rn_appointments')).toBe(10);
    expect(await n(`select count(*)::int n from rn_appointments a join rn_appointments b on a.professional_id=b.professional_id and a.id<b.id and a.block_range && b.block_range`)).toBe(0);
  });
  it('any-professional: 3 callers, 2 professionals -> 2 succeed on different pros, 1 conflicts', async () => {
    const cs = await Promise.all([connect(), connect(), connect()]);
    try {
      const start = await at(c, day, '14:00');
      const rs = await Promise.all(cs.map((x, i) => book(x, { svc, pro: null, start, name: `Cliente ${i}` })));
      expect(rs.filter((r) => !r.error)).toHaveLength(2);
      expect(rs.filter((r) => r.error === 'slot_taken')).toHaveLength(1);
      const pros = (await c.query('select professional_id, any_professional from rn_appointments')).rows;
      expect(new Set(pros.map((p) => p.professional_id)).size).toBe(2);
      expect(pros.every((p) => p.any_professional)).toBe(true);
    } finally { await Promise.all(cs.map((x) => x.end())); }
  });
});

describe('"Qualquer profissional" rule: fewest booked minutes that day, then sort, then id', () => {
  it('tie -> lowest sort; then the less loaded professional', async () => {
    const r1 = await book(c, { svc, pro: null, start: await at(c, day, '10:00') });
    expect(r1.professional_name).toBe('Ana');                                       // tie -> sort 1
    const r2 = await book(c, { svc, pro: null, start: await at(c, day, '12:00') });
    expect(r2.professional_name).toBe('Bia');                                       // Ana has 60 min booked, Bia 0
    const r3 = await book(c, { svc, pro: null, start: await at(c, day, '15:00') });
    expect(r3.professional_name).toBe('Ana');                                       // 60 vs 60 -> sort again
  });
  it('skips the less loaded professional when she is not free for the slot', async () => {
    await c.query(`insert into rn_schedule_exceptions (professional_id, kind, period) values ($1,'block', tstzrange($2,$3))`, [B, await at(c, day, '16:00'), await at(c, day, '17:00')]);
    await book(c, { svc, pro: A, start: await at(c, day, '10:00') });
    expect((await book(c, { svc, pro: null, start: await at(c, day, '16:00') })).professional_name).toBe('Ana');
  });
  it('never offers an unavailable pro (inactive / blocked) for any-pro', async () => {
    await c.query(`update rn_professionals set active=false where id=$1`, [A]);
    expect((await book(c, { svc, pro: null, start: await at(c, day, '10:00') })).professional_name).toBe('Bia');
    expect((await book(c, { svc, pro: A, start: await at(c, day, '11:00') })).error).toBe('professional_unavailable');
  });
});

describe('rate limit', () => {
  it('6th attempt from the same phone within an hour is rate limited (failed attempts count too)', async () => {
    const phone = uniquePhone(); const rs: any[] = [];
    for (let i = 0; i < 6; i++) rs.push(await book(c, { svc, pro: A, start: await at(c, day, `${9 + i}:00`), phone }));
    expect(rs.slice(0, 5).every((r) => !r.error)).toBe(true);
    expect(rs[5].error).toBe('rate_limited');
    expect(await n('select count(*)::int n from rn_appointments')).toBe(5);
  });
  it('is per phone: another number still books; attempts store only a hash', async () => {
    expect((await book(c, { svc, pro: A, start: await at(c, day, '09:00') })).error).toBeUndefined();
    const a = (await c.query('select phone_hash from rn_booking_attempts')).rows[0];
    expect(a.phone_hash).toHaveLength(32);
  });
  it('limits attempts per service and day globally', async () => {
    for (let i = 0; i < 30; i++) await book(c, { svc, pro: A, start: await at(c, day, '06:00') });
    expect((await book(c, { svc, pro: A, start: await at(c, day, '06:00') })).error).toBe('rate_limited');
  });
});

describe('manage by private token', () => {
  let tok: string, id: string, start: Date;
  beforeEach(async () => {
    start = await at(c, day, '10:00');
    const r = await book(c, { svc, pro: A, start }); tok = r.manage_token; id = r.appointment_id;
  });
  const call = async (fn: string, ...args: unknown[]) => (await c.query(`select ${fn}(${args.map((_, i) => '$' + (i + 1)).join(',')}) r`, args)).rows[0].r;
  it('shows the booking only for the exact token', async () => {
    const g = await call('rn_get_booking_by_token', tok);
    expect(g).toMatchObject({ appointment_id: id, status: 'confirmed', can_cancel: true, can_reschedule: true, customer_name: 'Cliente Teste' });
    expect(g.manage_token).toBeNull();
    for (const bad of [id, tok.slice(0, -1) + (tok.endsWith('A') ? 'B' : 'A'), '', 'a', tok.toUpperCase() === tok ? tok.toLowerCase() : tok.toUpperCase()])
      expect(await call('rn_get_booking_by_token', bad)).toBeNull();
    expect((await call('rn_cancel_by_token', id)).error).toBe('not_found');
    expect((await call('rn_reschedule_by_token', 'nope', await at(c, day, '12:00'), newKey())).error).toBe('not_found');
  });
  it('cancels inside the window, writes history, frees the slot, and is not repeatable', async () => {
    expect((await call('rn_cancel_by_token', tok)).status).toBe('canceled');
    expect((await call('rn_cancel_by_token', tok)).error).toBe('not_active');
    expect((await c.query(`select event, actor_kind, to_status from rn_appointment_events where appointment_id=$1 order by id`, [id])).rows)
      .toEqual([{ event: 'created', actor_kind: 'customer', to_status: 'confirmed' }, { event: 'status_changed', actor_kind: 'customer', to_status: 'canceled' }]);
    expect((await book(c, { svc, pro: A, start })).error).toBeUndefined();
  });
  it('refuses to cancel / reschedule outside the windows', async () => {
    await c.query(`update rn_studio set cancel_window_h = 100000, reschedule_window_h = 100000`);
    expect((await call('rn_cancel_by_token', tok)).error).toBe('window_closed');
    expect((await call('rn_reschedule_by_token', tok, await at(c, day, '12:00'), newKey())).error).toBe('window_closed');
    expect((await call('rn_get_booking_by_token', tok))).toMatchObject({ can_cancel: false, can_reschedule: false });
    expect((await c.query('select status from rn_appointments where id=$1', [id])).rows[0].status).toBe('confirmed');
  });
  it('reschedules to a free slot (history kept, snapshot kept) and retry is idempotent', async () => {
    const to = await at(c, day, '14:00'), idem = newKey();
    const r = await call('rn_reschedule_by_token', tok, to, idem);
    expect(new Date(r.start_at).getTime()).toBe(to.getTime());
    const again = await call('rn_reschedule_by_token', tok, to, idem);
    expect(again.error).toBeUndefined(); expect(new Date(again.start_at).getTime()).toBe(to.getTime());
    expect((await c.query(`select event, old_start, new_start from rn_appointment_events where appointment_id=$1 and event='rescheduled'`, [id])).rows).toHaveLength(1);
    expect((await avail(c, svc, A, day)).some((s) => s.hhmm === '10:00')).toBe(true);
  });
  it('reschedule into a taken slot -> slot_taken + alternatives; original stays', async () => {
    await book(c, { svc, pro: A, start: await at(c, day, '14:00') });
    const r = await call('rn_reschedule_by_token', tok, await at(c, day, '14:00'), newKey());
    expect(r.error).toBe('slot_taken'); expect(r.alternatives.length).toBeGreaterThan(0);
    expect(new Date((await call('rn_get_booking_by_token', tok)).start_at).getTime()).toBe(start.getTime());
  });
});

describe('public read models', () => {
  it('catalog hides archived services, ids of users and non-visible gallery items', async () => {
    const arch = await mkService(c, { name: 'Arquivado', pros: [A] });
    await c.query(`update rn_services set archived_at = now() where id=$1`, [arch]);
    await c.query(`insert into rn_gallery_items (storage_path, alt, width, height, visible) values ('a.webp','Foto visível',10,10,true), ('b.webp','Foto oculta',10,10,false)`);
    const cat = await as(c, { role: 'anon' }, async (x) => (await x.query('select rn_public_catalog() r')).rows[0].r);
    const names = cat.categories.flatMap((k: any) => k.services.map((s: any) => s.name));
    expect(names).toEqual(['Gel']);
    expect(JSON.stringify(cat)).not.toContain('user_id');
    expect(cat.professionals.map((p: any) => p.name).sort()).toEqual(['Ana', 'Bia']);
    expect(cat.studio.hours).toHaveLength(7);
    const g = await as(c, { role: 'anon' }, async (x) => (await x.query('select rn_public_gallery() r')).rows[0].r);
    expect(g.map((i: any) => i.storage_path)).toEqual(['a.webp']);
  });
});

describe('timezone', () => {
  it('books 23:30 local (next UTC day) and keeps it on the local day', async () => {
    await setStudioHours(c, '00:00', '23:59:59'); await c.query('delete from rn_work_rules'); await addRule(c, A, null, '20:00', '23:59');
    const s15 = await mkService(c, { duration: 15, pros: [A] });
    const start = await at(c, day, '23:30');
    const r = await book(c, { svc: s15, pro: A, start });
    expect(r.status).toBe('confirmed');
    const row = (await c.query(`select start_at, (start_at at time zone '${TZ}')::date::text d, to_char(start_at at time zone 'UTC', 'YYYY-MM-DD') utc_d from rn_appointments`)).rows[0];
    expect(row.d).toBe(day); expect(row.utc_d).not.toBe(day);
  });
});
