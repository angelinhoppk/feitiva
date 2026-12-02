// Studio-timezone date math without extra deps. "Day" = local calendar day in the studio timezone (see plan §3).
import { addDays, dayKeyToDate, localDateKey } from '../../lib/format';
export { addDays, localDateKey };

function offsetMs(at: Date, tz: string): number {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(at);
  const g = (t: string) => Number(p.find((x) => x.type === t)!.value);
  return Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second')) - Math.floor(at.getTime() / 1000) * 1000;
}
/** "2026-12-03" + "09:30" in tz -> the UTC instant (handles DST by iterating the offset) */
export function zonedToUtc(dateKey: string, hhmm: string, tz: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number); const [hh, mm] = hhmm.split(':').map(Number);
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  let t = wall - offsetMs(new Date(wall), tz);
  t = wall - offsetMs(new Date(t), tz);
  return new Date(t);
}
export const dayRange = (key: string, tz: string, days = 1) => ({ from: zonedToUtc(key, '00:00', tz), to: zonedToUtc(addDays(key, days), '00:00', tz) });
export const todayKey = (tz: string) => localDateKey(new Date(), tz);
export function minutesOfDay(v: string | Date, tz: string): number {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).formatToParts(typeof v === 'string' ? new Date(v) : v);
  return Number(p.find((x) => x.type === 'hour')!.value) * 60 + Number(p.find((x) => x.type === 'minute')!.value);
}
export const weekdayOf = (key: string) => dayKeyToDate(key).getUTCDay();          // 0 = domingo
export const mondayOf = (key: string) => addDays(key, -((weekdayOf(key) + 6) % 7));
export const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
export const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
export const WD_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
/** Postgres tstzrange text -> [from, to] */
export function parseRange(s: string): [Date, Date] {
  const m = s.match(/^[\[(]"?([^",]+)"?,"?([^")\]]+)"?[\])]$/);
  if (!m) throw new Error('bad range ' + s);
  return [new Date(m[1].replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')), new Date(m[2].replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00'))];
}
export const rangeText = (a: Date, b: Date) => `[${a.toISOString()},${b.toISOString()})`;
/** user typed "1.234,50" / "50" / "R$ 50,5" -> cents (null when invalid) */
export function parseBRL(s: string): number | null {
  const t = s.replace(/[R$\s]/g, '').replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}
export const centsToInput = (c: number) => (c / 100).toFixed(2).replace('.', ',');
