import { formatDuration, formatLongDate, formatShortDay, formatTime } from '../../lib/format';
import { C, isOwner, q, rpc, supabase, type Status } from '../lib/ctx';
import { h, icon } from '../lib/dom';
import { KIND_LABEL, fetchAppts, fetchBlocks, openAppointment, type Appt, type Block, actionsFor, changeStatus } from '../lib/appts';
import { openBlock, openNewBooking } from '../lib/forms';
import { ACTIVE, STATUS, STATUS_ORDER, chip, confirmDialog, empty, load, toastError, btn } from '../lib/ui';
import { addDays, dayRange, hhmm, minutesOfDay, mondayOf, todayKey, toMin, weekdayOf, zonedToUtc } from '../lib/time';
import { go, type Route } from '../router';

const PX = 1.2;                         // pixels per minute (72 px per hour)
const DEFAULT_ST: Status[] = ['pending', 'confirmed', 'arrived', 'completed', 'no_show'];   // canceled hidden by default

interface View { d: string; v: 'day' | 'week'; pros: string[]; st: Status[] }
function readView(r: Route): View {
  const tz = C().tz; const own = !isOwner();
  const st = r.q.get('st') === 'all' ? [...STATUS_ORDER] : (r.q.get('st')?.split(',').filter((x) => x in STATUS) as Status[] | undefined) ?? DEFAULT_ST;
  const d = r.q.get('d') === 'hoje' || !/^\d{4}-\d\d-\d\d$/.test(r.q.get('d') ?? '') ? todayKey(tz) : r.q.get('d')!;
  const pros = own ? [C().proId ?? ''] : (r.q.get('pro')?.split(',').filter(Boolean) ?? []);
  return { d, v: r.q.get('v') === 'week' ? 'week' : 'day', pros, st: st.length ? st : DEFAULT_ST };
}
const href = (v: View, patch: Partial<View> & { stAll?: boolean } = {}) => {
  const n = { ...v, ...patch }; const p = new URLSearchParams({ d: n.d, v: n.v });
  if (n.pros.length && isOwner()) p.set('pro', n.pros.join(',')); if (patch.stAll) p.set('st', 'all'); else if (n.st.join() !== DEFAULT_ST.join()) p.set('st', n.st.join());
  return `#/agenda?${p}`;
};

interface Col { key: string; title: string; sub: string; today?: boolean; items: Appt[]; blocks: Block[]; work: [number, number][] | null; breaks: [number, number][]; closed?: boolean }

