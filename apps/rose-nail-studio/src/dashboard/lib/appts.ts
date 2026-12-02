import { formatDate, formatDuration, formatE164, formatLongDate, formatPrice, formatTime, localDateKey, whatsappUrl } from '../../lib/format';
import { C, isOwner, q, rpc, supabase, toAppError, type Status } from './ctx';
import { h } from './dom';
import { STATUS, banner, btn, chip, confirmDialog, errMsg, field, openPanel, select, setFieldError, toast, toastError, type Panel } from './ui';
import { parseRange, zonedToUtc } from './time';

export interface Appt {
  id: string; customer_id: string; professional_id: string; service_id: string; service_name: string; duration_min: number;
  quoted_price_cents: number; price_is_from: boolean; start_at: string; end_at: string; status: Status; source: string; customer_note: string | null;
  rn_customers: { name: string; phone_e164: string; notes: string | null }; rn_professionals: { name: string };
}
export interface Block { id: string; professional_id: string | null; kind: 'block' | 'time_off' | 'holiday' | 'extra_work'; from: Date; to: Date; reason: string | null }
export const KIND_LABEL: Record<Block['kind'], string> = { block: 'Bloqueado', time_off: 'Folga', holiday: 'Feriado', extra_work: 'Horário extra' };
const APPT_SEL = 'id,customer_id,professional_id,service_id,service_name,duration_min,quoted_price_cents,price_is_from,start_at,end_at,status,source,customer_note,rn_customers(name,phone_e164,notes),rn_professionals(name)';

export async function fetchAppts(from: Date, to: Date): Promise<Appt[]> {
  return q<Appt[]>(supabase.from('rn_appointments').select(APPT_SEL).gte('start_at', from.toISOString()).lt('start_at', to.toISOString()).order('start_at'));
}
export async function fetchBlocks(from: Date, to: Date): Promise<Block[]> {
  const rows = await q<any[]>(supabase.from('rn_schedule_exceptions').select('id,professional_id,kind,period,reason').overlaps('period', `[${from.toISOString()},${to.toISOString()})`).order('created_at'));
  return rows.map((r) => { const [a, b] = parseRange(r.period); return { id: r.id, professional_id: r.professional_id, kind: r.kind, from: a, to: b, reason: r.reason }; });
}
export const maskPhone = (e164: string) => { const f = formatE164(e164); return f.replace(/^(\(\d\d\) \d)\d{3,4}(-\d{4})$/, '$1••••$2'); };

const FRIENDLY: [RegExp, string][] = [
  [/only allowed after the start/i, 'Só dá pra concluir ou marcar falta depois do horário de início.'],
  [/arrival can only/i, 'A chegada só pode ser marcada a partir de 2 horas antes do horário.'],
  [/invalid status transition/i, 'Essa mudança de status não é permitida para este agendamento.'],
];
export async function setStatus(id: string, to: Status, reason?: string): Promise<{ ok: true } | { error: string; message: string; alternatives?: any[] }> {
  try {
    const r = await rpc<any>('rn_set_status', { p_appt: id, p_to: to, p_reason: reason || null });
    return r?.error ? { error: r.error, message: r.message ?? 'Não foi possível alterar.' } : { ok: true };
  } catch (e) {
    const a = toAppError(e);
    if (a.code === 'P0001') return { error: 'transition', message: FRIENDLY.find(([re]) => re.test(a.message))?.[1] ?? 'Essa mudança de status não é permitida.' };
    throw a;
  }
}

interface Act { key: string; label: string; to?: Status; danger?: boolean; off?: string; undo?: boolean }
export function actionsFor(a: Appt): Act[] {
  const now = Date.now(), start = new Date(a.start_at).getTime(), tz = C().tz;
  const arriveOff = start - 2 * 3600e3 > now ? `Disponível a partir das ${formatTime(new Date(start - 2 * 3600e3), tz)}` : undefined;
  const doneOff = start > now ? `Disponível a partir das ${formatTime(a.start_at, tz)}` : undefined;
  switch (a.status) {
    case 'pending': return [{ key: 'confirm', label: 'Confirmar', to: 'confirmed' }, { key: 'arrive', label: 'Marcar chegada', to: 'arrived', off: arriveOff }, { key: 'move', label: 'Remarcar' }, { key: 'cancel', label: 'Cancelar', to: 'canceled', danger: true }];
    case 'confirmed': return [{ key: 'arrive', label: 'Marcar chegada', to: 'arrived', off: arriveOff }, { key: 'complete', label: 'Concluir', to: 'completed', off: doneOff }, { key: 'move', label: 'Remarcar' },
      { key: 'noshow', label: 'Não compareceu', to: 'no_show', off: doneOff }, { key: 'cancel', label: 'Cancelar', to: 'canceled', danger: true }];
    case 'arrived': return [{ key: 'complete', label: 'Concluir', to: 'completed', off: doneOff }, { key: 'undo-arrive', label: 'Desfazer chegada', to: 'confirmed' }, { key: 'cancel', label: 'Cancelar', to: 'canceled', danger: true }];
    default: return isOwner() ? [{ key: 'reopen', label: 'Reabrir agendamento', to: 'confirmed' }] : [];
  }
}
const DONE_MSG: Partial<Record<Status, string>> = { confirmed: 'Confirmado', arrived: 'Chegada marcada', completed: 'Marcado como concluído', no_show: 'Marcado como não compareceu', canceled: 'Agendamento cancelado' };

