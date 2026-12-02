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
  const addr = escapeHtml(s.address ?? 'Endereço a definir');
  const map = s.address && !hasPlaceholder(s.address) ? ` <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.address)}" rel="noopener">Abrir no mapa</a>` : '';
  return `<p><b>Endereço:</b> ${addr}${map}</p>`;
}
export function contactActions(s: Studio): string {
  const wa = whatsappUrl(s.whatsapp, WA_TEXT);
  const ig = s.instagram ? `https://www.instagram.com/${encodeURIComponent(s.instagram.replace(/^@/, ''))}/` : null;
  return [
    wa ? `<a class="btn" href="${wa}" rel="noopener">Falar no WhatsApp</a>` : `<p class="muted"><span class="ph">[WHATSAPP A DEFINIR]</span></p>`,
    ig ? `<a class="btn btn-secondary" href="${ig}" rel="noopener">Instagram</a>` : `<p class="muted"><span class="ph">[INSTAGRAM A DEFINIR]</span></p>`,
  ].join('');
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