export async function agendaView(root: HTMLElement, route: Route) {
  const c = C(), tz = c.tz; const v = readView(route);
  const mobile = matchMedia('(max-width: 899px)').matches;
  const days = v.v === 'week' && !mobile ? 7 : 1; const first = days === 7 ? mondayOf(v.d) : v.d;
  const refresh = () => void agendaView(root, route);

  const rangeSpan = dayRange(first, tz, days);
  const data = async () => {
    const [appts, blocks, rules, hours] = await Promise.all([
      fetchAppts(rangeSpan.from, rangeSpan.to), fetchBlocks(rangeSpan.from, rangeSpan.to),
      q<any[]>(supabase.from('rn_work_rules').select('professional_id,weekday,starts,ends,kind')),
      q<any[]>(supabase.from('rn_studio_hours').select('weekday,opens,closes'))]);
    return { appts, blocks, rules, hours };
  };
  const proIds = (v.pros.length ? v.pros : c.pros.filter((p) => p.active).map((p) => p.id));
  const visPros = c.pros.filter((p) => proIds.includes(p.id));

  const bar = toolbar(v, first, days, mobile, refresh);
  const body = h('div', { class: 'ag__body' });
  root.replaceChildren(bar, body);
  await load(body, async () => {
    const { appts, blocks, rules, hours } = await data();
    const shown = appts.filter((a) => v.st.includes(a.status) && proIds.includes(a.professional_id));
    const cols: Col[] = [];
    const work = (pro: string, wd: number) => {
      const w = rules.filter((r) => r.professional_id === pro && r.weekday === wd && r.kind === 'work').map((r): [number, number] => [toMin(r.starts), toMin(r.ends)]);
      const hr = hours.filter((r) => r.weekday === wd).map((r): [number, number] => [toMin(r.opens), toMin(r.closes)]);
      return w.flatMap(([a, b]) => hr.map(([x, y]): [number, number] => [Math.max(a, x), Math.min(b, y)]).filter(([x, y]) => y > x));
    };
    const brk = (pro: string, wd: number) => rules.filter((r) => r.professional_id === pro && r.weekday === wd && r.kind === 'break').map((r): [number, number] => [toMin(r.starts), toMin(r.ends)]);
    const mine = (b: Block, pro: string | null) => b.professional_id === null || b.professional_id === pro;
    if (days === 1) {
      const wd = weekdayOf(first);
      for (const p of visPros) cols.push({ key: p.id, title: p.name, sub: sub(shown.filter((a) => a.professional_id === p.id)), items: shown.filter((a) => a.professional_id === p.id),
        blocks: blocks.filter((b) => mine(b, p.id)), work: work(p.id, wd), breaks: brk(p.id, wd) });
    } else {
      for (let i = 0; i < 7; i++) {
        const dk = addDays(first, i), r = dayRange(dk, tz); const wd = weekdayOf(dk);
        const items = shown.filter((a) => new Date(a.start_at) >= r.from && new Date(a.start_at) < r.to);
        const ws = visPros.flatMap((p) => work(p.id, wd));
        cols.push({ key: dk, title: formatShortDay(zonedToUtc(dk, '12:00', tz), tz), sub: sub(items), today: dk === todayKey(tz), items, work: ws.length ? ws : null, closed: !ws.length, breaks: [],
          blocks: blocks.filter((b) => b.from < r.to && b.to > r.from && (b.professional_id === null || proIds.includes(b.professional_id))) });
      }
    }
    const node = h('div', null);
    if (!appts.length && !blocks.length && days === 1) node.append(empty('Nenhum atendimento neste dia.', undefined, btn('Novo agendamento', () => openNewBooking({ date: first, proId: v.pros[0], onDone: (d) => go(href(v, { d })) }), 'btn--primary')));
    if (mobile) node.append(listView(first, shown, blocks, v, refresh));
    else node.append(gridView(cols, first, days, tz, refresh, days === 7 ? (k) => go(href(v, { d: k, v: 'day' })) : undefined, days === 7), legend());
    return node;
  });
}
const sub = (items: Appt[]) => { const n = items.filter((a) => a.status !== 'canceled').length; return `${n} atendimento${n === 1 ? '' : 's'}`; };

function toolbar(v: View, first: string, days: number, mobile: boolean, refresh: () => void) {
  const c = C(), tz = c.tz;
  const step = days === 7 ? 7 : 1;
  const title = days === 7 ? `${formatShortDay(zonedToUtc(first, '12:00', tz), tz)} – ${formatShortDay(zonedToUtc(addDays(first, 6), '12:00', tz), tz)}` : (() => { const s = formatLongDate(zonedToUtc(first, '12:00', tz), tz); return s[0].toUpperCase() + s.slice(1); })();
  const nav = h('div', { class: 'ag__nav', role: 'group', 'aria-label': 'Navegar no calendário' },
    h('a', { class: 'btn btn--secondary btn--icon', href: href(v, { d: addDays(first, -step) }), 'aria-label': days === 7 ? 'Semana anterior' : 'Dia anterior' }, icon('chevL')),
    h('a', { class: 'btn btn--secondary', href: href(v, { d: todayKey(tz) }) }, 'Hoje'),
    h('a', { class: 'btn btn--secondary btn--icon', href: href(v, { d: addDays(first, step) }), 'aria-label': days === 7 ? 'Próxima semana' : 'Próximo dia' }, icon('chevR')),
    h('h2', { class: 'ag__title', 'aria-live': 'polite' }, title));
  const seg = mobile ? null : h('div', { class: 'seg', role: 'group', 'aria-label': 'Visualização' },
    h('a', { href: href(v, { v: 'day' }), 'aria-current': v.v === 'day' ? 'true' : null, class: 'seg__b' }, 'Dia'), h('a', { href: href(v, { v: 'week' }), 'aria-current': v.v === 'week' ? 'true' : null, class: 'seg__b' }, 'Semana'));
  const proMenu = isOwner() && c.pros.length > 1 ? menu(`Profissionais: ${v.pros.length ? v.pros.length : 'Todas'} ${v.pros.length ? '' : `(${c.pros.filter((p) => p.active).length})`}`.trim(), c.pros.filter((p) => p.active).map((p) => ({ value: p.id, label: p.name, on: !v.pros.length || v.pros.includes(p.id) })),
    (vals) => go(href(v, { pros: vals.length === c.pros.filter((p) => p.active).length ? [] : vals }))) : null;
  const stMenu = menu(`Status: ${v.st.length === STATUS_ORDER.length ? 'Todos' : v.st.length === DEFAULT_ST.length && v.st.join() === DEFAULT_ST.join() ? 'Sem cancelados' : v.st.length}`,
    STATUS_ORDER.map((s) => ({ value: s, label: `${STATUS[s].glyph} ${STATUS[s].label}`, on: v.st.includes(s) })), (vals) => go(href(v, { st: vals as Status[], stAll: vals.length === STATUS_ORDER.length })));
  const actions = h('div', { class: 'ag__actions' },
    btn('Bloquear horário', () => openBlock({ date: first, proId: v.pros[0], onDone: refresh }), 'btn--secondary'),
    btn(mobile ? [icon('plus'), h('span', { class: 'sr' }, 'Novo agendamento')] : 'Novo agendamento', () => openNewBooking({ date: first, proId: v.pros[0], onDone: (d) => go(href(v, { d })) }), 'btn--primary', { 'aria-label': mobile ? 'Novo agendamento' : null }));
  return h('div', { class: 'ag__bar' }, nav, h('div', { class: 'ag__filters' }, seg, proMenu, stMenu), actions);
}