/** Runs a status change with confirmation for cancel, friendly errors and an Undo toast (8 s) where the database allows going back. */
export async function changeStatus(a: Appt, act: Act, done: () => void): Promise<boolean> {
  let reason: string | undefined;
  if (act.to === 'canceled') {
    const c = await confirmDialog({ title: 'Cancelar agendamento', danger: true, confirm: 'Cancelar horário', reason: { label: 'Motivo (opcional)' },
      message: `Cancelar o horário de ${a.rn_customers.name} às ${formatTime(a.start_at, C().tz)}? A cliente não é avisada automaticamente.` });
    if (!c) return false; reason = c.reason;
  }
  try {
    const r = await setStatus(a.id, act.to!, reason);
    if ('error' in r) { toast(r.message, { kind: 'error', ms: 8000 }); return false; }
  } catch (e) { toastError(e); return false; }
  const canUndo = (a.status === 'confirmed' || a.status === 'arrived') && act.to !== 'confirmed' && (act.to === 'arrived' || isOwner());
  toast(`${DONE_MSG[act.to!] ?? 'Atualizado'}`, canUndo ? { action: { label: 'Desfazer', run: async () => {
    try { const u = await setStatus(a.id, 'confirmed'); if ('error' in u) toast(u.message, { kind: 'error' }); else toast('Alteração desfeita'); } catch (e) { toastError(e); } done(); } } } : {});
  done();
  return true;
}

const evText = (e: any, tz: string) => {
  const when = `${formatDate(e.at, tz)} ${formatTime(e.at, tz)}`;
  switch (e.event) {
    case 'created': return `Criado ${e.detail?.source === 'public' ? 'pelo site' : 'pelo painel'} em ${when}`;
    case 'status_changed': return `${when} · ${STATUS[e.from_status as Status]?.label} → ${STATUS[e.to_status as Status]?.label}`;
    case 'rescheduled': return `${when} · Remarcado de ${formatDate(e.old_start, tz)} ${formatTime(e.old_start, tz)}`;
    case 'professional_changed': return `${when} · Profissional alterada`;
    default: return `${when} · Observação alterada`;
  }
};

export function openAppointment(a: Appt, done: () => void): Panel {
  const tz = C().tz;
  return openPanel({ title: 'Atendimento', kind: 'drawer', build: (p) => {
    const hist = h('ol', { class: 'hist' }, h('li', null, 'Carregando histórico…'));
    q<any[]>(supabase.from('rn_appointment_events').select('at,event,from_status,to_status,old_start,detail').eq('appointment_id', a.id).order('at')).then(
      (rows) => hist.replaceChildren(...rows.map((e) => h('li', null, evText(e, tz)))), () => hist.replaceChildren(h('li', null, 'Não foi possível carregar o histórico.')));
    const notes = h('textarea', { id: 'cn', rows: 3, maxlength: 1000 }, a.rn_customers.notes ?? '') as HTMLTextAreaElement;
    const wa = whatsappUrl(a.rn_customers.phone_e164, 'Olá! Aqui é do Rosé Nail Studio.');
    const acts = actionsFor(a);
    const run = async (act: Act) => {
      if (act.key === 'move') { p.close(); openReschedule(a, done); return; }
      if (await changeStatus(a, act, done)) p.close();
    };
    return [
      h('h3', { class: 'dp__name' }, a.rn_customers.name),
      h('p', { class: 'muted' }, maskPhone(a.rn_customers.phone_e164), wa && [' · ', h('a', { href: wa, target: '_blank', rel: 'noopener noreferrer' }, 'Abrir conversa')]),
      h('p', null, chip(a.status)),
      h('dl', { class: 'dl' },
        h('dt', null, 'Serviço'), h('dd', null, `${a.service_name} · ${formatDuration(a.duration_min)}`),
        h('dt', null, 'Valor cotado'), h('dd', { class: 'num' }, formatPrice(a.quoted_price_cents, a.price_is_from)),
        h('dt', null, 'Quando'), h('dd', null, `${formatLongDate(a.start_at, tz)}, ${formatTime(a.start_at, tz)}–${formatTime(a.end_at, tz)}`),
        h('dt', null, 'Profissional'), h('dd', null, a.rn_professionals.name),
        a.customer_note && [h('dt', null, 'Observação da cliente'), h('dd', null, a.customer_note)]),
      h('div', { class: 'dp__actions', role: 'group', 'aria-label': 'Ações rápidas' }, acts.map((act) => h('div', { class: 'dp__act' },
        btn(act.label, () => run(act), act.danger ? 'btn--danger-o' : act.key === 'confirm' || act.key === 'complete' || act.key === 'arrive' ? 'btn--primary' : 'btn--secondary', { disabled: !!act.off, 'data-act': act.key }),
        act.off && h('span', { class: 'muted small' }, act.off)))),
      !isOwner() ? null : a.status === 'completed' ? h('p', null, h('a', { href: `#/financeiro?a=${a.id}`, on: { click: () => p.close() } }, 'Registrar pagamento')) : null,
      h('section', null, h('h3', null, 'Notas internas'), field('Só a equipe vê. Máximo 1000 caracteres.', notes),
        btn('Salvar nota', async () => {
          try { await q(supabase.from('rn_customers').update({ notes: notes.value.trim() || null }).eq('id', a.customer_id)); a.rn_customers.notes = notes.value.trim() || null; toast('Nota salva'); } catch (e) { toastError(e); }
        })),
      h('section', null, h('h3', null, 'Histórico'), hist),
    ];
  } });
}

