import type pg from 'pg';
import { randomUUID } from 'node:crypto';
import { TZ } from './db';

export async function mkUser(c: pg.Client, role: 'owner' | 'staff', name: string = role): Promise<string> {
  const id = randomUUID();
  await c.query('insert into auth.users (id, email) values ($1, $2)', [id, `${name}-${id.slice(0, 6)}@exemplo.test`]);
  await c.query('insert into rn_members (user_id, role, display_name) values ($1, $2, $3)', [id, role, name]);
  return id;
}
export async function mkPro(c: pg.Client, o: { name?: string; sort?: number; user_id?: string | null; active?: boolean } = {}): Promise<string> {
  const r = await c.query('insert into rn_professionals (name, sort, user_id, active) values ($1,$2,$3,$4) returning id',
    [o.name ?? 'Profissional ' + randomUUID().slice(0, 4), o.sort ?? 0, o.user_id ?? null, o.active ?? true]);
  return r.rows[0].id;
}
export async function mkCategory(c: pg.Client, name = 'Cat ' + randomUUID().slice(0, 6)): Promise<string> {
  return (await c.query('insert into rn_service_categories (name) values ($1) returning id', [name])).rows[0].id;
}
export async function mkService(c: pg.Client, o: { duration?: number; bb?: number; ba?: number; price?: number; from?: boolean; name?: string; pros?: string[] } = {}): Promise<string> {
  const cat = await mkCategory(c);
  const r = await c.query(
    `insert into rn_services (category_id, name, duration_min, buffer_before_min, buffer_after_min, price_cents, price_is_from)
     values ($1,$2,$3,$4,$5,$6,$7) returning id`,
    [cat, o.name ?? 'Serviço ' + randomUUID().slice(0, 4), o.duration ?? 60, o.bb ?? 0, o.ba ?? 0, o.price ?? 8000, o.from ?? false]);
  for (const p of o.pros ?? []) await c.query('insert into rn_professional_services values ($1,$2)', [p, r.rows[0].id]);
  return r.rows[0].id;
}
export async function link(c: pg.Client, pro: string, svc: string) {
  await c.query('insert into rn_professional_services values ($1,$2) on conflict do nothing', [pro, svc]);
}
export async function workEveryDay(c: pg.Client, pro: string, starts = '09:00', ends = '18:00') {
  await c.query(`insert into rn_work_rules (professional_id, weekday, starts, ends, valid_from)
                 select $1, d, $2::time, $3::time, '2000-01-01' from generate_series(0,6) d`, [pro, starts, ends]);
}
export async function addRule(c: pg.Client, pro: string, weekday: number | null, starts: string, ends: string, kind: 'work' | 'break' = 'work') {
  await c.query(`insert into rn_work_rules (professional_id, weekday, starts, ends, kind, valid_from)
                 select $1, d, $3::time, $4::time, $5, '2000-01-01' from generate_series(0,6) d where ($2::int is null or d = $2::int)`,
    [pro, weekday, starts, ends, kind]);
}
export async function setStudioHours(c: pg.Client, opens: string, closes: string) {
  await c.query('delete from rn_studio_hours');
  await c.query(`insert into rn_studio_hours select d, $1::time, $2::time from generate_series(0,6) d`, [opens, closes]);
}
/** Local calendar date (yyyy-mm-dd) `n` days from today in the studio TZ. */
export async function localDate(c: pg.Client, n: number): Promise<string> {
  return (await c.query(`select to_char((now() at time zone '${TZ}')::date + $1::int, 'YYYY-MM-DD') d`, [n])).rows[0].d;
}
/** Next local date >= n days ahead that falls on weekday dow (0=Sunday). */
export async function nextDow(c: pg.Client, dow: number, minAhead = 2): Promise<string> {
  return (await c.query(
    `select to_char(d, 'YYYY-MM-DD') d from generate_series((now() at time zone '${TZ}')::date + $1::int,
       (now() at time zone '${TZ}')::date + $1::int + 6, '1 day') d where extract(dow from d) = $2 limit 1`, [minAhead, dow])).rows[0].d;
}
/** Instant (Date) for local date + 'HH:MM' in the studio TZ. */
export async function at(c: pg.Client, date: string, hhmm: string): Promise<Date> {
  return (await c.query(`select (($1 || ' ' || $2)::timestamp at time zone '${TZ}') t`, [date, hhmm])).rows[0].t;
}
export async function mkCustomer(c: pg.Client, phone = '+5511988880000', name = 'Cliente Teste'): Promise<string> {
  return (await c.query('insert into rn_customers (name, phone_e164) values ($1,$2) on conflict (phone_e164) do update set name=excluded.name returning id', [name, phone])).rows[0].id;
}
/** Direct insert (bypasses RPC rules, still hits guard + exclusion constraint). */
export async function insertAppt(c: pg.Client, o: { pro: string; svc: string; customer: string; start: Date; status?: string; duration?: number; bb?: number; ba?: number; price?: number; sample?: boolean; name?: string }) {
  const dur = o.duration ?? 60;
  const r = await c.query(
    `insert into rn_appointments (customer_id, professional_id, service_id, service_name, duration_min, buffer_before_min, buffer_after_min,
       quoted_price_cents, price_is_from, start_at, end_at, status, source, is_sample)
     values ($1,$2,$3,$11,$4,$5,$6,$7,false,$8,$8::timestamptz + make_interval(mins=>$4),$9,'dashboard',$10) returning id`,
    [o.customer, o.pro, o.svc, dur, o.bb ?? 0, o.ba ?? 0, o.price ?? 8000, o.start, o.status ?? 'confirmed', o.sample ?? false, o.name ?? 'Serviço']);
  return r.rows[0].id as string;
}
export const newKey = () => randomUUID();

export type BookArgs = { key?: string; svc: string; pro?: string | null; start: Date; name?: string; phone?: string; email?: string | null; note?: string | null; honeypot?: string | null };
let phoneSeq = 0;
export const uniquePhone = () => `+55119${String(88000000 + ++phoneSeq + Math.floor(Math.random() * 9000)).padStart(8, '0')}`;
export async function book(c: pg.Client, o: BookArgs): Promise<any> {
  const r = await c.query('select rn_create_booking($1,$2,$3,$4,$5,$6,$7,$8,$9) r',
    [o.key ?? randomUUID(), o.svc, o.pro ?? null, o.start, o.name ?? 'Cliente Teste', o.phone ?? uniquePhone(), o.email ?? null, o.note ?? null, o.honeypot ?? null]);
  return r.rows[0].r;
}
export async function avail(c: pg.Client, svc: string, pro: string | null, from: string, to = from) {
  const r = await c.query(`select slot_start, professional_ids, to_char(slot_start at time zone '${TZ}', 'HH24:MI') hhmm from rn_get_availability($1,$2,$3,$4) order by 1`, [svc, pro, from, to]);
  return r.rows as { slot_start: Date; professional_ids: string[]; hhmm: string }[];
}
export const times = (rows: { hhmm: string }[]) => rows.map((r) => r.hhmm);
