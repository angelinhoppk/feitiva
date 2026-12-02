import { formatDate, formatE164, formatPrice, formatTime, phoneDigits } from '../../lib/format';
import { C, isOwner, q, supabase, type Status } from '../lib/ctx';
import { h } from '../lib/dom';
import { banner, btn, chip, empty, errorBlock, field, openPanel, skeleton, toast, toastError } from '../lib/ui';
import type { Route } from '../router';

interface Cust { id: string; name: string; phone_e164: string; email: string | null; notes: string | null; created_at: string }

export function clientsView(root: HTMLElement, _r: Route) {
  const search = h('input', { id: 'cs', type: 'search', placeholder: 'Nome ou telefone', autocomplete: 'off', maxlength: 60 }) as HTMLInputElement;
  const list = h('div', { 'aria-live': 'polite' });
  root.replaceChildren(
    h('p', { class: 'muted' }, isOwner() ? 'Só guardamos nome, WhatsApp, e-mail opcional e notas internas.' : 'Você vê apenas clientes que têm atendimento na sua agenda.'),
    h('div', { class: 'toolbar' }, field('Buscar cliente', search)), list);
  let t: number | undefined; let seq = 0;
  const run = async () => {
    const my = ++seq; list.replaceChildren(skeleton(5));
    try {
      // strip characters that would change the PostgREST filter grammar
      const term = search.value.replace(/[,()*%\\"']/g, ' ').trim(); const digits = phoneDigits(term);
      let req = supabase.from('rn_customers').select('id,name,phone_e164,email,notes,created_at').order('name').limit(50);
      if (term) req = req.or([`name.ilike.*${term}*`, digits.length >= 3 ? `phone_e164.ilike.*${digits}*` : ''].filter(Boolean).join(','));
      const rows = await q<Cust[]>(req); if (my !== seq) return;
      list.replaceChildren(rows.length ? h('ul', { class: 'rows' }, rows.map((c) => h('li', null, h('button', { type: 'button', class: 'row72', on: { click: () => openClient(c) } },
        h('span', { class: 'row72__m' }, h('strong', null, c.name), h('span', { class: 'num' }, formatE164(c.phone_e164))), h('span', { class: 'muted small' }, c.notes ? 'Com nota' : ''))))) 
        : empty(term ? 'Nenhuma cliente encontrada.' : 'Ainda não há clientes.', term ? 'Confira a grafia ou tente só parte do telefone.' : 'Clientes aparecem aqui quando fizerem o primeiro agendamento.'));
    } catch (e) { if (my === seq) list.replaceChildren(errorBlock(e, run)); }
  };
  search.addEventListener('input', () => { clearTimeout(t); t = window.setTimeout(run, 250); });
  void run();
}

function openClient(c: Cust) {
  const tz = C().tz;
  openPanel({ title: c.name, kind: 'drawer', build: () => {
    const notes = h('textarea', { id: 'cl-notes', rows: 4, maxlength: 1000 }, c.notes ?? '') as HTMLTextAreaElement;
    const count = h('span', { class: 'muted small', 'aria-live': 'off' }, `${notes.value.length}/1000`);
    notes.addEventListener('input', () => { count.textContent = `${notes.value.length}/1000`; });
    const hist = h('div', null, skeleton(3));
    q<any[]>(supabase.from('rn_appointments').select('id,service_name,start_at,status,quoted_price_cents,price_is_from,rn_professionals(name)').eq('customer_id', c.id).order('start_at', { ascending: false }).limit(30)).then(
      (rows) => hist.replaceChildren(rows.length ? h('ul', { class: 'hist' }, rows.map((a) => h('li', null, `${formatDate(a.start_at, tz)} ${formatTime(a.start_at, tz)} · ${a.service_name} · ${a.rn_professionals.name} · ${formatPrice(a.quoted_price_cents, a.price_is_from)} `, chip(a.status as Status)))) : empty('Sem atendimentos.')),
      (e) => hist.replaceChildren(errorBlock(e)));
    return [h('p', { class: 'num' }, formatE164(c.phone_e164)), c.email && h('p', null, c.email), h('p', { class: 'muted small' }, `Cliente desde ${formatDate(c.created_at, tz)}`),
      h('section', null, h('h3', null, 'Notas internas'), field('Só a equipe vê. Evite dados sensíveis.', notes), count,
        btn('Salvar nota', async () => { try { await q(supabase.from('rn_customers').update({ notes: notes.value.trim() || null }).eq('id', c.id)); c.notes = notes.value.trim() || null; toast('Nota salva'); } catch (e) { toastError(e); } })),
      h('section', null, h('h3', null, 'Histórico de atendimentos'), hist),
      !isOwner() ? banner('info', 'Equipe edita só as notas. Nome e telefone são da dona.') : null];
  } });
}