// ---------------------------------------------------------------- conflict banner (not an ephemeral toast)
export function conflictBanner(r: any, tz: string, opts: { proName: string; onFree: () => void; onOtherPro?: () => void }): HTMLElement {
  const text = r.conflict ? `Esse horário já está ocupado por ${r.conflict.customer_name} (${formatTime(r.conflict.start_at, tz)}) na agenda de ${opts.proName}.` : r.message;
  const b = banner('warn', h('p', { class: 'banner__t' }, text), h('div', { class: 'row' },
    btn(`Ver horários livres de ${opts.proName}`, opts.onFree, 'btn--secondary'), opts.onOtherPro && btn('Escolher outra profissional', opts.onOtherPro, 'btn--secondary')));
  return b;
}

/** free-slot chips for a service/professional/day; clicking one calls pick(time) */
export async function freeSlotChips(service: string, pro: string, dateKey: string, tz: string, pick: (hhmmText: string) => void): Promise<HTMLElement> {
  const rows = await rpc<any[]>('rn_get_availability', { p_service: service, p_professional: pro, p_from: dateKey, p_to: dateKey });
  const times = rows.map((r) => formatTime(r.slot_start, tz));
  if (!times.length) return h('p', { class: 'muted' }, 'Sem horários livres nesse dia para essa profissional.');
  return h('div', { class: 'chips', role: 'group', 'aria-label': 'Horários livres' }, times.map((t) => h('button', { type: 'button', class: 'chipbtn', on: { click: () => pick(t) } }, t)));
}

// ---------------------------------------------------------------- reschedule
export function openReschedule(a: Appt, done: () => void) {
  const c = C(), tz = c.tz;
  openPanel({ title: 'Remarcar atendimento', build: (p) => {
    const dKey = localDateKey(a.start_at, tz);
    const date = h('input', { type: 'date', id: 'rd', value: dKey, required: true }) as HTMLInputElement;
    const time = h('input', { type: 'time', id: 'rt', value: formatTime(a.start_at, tz), step: 300, required: true }) as HTMLInputElement;
    const pro = select(c.pros.filter((x) => x.active).map((x) => ({ value: x.id, label: x.name })), a.professional_id, { id: 'rp', disabled: !isOwner() }) as HTMLSelectElement;
    const slot = h('div', { class: 'slotbox' }); const msg = h('div', { 'aria-live': 'polite' });
    const fDate = field('Data', date), fTime = field('Horário', time), fPro = field('Profissional', pro, isOwner() ? undefined : 'Somente a dona troca a profissional.');
    const submit = async () => {
      msg.replaceChildren(); slot.replaceChildren();
      if (!date.value || !time.value) { setFieldError(fTime, 'Informe data e horário.'); return; }
      setFieldError(fTime, '');
      const start = zonedToUtc(date.value, time.value, tz);
      try {
        const r = await rpc<any>('rn_reschedule_appointment', { p_appt: a.id, p_new_start: start.toISOString(), p_new_professional: pro.value !== a.professional_id ? pro.value : null });
        if (r?.error) {
          const proName = c.pros.find((x) => x.id === pro.value)?.name ?? 'a profissional';
          msg.replaceChildren(conflictBanner(r, tz, { proName,
            onFree: async () => slot.replaceChildren(await freeSlotChips(a.service_id, pro.value, date.value, tz, (t) => { time.value = t; time.focus(); })),
            onOtherPro: isOwner() ? () => pro.focus() : undefined }));
          return;
        }
        toast('Atendimento remarcado'); p.close(); done();
      } catch (e) { msg.replaceChildren(banner('error', errMsg(e))); }
    };
    return h('form', { novalidate: true, on: { submit: (e: Event) => { e.preventDefault(); void submit(); } } },
      h('p', { class: 'muted' }, `${a.rn_customers.name} · ${a.service_name}`), msg, fDate, fTime, fPro, slot,
      h('div', { class: 'dlg__actions' }, h('button', { type: 'button', class: 'btn btn--ghost', on: { click: () => p.close() } }, 'Voltar'), h('button', { type: 'submit', class: 'btn btn--primary' }, 'Remarcar')));
  } });
}
