// pt-BR / BRL formatting helpers. Stable names (the dashboard imports them).
export const DEFAULT_TZ = 'America/Sao_Paulo';

export function formatBRL(cents: number): string {
  const v = cents / 100;
  const s = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: v % 1 === 0 ? 0 : 2 }).format(v);
  return s.replace(/ /g, ' ');
}
/** "R$ 50" or "a partir de R$ 140" */
export function formatPrice(cents: number, isFrom = false): string {
  return (isFrom ? 'a partir de ' : '') + formatBRL(cents);
}
/** 105 -> "1h45", 45 -> "45 min", 60 -> "1h" */
export function formatDuration(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}
const fmt = (o: Intl.DateTimeFormatOptions, tz: string) => new Intl.DateTimeFormat('pt-BR', { ...o, timeZone: tz });
const d = (v: string | Date) => (typeof v === 'string' ? new Date(v) : v);
/** "09:00" in the studio timezone */
export function formatTime(v: string | Date, tz = DEFAULT_TZ): string { return fmt({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, tz).format(d(v)); }
/** "03/12/2026" */
export function formatDate(v: string | Date, tz = DEFAULT_TZ): string { return fmt({ day: '2-digit', month: '2-digit', year: 'numeric' }, tz).format(d(v)); }
/** "terça, 3 de dezembro" */
export function formatLongDate(v: string | Date, tz = DEFAULT_TZ): string { return fmt({ weekday: 'long', day: 'numeric', month: 'long' }, tz).format(d(v)); }
/** "ter 3" */
export function formatShortDay(v: string | Date, tz = DEFAULT_TZ): string {
  const p = fmt({ weekday: 'short', day: 'numeric' }, tz).formatToParts(d(v));
  return `${p.find((x) => x.type === 'weekday')?.value.replace('.', '')} ${p.find((x) => x.type === 'day')?.value}`;
}
/** local calendar date (yyyy-mm-dd) of an instant in the given timezone */
export function localDateKey(v: string | Date, tz = DEFAULT_TZ): string {
  const p = fmt({ year: 'numeric', month: '2-digit', day: '2-digit' }, tz).formatToParts(d(v));
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return `${g('year')}-${g('month')}-${g('day')}`;
}
/** yyyy-mm-dd + n days (pure calendar arithmetic, no timezone involved) */
export function addDays(key: string, n: number): string {
  const [y, m, dd] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, dd + n));
  return t.toISOString().slice(0, 10);
}
export function dayKeyToDate(key: string): Date { const [y, m, dd] = key.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd, 12)); }

/** keep digits only; drop a leading 55 when the rest is a plausible BR number */
export function phoneDigits(raw: string): string {
  let x = raw.replace(/\D/g, '');
  if (x.startsWith('55') && x.length >= 12) x = x.slice(2);
  return x.slice(0, 11);
}
/** "(11) 91234-5678" mask while typing */
export function maskPhone(raw: string): string {
  const x = phoneDigits(raw);
  if (!x) return '';
  if (x.length <= 2) return `(${x}`;
  if (x.length <= 6) return `(${x.slice(0, 2)}) ${x.slice(2)}`;
  if (x.length <= 10) return `(${x.slice(0, 2)}) ${x.slice(2, 6)}-${x.slice(6)}`;
  return `(${x.slice(0, 2)}) ${x.slice(2, 7)}-${x.slice(7)}`;
}
export function isValidBRPhone(raw: string): boolean { return /^\d{10,11}$/.test(phoneDigits(raw)); }
/** "+5511912345678" -> "(11) 91234-5678" */
export function formatE164(e164: string): string { return maskPhone(e164.replace(/^\+/, '')); }
/** wa.me link with a prefilled message; never carries appointment data */
export function whatsappUrl(number: string | null | undefined, text: string): string | null {
  const digits = (number ?? '').replace(/\D/g, '');
  if (digits.length < 10) return null;
  return `https://wa.me/${digits.startsWith('55') ? digits : '55' + digits}?text=${encodeURIComponent(text)}`;
}
export function escapeHtml(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}
