import { isValidBRPhone, maskPhone, phoneDigits, formatDuration, formatPrice, formatTime } from '../../lib/format';
import { C, isOwner, q, rpc, supabase } from './ctx';
import { h } from './dom';
import { conflictBanner, fetchAppts, freeSlotChips } from './appts';
import { banner, btn, errMsg, field, openPanel, select, setFieldError, toast } from './ui';
import { zonedToUtc, addDays } from './time';

export interface Svc { id: string; name: string; duration_min: number; price_cents: number; price_is_from: boolean; category_id: string; archived_at: string | null; sort: number }
export async function loadCatalog() {
  const [svcs, cats, links] = await Promise.all([
    q<Svc[]>(supabase.from('rn_services').select('id,name,duration_min,price_cents,price_is_from,category_id,archived_at,sort').order('sort')),
    q<{ id: string; name: string; sort: number }[]>(supabase.from('rn_service_categories').select('id,name,sort').order('sort')),
    q<{ professional_id: string; service_id: string }[]>(supabase.from('rn_professional_services').select('professional_id,service_id')),
  ]);
  return { svcs, cats, links };
}

// ---------------------------------------------------------------- new manual booking
export function openNewBooking(o: { date: string; proId?: string | null; onDone: (dateKey: string) => void }) {
  const c = C(), tz = c.tz;
  openPanel({ title: 'Novo agendamento', build: (p) => {
    const body = h('div', null, h('p', { class: 'muted' }, 'Carregando serviços…'));
    loadCatalog().then(({ svcs, cats, links }) => body.replaceChildren(form(p, svcs.filter((s) => !s.archived_at), cats, links)), (e) => body.replaceChildren(banner('error', errMsg(e))));
    return body;
  } });

  function form(p: { close: () => void }, svcs: Svc[], cats: { id: string; name: string }[], links: { professional_id: string; service_id: string }[]) {
    const pros = c.pros.filter((x) => x.active);
    const svc = h('select', { id: 'nb-svc' }, h('option', { value: '' }, 'Escolha o serviço'),
      cats.map((cat) => h('optgroup', { label: cat.name }, svcs.filter((s) => s.category_id === cat.id).map((s) => h('option', { value: s.id }, `${s.name} · ${formatDuration(s.duration_min)} · ${formatPrice(s.price_cents, s.price_is_from)}`))))) as HTMLSelectElement;
    const pro = h('select', { id: 'nb-pro', disabled: !isOwner() }) as HTMLSelectElement;
    const fillPros = () => {
      const ok = new Set(links.filter((l) => l.service_id === svc.value).map((l) => l.professional_id));
      const list = pros.filter((x) => !svc.value || ok.has(x.id)); const keep = pro.value || o.proId || (!isOwner() ? c.proId : '') || '';
      pro.replaceChildren(...list.map((x) => h('option', { value: x.id, selected: x.id === keep }, x.name)));
    };
    fillPros(); svc.addEventListener('change', fillPros);
    const date = h('input', { type: 'date', id: 'nb-date', value: o.date, required: true }) as HTMLInputElement;
    const time = h('input', { type: 'time', id: 'nb-time', step: 300, required: true }) as HTMLInputElement;
    const name = h('input', { id: 'nb-name', maxlength: 80, autocomplete: 'off', required: true }) as HTMLInputElement;
    const phone = h('input', { id: 'nb-phone', inputmode: 'tel', autocomplete: 'off', placeholder: '(11) 91234-5678', required: true }) as HTMLInputElement;
    const email = h('input', { id: 'nb-email', type: 'email', maxlength: 254 }) as HTMLInputElement;
    const note = h('textarea', { id: 'nb-note', rows: 2, maxlength: 500 }) as HTMLTextAreaElement;
    const f = { svc: field('Serviço', svc), pro: field('Profissional', pro), date: field('Data', date), time: field('Horário', time), name: field('Nome da cliente', name),
      phone: field('WhatsApp', phone), email: field('E-mail (opcional)', email), note: field('Observação (opcional)', note) };
    const known = h('p', { class: 'field__hint', 'aria-live': 'polite' });
    phone.addEventListener('input', async () => {
      phone.value = maskPhone(phone.value); known.textContent = '';
      if (!isValidBRPhone(phone.value)) return;
      try {
        const rows = await q<{ name: string }[]>(supabase.from('rn_customers').select('name').eq('phone_e164', '+55' + phoneDigits(phone.value)).limit(1));
        if (rows[0]) { known.textContent = `Cliente já cadastrada: ${rows[0].name}.`; if (!name.value) name.value = rows[0].name; }
      } catch { /* lookup is a convenience only */ }
    });
    const msg = h('div'); const slot = h('div', { class: 'slotbox' });
    const submit = async (sb: HTMLButtonElement) => {
      msg.replaceChildren(); slot.replaceChildren();
      const errs: [HTMLElement, string][] = [];
      if (!svc.value) errs.push([f.svc, 'Escolha o serviço.']); if (!pro.value) errs.push([f.pro, 'Escolha a profissional.']);
      if (!date.value) errs.push([f.date, 'Informe a data.']); if (!time.value) errs.push([f.time, 'Informe o horário.']);
      if (name.value.trim().length < 2) errs.push([f.name, 'Digite o nome (2 a 80 caracteres).']); if (!isValidBRPhone(phone.value)) errs.push([f.phone, 'Digite um WhatsApp com DDD, ex.: (11) 91234-5678.']);
      for (const w of Object.values(f)) setFieldError(w, '');
      if (errs.length) { errs.forEach(([w, t]) => setFieldError(w, t)); msg.replaceChildren(banner('error', `Confira ${errs.length} campo${errs.length > 1 ? 's' : ''}.`)); errs[0][0].querySelector<HTMLElement>('input,select')?.focus(); return; }
      sb.disabled = true;
      try {
        const r = await rpc<any>('rn_admin_create_booking', { p_service: svc.value, p_professional: pro.value, p_start: zonedToUtc(date.value, time.value, tz).toISOString(),
          p_name: name.value, p_phone: phone.value, p_email: email.value || null, p_note: note.value || null });
        if (r?.error === 'validation') { const w = ({ name: f.name, phone: f.phone, email: f.email, note: f.note } as Record<string, HTMLElement>)[r.field]; if (w) setFieldError(w, r.message); msg.replaceChildren(banner('error', r.message)); return; }
        if (r?.error) {
          const proName = pros.find((x) => x.id === pro.value)?.name ?? 'a profissional';
          msg.replaceChildren(conflictBanner(r, tz, { proName,
            onFree: async () => slot.replaceChildren(await freeSlotChips(svc.value, pro.value, date.value, tz, (t) => { time.value = t; time.focus(); })),
            onOtherPro: isOwner() ? () => pro.focus() : undefined })); (msg.querySelector('button') as HTMLElement | null)?.focus(); return;
        }
        toast(`Agendado: ${name.value.trim()} às ${time.value}`); p.close(); o.onDone(date.value);
      } catch (e) { msg.replaceChildren(banner('error', errMsg(e))); } finally { sb.disabled = false; }
    };
    const sbtn = btn('Agendar', submit, 'btn--primary');
    return h('form', { novalidate: true, on: { submit: (e: Event) => { e.preventDefault(); sbtn.click(); } } }, msg, f.svc, f.pro, h('div', { class: 'grid2' }, f.date, f.time), slot, f.name, f.phone, known, f.email, f.note,
      h('div', { class: 'dlg__actions' }, h('button', { type: 'button', class: 'btn btn--ghost', on: { click: () => p.close() } }, 'Voltar'), sbtn));
  }
}