/** <details> multi-select with checkboxes; applies on every change */
function menu(label: string, opts: { value: string; label: string; on: boolean }[], apply: (vals: string[]) => void) {
  const boxes = opts.map((o) => h('label', { class: 'check' }, h('input', { type: 'checkbox', value: o.value, checked: o.on }), h('span', null, o.label)));
  const d = h('details', { class: 'menu' }, h('summary', { class: 'btn btn--secondary' }, label), h('div', { class: 'menu__pop' }, boxes,
    h('button', { type: 'button', class: 'btn btn--primary btn--sm', on: { click: () => { const vals = boxes.map((b) => b.querySelector('input')!).filter((i) => i.checked).map((i) => i.value); if (vals.length) apply(vals); } } }, 'Aplicar')));
  d.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Escape') { d.open = false; d.querySelector('summary')?.focus(); } });
  return d;
}

function legend() {
  return h('ul', { class: 'legend', 'aria-label': 'Legenda de status' }, STATUS_ORDER.map((s) => h('li', null, chip(s))),
    h('li', null, h('span', { class: 'chip chip--block' }, icon('lock', 12), ' Bloqueado')));
}

// ---------------------------------------------------------------- desktop grid (day: columns = professionals; week: columns = days)
function gridView(cols: Col[], first: string, days: number, tz: string, refresh: () => void, onHead?: (k: string) => void, showPro = false) {
  const all = cols.flatMap((c) => [...c.items.map((a): [number, number] => [minutesOfDay(a.start_at, tz), minutesOfDay(a.end_at, tz) || 1440]), ...(c.work ?? [])]);
  let lo = Math.min(8 * 60, ...all.map((x) => x[0])), hi = Math.max(19 * 60, ...all.map((x) => x[1]));
  lo = Math.floor(lo / 60) * 60; hi = Math.ceil(hi / 60) * 60;
  const H = (hi - lo) * PX;
  const timeCol = h('div', { class: 'tg__time', style: { height: `${H}px` }, 'aria-hidden': 'true' });
  for (let m = lo; m < hi; m += 60) timeCol.append(h('span', { style: { top: `${(m - lo) * PX}px` } }, hhmm(m)));
  const grid = h('div', { class: 'tg', role: 'group', 'aria-label': 'Agenda', style: { '--cols': String(cols.length) } });
  const head = h('div', { class: 'tg__head' }, h('div', { class: 'tg__corner' }), cols.map((c) => {
    const inner = [h('strong', null, c.title), h('span', { class: 'muted small' }, c.sub)];
    return onHead ? h('a', { class: `tg__h ${c.today ? 'is-today' : ''}`, href: '#', on: { click: (e: Event) => { e.preventDefault(); onHead(c.key); } } }, inner) : h('div', { class: 'tg__h' }, inner);
  }));
  const body = h('div', { class: 'tg__body' }, timeCol, cols.map((col) => {
    const el = h('div', { class: `tg__col ${col.closed ? 'is-closed' : ''}`, style: { height: `${H}px` }, role: 'list', 'aria-label': col.title });
    for (let m = lo; m < hi; m += 15) el.append(h('i', { class: m % 60 === 0 ? 'ln ln--h' : 'ln', style: { top: `${(m - lo) * PX}px` } }));
    const off = invert(col.work ?? [], lo, hi);
    for (const [a, b] of off) el.append(h('div', { class: 'off', style: { top: `${(a - lo) * PX}px`, height: `${(b - a) * PX}px` } }, b - a >= 45 ? h('span', null, col.closed ? 'Fechado' : 'Fora do expediente') : null));
    for (const [a, b] of col.breaks) el.append(h('div', { class: 'hatch', style: { top: `${(a - lo) * PX}px`, height: `${(b - a) * PX}px` } }, h('span', null, icon('lock', 12), ' Pausa')));
    for (const b of col.blocks) {
      const dayStart = zonedToUtc(days === 1 ? first : col.key, '00:00', tz).getTime();
      const a = Math.max(lo, (b.from.getTime() - dayStart) / 60000), z = Math.min(hi, (b.to.getTime() - dayStart) / 60000);
      if (z <= a) continue;
      el.append(h('button', { type: 'button', class: `hatch hatch--btn kind-${b.kind}`, style: { top: `${(a - lo) * PX}px`, height: `${(z - a) * PX}px` }, on: { click: () => openBlockInfo(b, refresh) },
        'aria-label': `${KIND_LABEL[b.kind]}${b.reason ? ': ' + b.reason : ''}, ${hhmm(a)} a ${hhmm(z)}` }, h('span', null, icon('lock', 12), ` ${b.reason ?? KIND_LABEL[b.kind]} · ${hhmm(a)}–${hhmm(z)}`)));
    }
    if (col.today || (days === 1 && first === todayKey(tz))) { const n = minutesOfDay(new Date(), tz); if (n >= lo && n <= hi) el.append(h('div', { class: 'now', style: { top: `${(n - lo) * PX}px` }, 'aria-hidden': 'true' })); }
    // lanes for overlapping (e.g. canceled next to a new booking)
    const sorted = [...col.items].sort((x, y) => +new Date(x.start_at) - +new Date(y.start_at)); const lanes: number[] = [];
    const laneOf = new Map<string, number>(); for (const a of sorted) { const s = +new Date(a.start_at); let l = lanes.findIndex((e) => e <= s); if (l < 0) { l = lanes.length; lanes.push(0); } lanes[l] = +new Date(a.end_at); laneOf.set(a.id, l); }
    for (const a of sorted) {
      const s = minutesOfDay(a.start_at, tz), e = Math.max(s + 15, (minutesOfDay(a.end_at, tz) || 1440)); const l = laneOf.get(a.id)!, n = Math.max(1, lanes.length);
      el.append(h('button', { type: 'button', role: 'listitem', class: `appt st-${a.status}`, style: { top: `${(s - lo) * PX}px`, height: `${(e - s) * PX - 2}px`, left: `calc(${(l / n) * 100}% + 2px)`, width: `calc(${100 / n}% - 4px)` },
        'data-id': a.id, 'aria-label': `${a.rn_customers.name}, ${a.service_name}, ${formatTime(a.start_at, tz)} a ${formatTime(a.end_at, tz)}, ${STATUS[a.status].label}`, on: { click: () => openAppointment(a, refresh) } },
        h('strong', null, a.rn_customers.name), h('span', { class: 'appt__svc' }, a.service_name), h('span', { class: 'num' }, `${formatTime(a.start_at, tz)}–${formatTime(a.end_at, tz)}${showPro ? ' · ' + a.rn_professionals.name.split(' ')[0] : ''}`),
        h('span', { class: 'appt__chip' }, chip(a.status))));
    }
    return el;
  }));
  grid.append(head, body);
  return h('div', { class: 'tgw' }, grid);
}
function invert(ranges: [number, number][], lo: number, hi: number): [number, number][] {
  const m = [...ranges].sort((a, b) => a[0] - b[0]); const out: [number, number][] = []; let cur = lo;
  for (const [a, b] of m) { if (a > cur) out.push([cur, Math.min(a, hi)]); cur = Math.max(cur, b); }
  if (cur < hi) out.push([cur, hi]); return out.filter(([a, b]) => b > a);
}
async function openBlockInfo(b: Block, refresh: () => void) {
  const c = C(); const can = isOwner() || (b.kind === 'block' && b.professional_id === c.proId);
  const what = `${b.reason ?? KIND_LABEL[b.kind]} · ${formatTime(b.from, c.tz)}–${formatTime(b.to, c.tz)}.`;
  if (!can) { await confirmDialog({ title: KIND_LABEL[b.kind], message: `${what} Só a dona remove este item.`, confirm: 'Entendi' }); return; }
  const r = await confirmDialog({ title: KIND_LABEL[b.kind], danger: true, confirm: 'Remover', message: `${what} Remover libera o horário no agendamento online.` });
  if (!r) return;
  try { await rpc('rn_unblock_time', { p_id: b.id }); refresh(); } catch (e) { toastError(e); }
}

