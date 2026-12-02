import { formatBRL, formatDate, formatTime } from '../../lib/format';
import { C, q, rpc, supabase, type Status } from '../lib/ctx';
import { h } from '../lib/dom';
import { banner, btn, chip, confirmDialog, empty, errMsg, field, load, openPanel, select, setFieldError, toast, toastError } from '../lib/ui';
import { addDays, centsToInput, dayRange, parseBRL, todayKey } from '../lib/time';
import type { Route } from '../router';

const METHODS = [{ value: 'pix', label: 'Pix' }, { value: 'dinheiro', label: 'Dinheiro' }, { value: 'debito', label: 'Débito' }, { value: 'credito', label: 'Crédito' }, { value: 'outro', label: 'Outro' }];
const mlabel = (m: string) => METHODS.find((x) => x.value === m)?.label ?? m;
interface Pay { id: string; appointment_id: string; kind: 'payment' | 'refund'; amount_cents: number; method: string; received_on: string; note: string | null; voided_at: string | null; void_reason: string | null }

export function financeView(root: HTMLElement, route: Route) {
  const tz = C().tz, today = todayKey(tz);
  const from = h('input', { type: 'date', id: 'f-from', value: route.q.get('from') ?? addDays(today, -30) }) as HTMLInputElement;
  const to = h('input', { type: 'date', id: 'f-to', value: route.q.get('to') ?? today }) as HTMLInputElement;
  const filter = select([{ value: 'completed', label: 'Concluídos' }, { value: 'pending_balance', label: 'Com saldo a receber' }, { value: 'all', label: 'Todos (exceto cancelados)' }], 'completed', { id: 'f-filter' }) as HTMLSelectElement;
  const out = h('div'); const focus = route.q.get('a');
  const run = () => load(out, async () => {
    if (!from.value || !to.value || to.value < from.value) return banner('error', 'A data final não pode ser antes da inicial.');
    const r0 = dayRange(from.value, tz), r1 = dayRange(to.value, tz);
    const appts = await q<any[]>(supabase.from('rn_appointments').select('id,service_name,start_at,status,quoted_price_cents,price_is_from,rn_customers(name),rn_professionals(name)').gte('start_at', r0.from.toISOString()).lt('start_at', r1.to.toISOString()).neq('status', 'canceled').order('start_at', { ascending: false }));
    const ids = appts.map((a) => a.id);
    const pays = ids.length ? await q<Pay[]>(supabase.from('rn_payments').select('id,appointment_id,kind,amount_cents,method,received_on,note,voided_at,void_reason').in('appointment_id', ids).order('created_at')) : [];
    const net = (id: string) => pays.filter((p) => p.appointment_id === id && !p.voided_at).reduce((s, p) => s + (p.kind === 'payment' ? p.amount_cents : -p.amount_cents), 0);
    let rows = appts; if (filter.value === 'completed') rows = appts.filter((a) => a.status === 'completed'); if (filter.value === 'pending_balance') rows = appts.filter((a) => a.status === 'completed' && net(a.id) < a.quoted_price_cents);
    const quoted = rows.reduce((s, a) => s + a.quoted_price_cents, 0), got = rows.reduce((s, a) => s + net(a.id), 0);
    if (!rows.length) return empty('Nenhum atendimento neste filtro.', 'Ajuste o período ou o filtro.');
    return h('div', null, h('p', { class: 'sums' }, h('span', null, 'Valor cotado ', h('strong', { class: 'num' }, formatBRL(quoted))), h('span', null, 'Recebido (líquido) ', h('strong', { class: 'num' }, formatBRL(got)))),
      h('div', { class: 'tablewrap' }, h('table', { class: 'tbl' }, h('caption', { class: 'sr' }, 'Atendimentos com valor cotado e valor recebido'),
        h('thead', null, h('tr', null, ['Data', 'Cliente', 'Serviço', 'Status', 'Cotado', 'Recebido', ''].map((t, i) => h('th', { scope: 'col', class: i === 4 || i === 5 ? 'r' : '' }, t)))),
        h('tbody', null, rows.map((a) => {
          const mine = pays.filter((p) => p.appointment_id === a.id);
          return [h('tr', { id: `ap-${a.id}`, class: focus === a.id ? 'is-focus' : '' }, h('td', { class: 'num' }, `${formatDate(a.start_at, tz)} ${formatTime(a.start_at, tz)}`), h('td', null, a.rn_customers.name), h('td', null, a.service_name), h('td', null, chip(a.status as Status)),
            h('td', { class: 'r num' }, (a.price_is_from ? 'a partir de ' : '') + formatBRL(a.quoted_price_cents)), h('td', { class: 'r num' }, formatBRL(net(a.id))),
            h('td', null, btn('Registrar', () => record(a, net(a.id), run), 'btn--secondary', { 'aria-label': `Registrar pagamento ou estorno de ${a.rn_customers.name}` }))),
          mine.length ? h('tr', { class: 'sub' }, h('td', { colspan: 7 }, h('ul', { class: 'hist' }, mine.map((p) => h('li', { class: p.voided_at ? 'strike' : '' },
            `${p.kind === 'payment' ? 'Pagamento' : 'Estorno'} ${formatBRL(p.amount_cents)} · ${mlabel(p.method)} · ${formatDate(p.received_on + 'T12:00:00Z', 'UTC')}${p.note ? ' · ' + p.note : ''}${p.voided_at ? ` · anulado: ${p.void_reason}` : ''} `,
            !p.voided_at && btn('Anular', async () => { const c = await confirmDialog({ title: 'Anular registro', message: 'O registro continua no histórico, mas deixa de contar nos totais.', confirm: 'Anular', danger: true, reason: { label: 'Motivo', required: true } }); if (!c) return;
              try { const r = await rpc<any>('rn_void_payment', { p_payment: p.id, p_reason: c.reason }); if (r.error) toast(r.message, { kind: 'error', ms: 8000 }); else { toast('Registro anulado'); void run(); } } catch (e) { toastError(e); } }, 'btn--ghost')))))) : null];
        })))));
  });
  root.replaceChildren(banner('info', 'Registro manual — nenhum valor é cobrado pelo sistema. O valor cotado (do serviço no dia da marcação) é separado do dinheiro recebido.'),
    h('div', { class: 'toolbar' }, field('De', from), field('Até', to), field('Mostrar', filter), btn('Atualizar', run, 'btn--secondary')), out);
  [from, to, filter].forEach((e) => e.addEventListener('change', () => void run()));
  void run().then(() => { if (focus) document.getElementById(`ap-${focus}`)?.scrollIntoView({ block: 'center' }); });
}

