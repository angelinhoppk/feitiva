// Day strip + time chips shared by the booking flow and the manage (reschedule) page.
import { getAvailability, type Slot } from '../../lib/api';
import { addDays, dayKeyToDate, formatTime, localDateKey, escapeHtml } from '../../lib/format';

export type Avail = { byDay: Map<string, Slot[]>; days: string[]; from: string };

export async function loadWindow(service: string, pro: string | null, from: string, tz: string, horizonKey: string) {
  const to = addDays(from, 13);
  const r = await getAvailability(service, pro, from, to);
  if (!r.ok) return r;
  const byDay = new Map<string, Slot[]>();
  const days: string[] = [];
  for (let k = from; k <= to && k <= horizonKey; k = addDays(k, 1)) { days.push(k); byDay.set(k, []); }
  for (const s of r.data) byDay.get(localDateKey(s.slot_start, tz))?.push(s);
  return { ok: true as const, data: { byDay, days, from } satisfies Avail };
}

const wd = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', timeZone: 'UTC' });
const wdLong = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
export function dayButtons(a: Avail, selected: string | undefined): string {
  return a.days.map((k) => {
    const d = dayKeyToDate(k), n = a.byDay.get(k)!.length;
    return `<button class="day" type="button" data-day="${k}" aria-pressed="${k === selected}" ${n ? '' : 'disabled'} aria-label="${wdLong.format(d)}${n ? '' : ', sem horários'}"><small>${wd.format(d).replace('.', '')}</small><b>${d.getUTCDate()}</b></button>`;
  }).join('');
}
export function slotChips(slots: Slot[], tz: string, selected: string | undefined): string {
  const groups: [string, Slot[]][] = [['Manhã', []], ['Tarde', []], ['Noite', []]];
  for (const s of slots) { const h = Number(formatTime(s.slot_start, tz).slice(0, 2)); groups[h < 12 ? 0 : h < 18 ? 1 : 2][1].push(s); }
  return groups.filter(([, l]) => l.length).map(([g, l]) => `<div class="period" role="group" aria-label="${g}"><h3>${g}</h3><div class="slots">${l.map((s) =>
    `<button class="chip" type="button" data-slot="${escapeHtml(s.slot_start)}" aria-pressed="${s.slot_start === selected}">${formatTime(s.slot_start, tz)}</button>`).join('')}</div></div>`).join('');
}
export const nextDayWithSlots = (a: Avail, after: string) => a.days.find((k) => k > after && a.byDay.get(k)!.length);
