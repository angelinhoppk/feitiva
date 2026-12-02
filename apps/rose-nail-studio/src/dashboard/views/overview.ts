import { formatBRL, formatDate, formatLongDate, formatTime } from '../../lib/format';
import { C, isOwner, q, rpc, supabase, type Status } from '../lib/ctx';
import { h } from '../lib/dom';
import { fetchAppts, openAppointment, type Appt } from '../lib/appts';
import { ACTIVE, STATUS, STATUS_ORDER, chip, empty, load } from '../lib/ui';
import { addDays, dayRange, todayKey } from '../lib/time';
import type { Route } from '../router';

export async function overviewView(root: HTMLElement, _r: Route) {
  const c = C(), tz = c.tz, today = todayKey(tz);
  const refresh = () => void overviewView(root, _r);
  await load(root, async () => {
    const { from, to } = dayRange(today, tz);
    const [todays, upcoming, events, report] = await Promise.all([
      fetchAppts(from, to),
      q<Appt[]>(supabase.from('rn_appointments').select('id,customer_id,professional_id,service_id,service_name,duration_min,quoted_price_cents,price_is_from,start_at,end_at,status,source,customer_note,rn_customers(name,phone_e164,notes),rn_professionals(name)')
        .in('status', ACTIVE).gte('end_at', new Date().toISOString()).order('start_at').limit(1)),
      q<any[]>(supabase.from('rn_appointment_events').select('at,event,from_status,to_status,old_start,new_start,rn_appointments(start_at,rn_customers(name))').gte('at', new Date(Date.now() - 864e5).toISOString()).in('event', ['rescheduled', 'status_changed', 'created']).order('at', { ascending: false }).limit(40)),
      isOwner() ? rpc<any>('rn_report', { p_from: today, p_to: today }) : Promise.resolve(null),
    ]);
    const cnt = (s: Status) => todays.filter((a) => a.status === s).length;
    const link = (s: Status) => `#/agenda?d=${today}&st=${s}`;
    const tiles = h('ul', { class: 'tiles', 'aria-label': 'Totais de hoje' }, STATUS_ORDER.map((s) => h('li', null, h('a', { href: link(s), class: `tile st-${s}` }, h('span', { class: 'tile__n num' }, String(cnt(s))), h('span', null, `${STATUS[s].glyph} ${STATUS[s].label}`)))),
      report ? h('li', null, h('a', { href: '#/financeiro', class: 'tile' }, h('span', { class: 'tile__n num' }, formatBRL(report.received_cents)), h('span', null, 'Recebido hoje'))) : null);
    const next = upcoming[0];
    const nextCard = next ? h('section', { class: 'next', 'aria-label': 'Próximo atendimento' }, h('p', { class: 'next__k' }, 'Próximo atendimento'),
      h('p', { class: 'next__t' }, `${formatDate(next.start_at, tz) === formatDate(new Date(), tz) ? 'Hoje' : formatLongDate(next.start_at, tz)}, ${formatTime(next.start_at, tz)} · ${next.rn_customers.name}`),
      h('p', null, `${next.service_name} · com ${next.rn_professionals.name}`), h('p', null, chip(next.status)),
      h('button', { type: 'button', class: 'btn btn--light', on: { click: () => openAppointment(next, refresh) } }, 'Ver detalhes')) : h('section', { class: 'next next--none' }, empty('Nenhum atendimento à frente.', 'Quando houver agendamentos, o próximo aparece aqui.'));
    const list = todays.filter((a) => a.status !== 'canceled').length ? h('ul', { class: 'rows' }, todays.filter((a) => a.status !== 'canceled').map((a) => h('li', null,
      h('button', { type: 'button', class: `row72 st-${a.status}`, on: { click: () => openAppointment(a, refresh) } }, h('span', { class: 'num row72__t' }, formatTime(a.start_at, tz)),
        h('span', { class: 'row72__m' }, h('strong', null, a.rn_customers.name), h('span', null, `${a.service_name} · ${a.rn_professionals.name}`)), chip(a.status))))) : empty('Nenhum atendimento hoje.', 'Dia livre por aqui.');
    const tomorrow = addDays(today, 1), tr = dayRange(tomorrow, tz);
    const rel = events.filter((e) => { const s = new Date(e.rn_appointments?.start_at).getTime(); return s >= from.getTime() && s < tr.to.getTime(); });
    const changes = rel.length ? h('ul', { class: 'hist' }, rel.slice(0, 8).map((e) => h('li', null, `${formatTime(e.at, tz)} · ${e.rn_appointments?.rn_customers?.name ?? 'Cliente'}: ${
      e.event === 'created' ? 'novo agendamento' : e.event === 'rescheduled' ? `remarcado de ${formatDate(e.old_start, tz)} ${formatTime(e.old_start, tz)} para ${formatDate(e.new_start, tz)} ${formatTime(e.new_start, tz)}` : `${STATUS[e.from_status as Status]?.label} → ${STATUS[e.to_status as Status]?.label}`}`)))
      : h('p', { class: 'muted' }, 'Nenhuma mudança nas últimas 24 horas para hoje e amanhã.');
    return h('div', { class: 'ov' }, h('div', { class: 'ov__a' }, nextCard, tiles), h('div', { class: 'ov__b' },
      h('section', null, h('div', { class: 'sect__h' }, h('h2', null, 'Hoje'), h('a', { href: `#/agenda?d=${today}` }, 'Abrir agenda')), list),
      h('section', null, h('h2', null, 'Mudanças de última hora'), changes)));
  });
}