// ---------------------------------------------------------------- compact mobile list
function listView(day: string, appts: Appt[], blocks: Block[], v: View, refresh: () => void) {
  const c = C(), tz = c.tz; const now = Date.now();
  const active = appts.filter((a) => ACTIVE.includes(a.status));
  const next = active.find((a) => new Date(a.end_at).getTime() > now && a.status !== 'arrived') ?? active.find((a) => a.status === 'arrived');
  const cnt = (s: Status) => appts.filter((a) => a.status === s).length;
  const totals = h('p', { class: 'totals' }, [`${appts.filter((a) => a.status !== 'canceled').length} hoje`, `${cnt('confirmed')} confirmados`, `${cnt('pending')} aguardando`, `${cnt('arrived')} chegaram`, `${cnt('canceled')} cancelados`].map((t) => h('span', null, t)));
  const nextCard = next ? h('section', { class: 'next', 'aria-label': 'Próximo atendimento' },
    h('p', { class: 'next__k' }, new Date(next.start_at).getTime() > now ? `Próximo · em ${rel(new Date(next.start_at).getTime() - now)}` : 'Em atendimento'),
    h('p', { class: 'next__t' }, `${formatTime(next.start_at, tz)} ${next.rn_customers.name}`), h('p', null, `${next.service_name} · com ${next.rn_professionals.name}`), h('p', null, chip(next.status)),
    h('div', { class: 'row' }, ...actionsFor(next).filter((a) => a.key === 'arrive' && !a.off).map((a) => btn(a.label, async () => { await changeStatus(next, a, refresh); }, 'btn--light')))) : null;
  const rows: { at: number; node: HTMLElement }[] = [];
  for (const a of appts) rows.push({ at: +new Date(a.start_at), node: h('li', null, h('button', { type: 'button', class: `row72 st-${a.status}`, on: { click: () => openAppointment(a, refresh) } },
    h('span', { class: 'num row72__t' }, formatTime(a.start_at, tz)), h('span', { class: 'row72__m' }, h('strong', { class: a.status === 'canceled' ? 'strike' : '' }, a.rn_customers.name), h('span', null, `${a.service_name} · ${a.rn_professionals.name}`)), chip(a.status))) });
  for (const b of blocks) rows.push({ at: b.from.getTime(), node: h('li', null, h('div', { class: 'row72 row72--block' }, h('span', { class: 'num row72__t' }, formatTime(b.from, tz)),
    h('span', { class: 'row72__m' }, h('strong', null, icon('lock', 12), ` ${b.reason ?? KIND_LABEL[b.kind]}`), h('span', null, `${formatTime(b.from, tz)}–${formatTime(b.to, tz)}${b.professional_id ? ' (' + (c.pros.find((p) => p.id === b.professional_id)?.name ?? '') + ')' : ''}`)))) });
  rows.sort((a, b) => a.at - b.at);
  const chips = isOwner() && c.pros.length > 1 ? h('div', { class: 'chips', role: 'group', 'aria-label': 'Filtrar por profissional' }, [{ id: '', n: 'Todas' }, ...c.pros.filter((p) => p.active).map((p) => ({ id: p.id, n: p.name.split(' ')[0] }))].map((p) =>
    h('a', { class: 'chipbtn', href: href(v, { pros: p.id ? [p.id] : [] }), 'aria-current': (v.pros[0] ?? '') === p.id ? 'true' : null }, p.n))) : null;
  return h('div', { class: 'mlist' }, nextCard, totals, chips, rows.length ? h('ul', { class: 'rows' }, rows.map((r) => r.node)) : empty('Dia livre por aqui.', 'Nenhum atendimento marcado.'));
}
const rel = (ms: number) => { const m = Math.round(ms / 60000); return m < 60 ? `${m} min` : formatDuration(m).replace('h', ' h ').trim(); };