function record(a: any, netCents: number, done: () => void) {
  openPanel({ title: 'Pagamento ou estorno', build: (p) => {
    const kind = select([{ value: 'payment', label: 'Pagamento recebido' }, { value: 'refund', label: 'Estorno' }], 'payment', { id: 'pm-kind' }) as HTMLSelectElement;
    const amount = h('input', { id: 'pm-amt', inputmode: 'decimal', value: centsToInput(Math.max(0, a.quoted_price_cents - netCents)) }) as HTMLInputElement;
    const method = select(METHODS, 'pix', { id: 'pm-method' }) as HTMLSelectElement; const date = h('input', { id: 'pm-date', type: 'date', value: todayKey(C().tz) }) as HTMLInputElement; const note = h('input', { id: 'pm-note', maxlength: 300 }) as HTMLInputElement;
    const fa = field('Valor (R$)', amount), msg = h('div');
    const ok = btn('Registrar', async () => {
      setFieldError(fa, ''); const c = parseBRL(amount.value); if (!c || c <= 0) { setFieldError(fa, 'Digite um valor maior que zero, ex.: 80 ou 80,50.'); amount.focus(); return; }
      try { const r = await rpc<any>('rn_record_payment', { p_appt: a.id, p_kind: kind.value, p_amount_cents: c, p_method: method.value, p_received_on: date.value, p_note: note.value || null });
        if (r?.error) { if (r.field === 'amount') setFieldError(fa, r.message); msg.replaceChildren(banner('error', r.message)); return; }
        toast(`Registrado. Recebido neste atendimento: ${formatBRL(r.net_received_cents)}`); p.close(); done();
      } catch (e) { msg.replaceChildren(banner('error', errMsg(e))); }
    }, 'btn--primary');
    return h('form', { novalidate: true, on: { submit: (e: Event) => { e.preventDefault(); ok.click(); } } }, h('p', { class: 'muted' }, `${a.rn_customers.name} · ${a.service_name} · cotado ${formatBRL(a.quoted_price_cents)} · recebido ${formatBRL(netCents)}`), msg,
      field('Tipo', kind), fa, field('Forma', method), field('Data', date), field('Observação (opcional)', note), h('p', { class: 'muted small' }, 'Registro manual: nenhum valor é cobrado pelo sistema.'),
      h('div', { class: 'dlg__actions' }, h('button', { type: 'button', class: 'btn btn--ghost', on: { click: () => p.close() } }, 'Voltar'), ok));
  } });
}
