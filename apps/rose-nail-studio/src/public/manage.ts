// Private manage page: the opaque token lives in the URL fragment (#t=...), so it never reaches server logs or Referer headers.
import './site';
import { cancelByToken, getBookingByToken, getCatalog, isApiError, rescheduleByToken, STATUS_LABEL, type Booking } from '../lib/api';
import { openDialog, makeDialog } from '../lib/dialog';
import { addDays, escapeHtml, formatBRL, formatLongDate, formatTime, localDateKey, whatsappUrl } from '../lib/format';
import { WA_TEXT } from './site';
import { dayButtons, loadWindow, slotChips, type Avail } from './booking/slots';
import { toast } from '../lib/toast';

const base = import.meta.env.BASE_URL;
const app = document.getElementById('app')!;
const token = new URLSearchParams(location.hash.replace(/^#/, '')).get('t') ?? '';
// a different private link pasted into the same tab only changes the hash: reload so the new token is read
addEventListener('hashchange', () => location.reload());
let b: Booking | null = null, whatsapp: string | null = null, horizon = 60;
let avail: Avail | null = null, selDay: string | undefined, pick: string | undefined, idem = crypto.randomUUID(), msg = '';

function view() {
  if (!b) return;
  const zone = b.timezone, active = b.status === 'pending' || b.status === 'confirmed';
  const wa = whatsappUrl(whatsapp, WA_TEXT);
  const waBtn = wa ? `<a class="btn btn-secondary" href="${wa}" rel="noopener">Falar no WhatsApp</a>` : '';
  const heading = b.status === 'confirmed' ? 'Agendamento confirmado' : b.status === 'pending' ? 'Solicitação recebida' : `Agendamento ${(STATUS_LABEL[b.status] ?? b.status).toLowerCase()}`;
  const price = b.price_is_from ? `Valor a partir de ${formatBRL(b.quoted_price_cents)} — o valor final é combinado no atendimento.` : `Valor: ${formatBRL(b.quoted_price_cents)}.`;
  const actions = !active ? `<p class="muted">Este agendamento não pode mais ser alterado por aqui.</p>` : `<div class="actions">
      ${b.can_reschedule ? '<button class="btn" type="button" data-resched>Remarcar</button>' : ''}${b.can_cancel ? '<button class="btn btn-secondary" type="button" data-cancel>Cancelar agendamento</button>' : ''}${waBtn}</div>
      ${!b.can_reschedule || !b.can_cancel ? `<p class="notice" style="margin-top:var(--s-4)">${!b.can_reschedule ? `O prazo para remarcar online (${b.reschedule_window_h} h antes) já passou. ` : ''}${!b.can_cancel ? `O prazo para cancelar online (${b.cancel_window_h} h antes) já passou. ` : ''}Fale com o estúdio pelo WhatsApp.</p>` : ''}`;
  app.innerHTML = `<div class="done"><div><span class="status" data-status="${b.status}">${escapeHtml(STATUS_LABEL[b.status] ?? b.status)}</span><h1 tabindex="-1" style="margin-top:var(--s-3)">${heading}</h1>${msg ? `<p class="notice" role="status" style="margin-top:var(--s-3)">${escapeHtml(msg)}</p>` : ''}</div>
    <dl class="done__list">
      <div><dt>Nome</dt><dd>${escapeHtml(b.customer_name ?? '')}</dd></div>
      <div><dt>Serviço</dt><dd>${escapeHtml(b.service_name)}</dd></div>
      <div><dt>Profissional</dt><dd>${escapeHtml(b.professional_name.replace(/\s*\(exemplo\)/i, ''))}</dd></div>
      <div><dt>Quando</dt><dd>${escapeHtml(formatLongDate(b.start_at, zone))} · ${formatTime(b.start_at, zone)}–${formatTime(b.end_at, zone)}</dd></div>
      ${b.studio_address && !/definir|exemplo/i.test(b.studio_address) ? `<div><dt>Local</dt><dd>${escapeHtml(b.studio_address)}</dd></div>` : ''}
      <div><dt>Valor</dt><dd>${escapeHtml(price)}</dd></div></dl>
    ${actions}<div id="resched" tabindex="-1"></div>
    <p class="small muted">Nenhum pagamento é cobrado pelo site.${b.is_sample ? ' Projeto conceito: agendamento de exemplo.' : ''}</p><p><a href="${base}agendar/">Fazer um novo agendamento</a></p></div>`;
  (app.querySelector('h1') as HTMLElement).focus();
}

async function loadResched(from = 0) {
  if (!b) return;
  const host = document.getElementById('resched')!;
  host.innerHTML = '<p class="small muted" role="status">Buscando horários livres…</p><div class="skeleton"></div>';
  const today = localDateKey(new Date(), b.timezone);
  const r = await loadWindow(b.service_id!, b.professional_id ?? null, addDays(today, from), b.timezone, addDays(today, horizon));
  if (!r.ok) { host.innerHTML = `<div class="notice is-error" role="alert"><p>Não conseguimos buscar os horários agora.</p><button class="btn btn-secondary" type="button" data-resched>Tentar de novo</button></div>`; return; }
  avail = r.data; selDay = selDay && avail.byDay.has(selDay) ? selDay : avail.days.find((k) => avail!.byDay.get(k)!.length);
  paintResched();
}
function paintResched() {
  const host = document.getElementById('resched')!; if (!b || !avail) return;
  const slots = (selDay && avail.byDay.get(selDay)) || [];
  host.innerHTML = `<h2 style="font-size:1.5rem;margin:var(--s-5) 0 var(--s-3)">Escolha o novo horário</h2><div class="days" role="group" aria-label="Datas">${dayButtons(avail, selDay)}</div>
    ${slots.length ? slotChips(slots, b.timezone, pick) : '<div class="empty"><p><b>Sem horários nesta quinzena.</b></p></div>'}
    <div class="actions" style="margin-top:var(--s-4)"><button class="btn" type="button" data-confirm-move ${pick ? '' : 'disabled'}>Confirmar novo horário</button><button class="btn btn-text" type="button" data-more>Ver mais 14 dias</button></div>`;
}
let off = 0;

app.addEventListener('click', async (e) => {
  const t = e.target as HTMLElement, q = (s: string) => t.closest<HTMLElement>(s);
  if (!b) return;
  if (q('[data-resched]')) { pick = undefined; off = 0; idem = crypto.randomUUID(); await loadResched(); document.getElementById('resched')?.focus(); return; }
  const d = q('[data-day]'); if (d) { selDay = d.dataset.day; paintResched(); return; }
  const s = q('[data-slot]'); if (s) { pick = s.dataset.slot; paintResched(); return; }
  if (q('[data-more]')) { off += 14; await loadResched(off); return; }
  if (q('[data-confirm-move]') && pick) {
    const r = await rescheduleByToken(token, pick, idem);
    if (!r.ok) { toast('Não conseguimos falar com o estúdio agora. Tente de novo.'); return; }
    if (isApiError(r.data)) {
      msg = r.data.message; if (r.data.error === 'slot_taken') { pick = undefined; await loadResched(off); toast('Esse horário acabou de ser reservado. Escolha outro.'); document.getElementById('resched')?.insertAdjacentHTML('afterbegin', `<p class="notice is-error" role="alert">${escapeHtml(msg)}</p>`); return; }
      await refresh(); return;
    }
    msg = 'Horário remarcado.'; await refresh(); return;
  }
  const c = q('[data-cancel]'); if (c) {
    const dlg = makeDialog({ title: 'Cancelar agendamento?', body: `<p>${escapeHtml(b.service_name)} · ${escapeHtml(formatLongDate(b.start_at, b.timezone))}, ${formatTime(b.start_at, b.timezone)}. O horário volta a ficar livre.</p>`, footer: '<button class="btn btn-secondary" type="button" data-close data-autofocus>Manter agendamento</button><button class="btn" type="button" data-do-cancel>Cancelar agendamento</button>' });
    dlg.querySelector('[data-do-cancel]')!.addEventListener('click', async () => {
      const r = await cancelByToken(token); dlg.close();
      if (!r.ok) { toast('Não conseguimos falar com o estúdio agora. Tente de novo.'); return; }
      msg = isApiError(r.data) ? r.data.message : 'Agendamento cancelado.'; await refresh();
    });
    openDialog(dlg, c);
  }
});

async function refresh() { const r = await getBookingByToken(token); if (r.ok && r.data) b = r.data; view(); }

(async () => {
  if (!token || token.length < 20) { app.innerHTML = '<h1 tabindex="-1">Link inválido</h1><div class="notice is-error"><p>Este link de agendamento está incompleto. Use o link completo que você recebeu ao agendar.</p></div><p><a class="btn" href="' + base + 'agendar/">Agendar horário</a></p>'; (app.querySelector('h1') as HTMLElement).focus(); return; }
  const [r, c] = await Promise.all([getBookingByToken(token), getCatalog()]);
  if (c.ok) { whatsapp = c.data.studio.whatsapp; horizon = c.data.studio.horizon_days; }
  if (!r.ok) { app.innerHTML = '<h1 tabindex="-1">Não conseguimos abrir seu agendamento agora</h1><div class="notice is-error" role="alert"><p>Tente de novo em instantes.</p><button class="btn btn-secondary" type="button" onclick="location.reload()">Tentar de novo</button></div>'; return; }
  if (!r.data) { app.innerHTML = '<h1 tabindex="-1">Agendamento não encontrado</h1><div class="notice is-error"><p>Confira se o link está completo. Se precisar, fale com o estúdio.</p></div>'; (app.querySelector('h1') as HTMLElement).focus(); return; }
  b = r.data; view();
})();
