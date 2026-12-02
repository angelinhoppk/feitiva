// Shared behaviour for every public page: styles, menu dialog, current-page marker, sticky booking bar, keyboard-aware bars.
import '../styles/public.css';
import { openDialog } from '../lib/dialog';
import { getCatalog, type Studio, type Catalog } from '../lib/api';
import { escapeHtml, whatsappUrl } from '../lib/format';

const base = import.meta.env.BASE_URL;

export function initChrome(): void {
  const menu = document.getElementById('menu-dlg') as HTMLDialogElement | null;
  document.querySelector<HTMLElement>('[data-menu]')?.addEventListener('click', (e) => menu && openDialog(menu, e.currentTarget as HTMLElement));
  const here = location.pathname.replace(base, '').replace(/\/?$/, '/').replace(/^\/$/, '');
  document.querySelectorAll<HTMLAnchorElement>('.nav-desktop a:not(.btn), .menu-list a:not(.btn)').forEach((a) => {
    const target = new URL(a.href).pathname.replace(base, '');
    if (target && target === here) a.setAttribute('aria-current', 'page');
  });
  // sticky "Agendar horário": only after one screen of scrolling, never over dialogs/keyboard (CSS hides it on desktop)
  const cta = document.querySelector<HTMLElement>('[data-sticky-cta]');
  if (cta) {
    const upd = () => { cta.hidden = scrollY < innerHeight * 0.9; };
    addEventListener('scroll', upd, { passive: true }); upd();
  }
  const isText = (t: EventTarget | null) => t instanceof HTMLElement && t.matches('input:not([type=checkbox]):not([type=radio]), textarea, select');
  document.addEventListener('focusin', (e) => { if (isText(e.target)) document.body.classList.add('kbd'); });
  document.addEventListener('focusout', () => document.body.classList.remove('kbd'));
}

export const bookUrl = (q = '') => `${base}agendar/${q}`;
export const WA_TEXT = 'Olá! Vim pelo site e gostaria de tirar uma dúvida.';
const DAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

/** "Ter–Sáb 09:00–19:00 · Dom e Seg fechado" as a table from rn_public_studio hours */
export function hoursTable(s: Studio): string {
  const rows = DAYS.map((d, i) => {
    const hs = s.hours.filter((h) => h.weekday === i);
    return `<tr><th scope="row">${d}</th><td>${hs.length ? hs.map((h) => `${h.opens.slice(0, 5)}–${h.closes.slice(0, 5)}`).join(' · ') : 'Fechado'}</td></tr>`;
  });
  return `<table class="hours"><caption class="sr-only">Horário de funcionamento</caption><tbody>${rows.join('')}</tbody></table>`;
}
const hasPlaceholder = (v?: string | null) => !v || /definir|exemplo/i.test(v);
export function addressBlock(s: Studio): string {
  if (hasPlaceholder(s.address)) return '';
  const addr = escapeHtml(s.address);
  return `<p><b>Endereço:</b> ${addr} <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.address!)}" rel="noopener">Abrir no mapa</a></p>`;
}
const igUrl = (s: Studio) => (s.instagram && !hasPlaceholder(s.instagram) ? `https://www.instagram.com/${encodeURIComponent(s.instagram.replace(/^@/, ''))}/` : null);
export function contactActions(s: Studio): string {
  const wa = hasPlaceholder(s.whatsapp) ? null : whatsappUrl(s.whatsapp, WA_TEXT);
  const ig = igUrl(s);
  return [
    wa ? `<a class="btn" href="${wa}" rel="noopener">Falar no WhatsApp</a>` : '',
    ig ? `<a class="btn btn-secondary" href="${ig}" rel="noopener">Instagram</a>` : '',
  ].join('');
}
const SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const hm = (t: string) => { const [h, m] = t.split(':'); return `${Number(h)}h${m && m !== '00' ? m : ''}`; };
/** compact hours: "Ter a sáb, 9h às 19h" (consecutive weekdays with identical hours are grouped, Monday first) */
export function hoursSummary(s: Studio): string {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const keyOf = (d: number) => s.hours.filter((h) => h.weekday === d).sort((x, y) => x.opens.localeCompare(y.opens)).map((h) => `${hm(h.opens)} às ${hm(h.closes)}`).join(' e ');
  const groups: { days: number[]; key: string }[] = [];
  for (const d of order) {
    const key = keyOf(d); if (!key) continue;
    const last = groups[groups.length - 1];
    if (last && last.key === key && order.indexOf(last.days[last.days.length - 1]) === order.indexOf(d) - 1) last.days.push(d); else groups.push({ days: [d], key });
  }
  const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
  return groups.map((g) => {
    const n = g.days.length, f = SHORT[g.days[0]], l = SHORT[g.days[n - 1]];
    return `${cap(n === 1 ? f : n === 2 ? `${f} e ${l}` : `${f} a ${l}`)}, ${g.key}`;
  }).join(' · ');
}
/** fills the footer hooks on every page; hides anything missing or still a placeholder */
function fillFooter(s: Studio): void {
  const set = (sel: string, text: string | null) => { const e = document.querySelector<HTMLElement>(sel); if (!e) return; if (text) { e.textContent = text; e.hidden = false; } else e.hidden = true; };
  set('[data-foot-hours]', hoursSummary(s) || null);
  set('[data-foot-address]', hasPlaceholder(s.address) ? null : s.address);
  const link = (sel: string, href: string | null) => { const a = document.querySelector<HTMLAnchorElement>(sel); if (!a) return; if (href) { a.href = href; a.hidden = false; } else a.hidden = true; };
  link('[data-foot-wa]', hasPlaceholder(s.whatsapp) ? null : whatsappUrl(s.whatsapp, WA_TEXT));
  link('[data-foot-ig]', igUrl(s));
}
export function errorBox(msg = 'Não deu pra carregar agora. Tente de novo em instantes.'): string {
  return `<div class="notice is-error" role="alert"><p>${escapeHtml(msg)}</p><p style="margin-top:var(--s-2)"><button class="btn btn-secondary" type="button" data-retry>Tentar de novo</button></p></div>`;
}
/** run render(), and on failure show an error box with a retry button */
export async function withCatalog<T extends Element>(host: T, render: (c: Catalog) => void): Promise<void> {
  const r = await getCatalog();
  if (!r.ok) { host.innerHTML = errorBox(); host.querySelector('[data-retry]')?.addEventListener('click', () => location.reload()); return; }
  render(r.data);
}
initChrome();

getCatalog().then((r) => { if (r.ok) fillFooter(r.data.studio); });
