import { formatBRL } from '../../lib/format';
import { C, rpc } from '../lib/ctx';
import { h } from '../lib/dom';
import { banner, btn, empty, field, load, select, STATUS } from '../lib/ui';
import { todayKey } from '../lib/time';
import type { Route } from '../router';

const DEFS: [string, string][] = [
  ['Atendimentos', 'Todos os agendamentos cujo horário de início cai no período, em qualquer status.'],
  ['Cancelamentos', 'Agendamentos com status Cancelado no período.'], ['Não compareceu', 'Agendamentos com status Não compareceu no período.'],
  ['Serviços mais agendados', 'Os 5 serviços com mais agendamentos no período, sem contar os cancelados.'],
  ['Valor cotado dos concluídos', 'Soma do valor combinado no agendamento dos atendimentos concluídos. Não é dinheiro recebido.'],
  ['Recebido', 'Pagamentos menos estornos registrados, sem os anulados, pela data em que foram recebidos.'],
];

export function reportsView(root: HTMLElement, _r: Route) {
  const tz = C().tz, today = todayKey(tz);
  const from = h('input', { type: 'date', id: 'r-from', value: today.slice(0, 8) + '01' }) as HTMLInputElement, to = h('input', { type: 'date', id: 'r-to', value: today }) as HTMLInputElement;
  const pro = select([{ value: '', label: 'Todas' }, ...C().pros.map((p) => ({ value: p.id, label: p.name }))], '', { id: 'r-pro' }) as HTMLSelectElement;
  const out = h('div', { 'aria-live': 'polite' });
  const run = () => load(out, async () => {
    if (!from.value || !to.value || to.value < from.value) return banner('error', 'A data final não pode ser antes da inicial.');
    const r = await rpc<any>('rn_report', { p_from: from.value, p_to: to.value, p_professional: pro.value || null });
    const dm = r.demo_mode ? banner('info', 'Modo demonstração: os números incluem dados de exemplo.') : null;
    if (!r.appointments && !r.received_cents) return h('div', null, dm, empty('Nenhum atendimento neste período.', 'Tente ampliar as datas. Quando houver agendamentos ou pagamentos, os números aparecem aqui.'), defs());
    const tile = (k: string, v: string, sub?: string) => h('li', { class: 'tile' }, h('span', { class: 'tile__n num' }, v), h('span', null, k), sub && h('span', { class: 'muted small' }, sub));
    return h('div', null, dm, h('ul', { class: 'tiles' }, tile('Atendimentos', String(r.appointments)), tile('Cancelamentos', String(r.cancellations)), tile('Não compareceu', String(r.no_shows)),
      tile('Cotado (concluídos)', formatBRL(r.quoted_completed_cents)), tile('Recebido', formatBRL(r.received_cents), `${formatBRL(r.payments_cents)} pagos − ${formatBRL(r.refunds_cents)} estornos`)),
      h('section', { class: 'sect' }, h('h2', null, 'Por status'), h('ul', { class: 'hist' }, Object.entries(r.by_status).map(([k, n]) => h('li', null, `${(STATUS as any)[k]?.label ?? k}: `, h('strong', { class: 'num' }, String(n)))))),
      h('section', { class: 'sect' }, h('h2', null, 'Serviços mais agendados'), r.top_services.length ? h('ol', { class: 'hist' }, r.top_services.map((s: any) => h('li', null, `${s.service_name}: `, h('strong', { class: 'num' }, String(s.count))))) : empty('Sem serviços no período.')), defs());
  });
  const defs = () => h('section', { class: 'sect' }, h('h2', null, 'Como cada número é calculado'), h('dl', { class: 'dl' }, DEFS.flatMap(([k, v]) => [h('dt', null, k), h('dd', null, v)])), h('p', { class: 'muted small' }, 'O período usa datas do horário do estúdio, com início e fim incluídos.'));
  root.replaceChildren(h('div', { class: 'toolbar' }, field('De', from), field('Até', to), field('Profissional', pro), btn('Gerar relatório', run, 'btn--primary')), out);
  [from, to, pro].forEach((e) => e.addEventListener('change', () => void run()));
  void run();
}