// ---------------------------------------------------------------- block time
const REASONS = ['Almoço', 'Pausa', 'Compromisso', 'Outro'];
export function openBlock(o: { date: string; proId?: string | null; onDone: () => void }) {
  const c = C(), tz = c.tz;
  openPanel({ title: 'Bloquear horário', build: (p) => {
    const pros = c.pros.filter((x) => x.active);
    const pro = select([...pros.map((x) => ({ value: x.id, label: x.name })), ...(isOwner() ? [{ value: '', label: 'Todo o estúdio' }] : [])], o.proId ?? (!isOwner() ? c.proId ?? '' : pros[0]?.id ?? ''), { id: 'bl-pro', disabled: !isOwner() }) as HTMLSelectElement;
    const date = h('input', { type: 'date', id: 'bl-date', value: o.date }) as HTMLInputElement;
    const from = h('input', { type: 'time', id: 'bl-from', value: '12:00', step: 300 }) as HTMLInputElement;
    const to = h('input', { type: 'time', id: 'bl-to', value: '13:00', step: 300 }) as HTMLInputElement;
    const reason = select(REASONS.map((r) => ({ value: r, label: r })), 'Almoço', { id: 'bl-reason' }) as HTMLSelectElement;
    const other = h('input', { id: 'bl-other', maxlength: 150 }) as HTMLInputElement;
    const rep = select([{ value: '0', label: 'Não' }, { value: '4', label: 'Toda semana, por 4 semanas' }, { value: '8', label: 'Toda semana, por 8 semanas' }, { value: '12', label: 'Toda semana, por 12 semanas' }], '0', { id: 'bl-rep' }) as HTMLSelectElement;
    const fOther = field('Qual?', other); fOther.hidden = true;
    reason.addEventListener('change', () => { fOther.hidden = reason.value !== 'Outro'; });
    const warn = h('div', { 'aria-live': 'polite' }); const msg = h('div');
    const fFrom = field('Início', from), fTo = field('Fim', to);
    let overlaps = 0;
    const check = async () => {
      warn.replaceChildren(); overlaps = 0;
      if (!date.value || !from.value || !to.value || to.value <= from.value) return;
      try {
        const rows = (await fetchAppts(zonedToUtc(date.value, from.value, tz), zonedToUtc(date.value, to.value, tz))).filter((a) => ['pending', 'confirmed', 'arrived'].includes(a.status) && (!pro.value || a.professional_id === pro.value));
        overlaps = rows.length;
        if (rows.length) warn.replaceChildren(banner('warn', `Há ${rows.length} atendimento${rows.length > 1 ? 's' : ''} nesse período (${rows.map((a) => `${a.rn_customers.name}, ${formatTime(a.start_at, tz)}`).join('; ')}). Remarque antes de bloquear.`));
      } catch { /* the server still reports affected appointments */ }
    };
    [pro, date, from, to].forEach((e) => e.addEventListener('change', check)); void check();
    const sb = btn('Bloquear', async () => {
      msg.replaceChildren(); setFieldError(fTo, '');
      if (!date.value || !from.value || !to.value) { msg.replaceChildren(banner('error', 'Informe data, início e fim.')); return; }
      if (to.value <= from.value) { setFieldError(fTo, 'O fim precisa ser depois do início.'); fTo.querySelector('input')?.focus(); return; }
      if (overlaps) { warn.querySelector('.banner')?.scrollIntoView?.({ block: 'nearest' }); return; }
      const label = reason.value === 'Outro' ? other.value.trim() || 'Bloqueio' : reason.value; let ok = 0;
      try {
        for (let w = 0; w < Math.max(1, Number(rep.value)); w += 1) {
          const day = addDays(date.value, 7 * w);
          const r = await rpc<any>('rn_block_time', { p_professional: pro.value || null, p_from: zonedToUtc(day, from.value, tz).toISOString(), p_to: zonedToUtc(day, to.value, tz).toISOString(), p_reason: label, p_kind: 'block' });
          if (r?.affected_appointments) { msg.replaceChildren(banner('warn', `Bloqueio criado em ${day.split('-').reverse().join('/')}, mas há ${r.affected_appointments} atendimento(s) nesse período. Remarque.`)); }
          ok += 1;
        }
        toast(ok > 1 ? `${ok} bloqueios criados` : 'Horário bloqueado'); p.close(); o.onDone();
      } catch (e) { msg.replaceChildren(banner('error', ok ? `${ok} bloqueio(s) criado(s) antes do erro: ${errMsg(e)}` : errMsg(e))); }
    }, 'btn--primary');
    return h('form', { novalidate: true, on: { submit: (e: Event) => { e.preventDefault(); sb.click(); } } }, msg,
      field('Profissional', pro), field('Data', date), h('div', { class: 'grid2' }, fFrom, fTo), field('Motivo', reason), fOther, field('Repetir', rep), warn,
      h('p', { class: 'muted small' }, 'Bloqueios não aparecem no agendamento online.'),
      h('div', { class: 'dlg__actions' }, h('button', { type: 'button', class: 'btn btn--ghost', on: { click: () => p.close() } }, 'Voltar'), sb));
  } });
}

