import { formatDate, formatTime } from '../../lib/format';
import { C, q, reloadPros, rpc, supabase, type Pro } from '../lib/ctx';
import { h, icon } from '../lib/dom';
import { KIND_LABEL, fetchBlocks } from '../lib/appts';
import { banner, btn, empty, errMsg, field, load, openPanel, select, setFieldError, toast, toastError, confirmDialog } from '../lib/ui';
import { WEEKDAYS, addDays, hhmm, toMin, todayKey, zonedToUtc } from '../lib/time';
import type { Route } from '../router';

const ORDER = [1, 2, 3, 4, 5, 6, 0];
interface Rule { weekday: number; starts: string; ends: string; kind: 'work' | 'break' }
const NOTICE = 'Alterações de horário valem para a disponibilidade futura no agendamento online. Atendimentos já marcados não são cancelados.';

export async function teamView(root: HTMLElement, route: Route) {
  const sel = route.q.get('p') ?? (C().pros[0]?.id ?? 'estudio');
  const draw = () => teamView(root, route);
  await load(root, async () => {
    await reloadPros(); const pros = C().pros;
    const tabs = h('nav', { class: 'tabs', 'aria-label': 'Equipe' }, pros.map((p) => h('a', { href: `#/equipe?p=${p.id}`, 'aria-current': p.id === sel ? 'page' : null }, p.name, p.active ? null : ' (inativa)')),
      h('a', { href: '#/equipe?p=estudio', 'aria-current': sel === 'estudio' ? 'page' : null }, 'Horário do estúdio'), btn([icon('plus'), ' Nova profissional'], () => addPro(draw), 'btn--ghost'));
    const pro = pros.find((p) => p.id === sel);
    return h('div', null, tabs, sel === 'estudio' ? await studioPane(draw) : pro ? await proPane(pro, draw) : empty('Escolha uma profissional.'));
  });
}

function addPro(done: () => void) {
  openPanel({ title: 'Nova profissional', build: (p) => {
    const name = h('input', { id: 'np-name', maxlength: 60, autofocus: true }) as HTMLInputElement; const f = field('Nome', name); const msg = h('div');
    const ok = btn('Criar', async () => {
      if (name.value.trim().length < 2) { setFieldError(f, 'Digite o nome.'); name.focus(); return; }
      try { await q(supabase.from('rn_professionals').insert({ name: name.value.trim(), sort: (C().pros.at(-1)?.sort ?? 0) + 1, is_sample: false })); toast('Profissional criada. Defina serviços e horários.'); p.close(); done(); } catch (e) { msg.replaceChildren(banner('error', errMsg(e))); }
    }, 'btn--primary');
    return h('form', { novalidate: true, on: { submit: (e: Event) => { e.preventDefault(); ok.click(); } } }, msg, f, h('div', { class: 'dlg__actions' }, h('button', { type: 'button', class: 'btn btn--ghost', on: { click: () => p.close() } }, 'Voltar'), ok));
  } });
}

async function proPane(p: Pro, done: () => void) {
  const tz = C().tz;
  const [rules, svcs, links, blocks] = await Promise.all([
    q<any[]>(supabase.from('rn_work_rules').select('weekday,starts,ends,kind').eq('professional_id', p.id)),
    q<any[]>(supabase.from('rn_services').select('id,name,archived_at').is('archived_at', null).order('sort')),
    q<any[]>(supabase.from('rn_professional_services').select('service_id').eq('professional_id', p.id)),
    fetchBlocks(new Date(), new Date(Date.now() + 400 * 864e5)),
  ]);
  const name = h('input', { id: 'p-name', value: p.name, maxlength: 60 }) as HTMLInputElement; const bio = h('textarea', { id: 'p-bio', rows: 2, maxlength: 300 }, p.bio ?? '') as HTMLTextAreaElement;
  const active = h('input', { type: 'checkbox', checked: p.active }) as HTMLInputElement;
  const fName = field('Nome', name);
  const saveInfo = btn('Salvar dados', async () => {
    if (name.value.trim().length < 2) { setFieldError(fName, 'Digite o nome.'); name.focus(); return; } setFieldError(fName, '');
    try { await q(supabase.from('rn_professionals').update({ name: name.value.trim(), bio: bio.value.trim() || null, active: active.checked }).eq('id', p.id)); toast(active.checked ? 'Dados salvos' : 'Dados salvos. Profissional inativa não aparece no agendamento online.'); done(); } catch (e) { toastError(e); }
  }, 'btn--primary');
  const on = new Set(links.map((l) => l.service_id));
  const boxes = svcs.map((s) => ({ s, i: h('input', { type: 'checkbox', checked: on.has(s.id) }) as HTMLInputElement }));
  const saveSvc = btn('Salvar serviços', async () => {
    try {
      const want = boxes.filter((b) => b.i.checked).map((b) => b.s.id);
      const rm = boxes.filter((b) => !b.i.checked && on.has(b.s.id)).map((b) => b.s.id);
      if (rm.length) await q(supabase.from('rn_professional_services').delete().eq('professional_id', p.id).in('service_id', rm));
      const add = want.filter((id) => !on.has(id)); if (add.length) await q(supabase.from('rn_professional_services').insert(add.map((service_id) => ({ professional_id: p.id, service_id }))));
      toast('Serviços salvos. A disponibilidade futura foi atualizada.'); done();
    } catch (e) { toastError(e); }
  }, 'btn--primary');
  const editor = weekly(rules as Rule[], true); const hoursMsg = h('div', { 'aria-live': 'polite' });
  const saveHours = btn('Salvar horários', async () => {
    hoursMsg.replaceChildren(); const rows = editor.read(); if (!rows) return;
    try {
      const r = await rpc<any>('rn_set_work_rules', { p_pro: p.id, p_rows: rows }); if (r?.error) { hoursMsg.replaceChildren(banner('error', r.message)); return; }
      hoursMsg.replaceChildren(r.affected_future_appointments ? banner('warn', `Horários salvos. ${r.affected_future_appointments} agendamento(s) futuro(s) ficam fora do novo horário. Eles continuam marcados; remarque se precisar.`) : banner('ok', 'Horários salvos. Nenhum agendamento futuro foi afetado.'));
    } catch (e) { hoursMsg.replaceChildren(banner('error', errMsg(e))); }
  }, 'btn--primary');
  const mine = blocks.filter((b) => b.professional_id === p.id && b.kind !== 'block');
  return h('div', { class: 'stack' },
    h('section', { class: 'sect' }, h('h2', null, 'Dados'), fName, field('Apresentação (opcional)', bio), h('label', { class: 'check' }, active, h('span', null, 'Ativa (aparece no agendamento online)')),
      h('p', { class: 'muted small' }, p.user_id ? 'Tem login de equipe vinculado.' : 'Sem login de equipe. Logins são criados fora do painel (veja o README).'), saveInfo),
    h('section', { class: 'sect' }, h('h2', null, 'Serviços que faz'), banner('info', 'Mudar isto altera os horários oferecidos daqui para frente.'),
      svcs.length ? h('fieldset', { class: 'fs' }, h('legend', { class: 'sr' }, 'Serviços'), boxes.map((b) => h('label', { class: 'check' }, b.i, h('span', null, b.s.name)))) : empty('Nenhum serviço ativo.'), saveSvc),
    h('section', { class: 'sect' }, h('h2', null, 'Horário semanal e pausas'), banner('info', NOTICE), editor.el, hoursMsg, saveHours),
    h('section', { class: 'sect' }, h('h2', null, 'Folgas e exceções'), banner('info', 'Folgas e horários extras mudam a disponibilidade futura. Bloqueios curtos ficam na Agenda.'),
      exceptionList(mine, tz, done), btn('Adicionar folga ou horário extra', () => addException(p.id, done), 'btn--secondary')));
}

function exceptionList(list: { id: string; kind: any; from: Date; to: Date; reason: string | null }[], tz: string, done: () => void) {
  if (!list.length) return empty('Nenhuma folga ou exceção futura.');
  return h('ul', { class: 'rows' }, list.map((b) => h('li', null, h('div', { class: 'row72' }, h('span', { class: 'row72__m' }, h('strong', null, `${KIND_LABEL[b.kind as keyof typeof KIND_LABEL]}${b.reason ? ' · ' + b.reason : ''}`),
    h('span', { class: 'num' }, `${formatDate(b.from, tz)} ${formatTime(b.from, tz)} → ${formatDate(b.to, tz)} ${formatTime(b.to, tz)}`)),
    btn('Remover', async () => { const ok = await confirmDialog({ title: 'Remover', message: 'Remover libera esse período no agendamento online.', confirm: 'Remover', danger: true }); if (!ok) return;
      try { await rpc('rn_unblock_time', { p_id: b.id }); toast('Removido'); done(); } catch (e) { toastError(e); } }, 'btn--ghost')))));
}

function addException(proId: string | null, done: () => void) {
  const tz = C().tz;
  openPanel({ title: proId ? 'Folga ou horário extra' : 'Feriado ou fechamento', build: (p) => {
    const kinds = proId ? [{ value: 'time_off', label: 'Folga' }, { value: 'extra_work', label: 'Horário extra' }] : [{ value: 'holiday', label: 'Feriado / estúdio fechado' }, { value: 'extra_work', label: 'Horário extra do estúdio' }];
    const kind = select(kinds, kinds[0].value, { id: 'ex-kind' }) as HTMLSelectElement; const today = todayKey(tz);
    const d1 = h('input', { type: 'date', id: 'ex-d1', value: today }) as HTMLInputElement; const d2 = h('input', { type: 'date', id: 'ex-d2', value: today }) as HTMLInputElement;
    const all = h('input', { type: 'checkbox', checked: true }) as HTMLInputElement; const t1 = h('input', { type: 'time', id: 'ex-t1', value: '09:00' }) as HTMLInputElement; const t2 = h('input', { type: 'time', id: 'ex-t2', value: '18:00' }) as HTMLInputElement;
    const times = h('div', { class: 'grid2', hidden: true }, field('Das', t1), field('Até', t2)); all.addEventListener('change', () => { times.hidden = all.checked; });
    const reason = h('input', { id: 'ex-r', maxlength: 150 }) as HTMLInputElement; const msg = h('div'); const f2 = field('Até o dia', d2);
    const ok = btn('Salvar', async () => {
      setFieldError(f2, '');
      if (!d1.value || !d2.value || d2.value < d1.value) { setFieldError(f2, 'A data final não pode ser antes da inicial.'); d2.focus(); return; }
      const from = all.checked ? zonedToUtc(d1.value, '00:00', tz) : zonedToUtc(d1.value, t1.value, tz), to = all.checked ? zonedToUtc(addDays(d2.value, 1), '00:00', tz) : zonedToUtc(d2.value, t2.value, tz);
      if (to <= from) { setFieldError(f2, 'O período precisa terminar depois de começar.'); return; }
      try { const r = await rpc<any>('rn_block_time', { p_professional: proId, p_from: from.toISOString(), p_to: to.toISOString(), p_reason: reason.value || null, p_kind: kind.value });
        toast(r.affected_appointments ? `Salvo. Atenção: ${r.affected_appointments} agendamento(s) caem nesse período. Remarque.` : 'Salvo. A disponibilidade futura foi atualizada.', { ms: 8000 }); p.close(); done();
      } catch (e) { msg.replaceChildren(banner('error', errMsg(e))); }
    }, 'btn--primary');
    return h('form', { novalidate: true, on: { submit: (e: Event) => { e.preventDefault(); ok.click(); } } }, msg, banner('info', 'Afeta a disponibilidade futura no agendamento online.'), field('Tipo', kind), h('div', { class: 'grid2' }, field('A partir do dia', d1), f2),
      h('label', { class: 'check' }, all, h('span', null, 'Dia inteiro')), times, field('Motivo (opcional)', reason), h('div', { class: 'dlg__actions' }, h('button', { type: 'button', class: 'btn btn--ghost', on: { click: () => p.close() } }, 'Voltar'), ok));
  } });
}

async function studioPane(done: () => void) {
  const tz = C().tz;
  const [hours, blocks] = await Promise.all([q<any[]>(supabase.from('rn_studio_hours').select('weekday,opens,closes')), fetchBlocks(new Date(), new Date(Date.now() + 400 * 864e5))]);
  const editor = weekly(hours.map((r) => ({ weekday: r.weekday, starts: r.opens, ends: r.closes, kind: 'work' as const })), false); const msg = h('div', { 'aria-live': 'polite' });
  const save = btn('Salvar horário do estúdio', async () => {
    msg.replaceChildren(); const rows = editor.read(); if (!rows) return;
    try {
      const keep = rows.map((r) => `${r.weekday}|${r.starts}`);
      if (rows.length) await q(supabase.from('rn_studio_hours').upsert(rows.map((r) => ({ weekday: r.weekday, opens: r.starts, closes: r.ends })), { onConflict: 'weekday,opens' }));
      const old = hours.filter((r) => !keep.includes(`${r.weekday}|${String(r.opens).slice(0, 5)}`)); for (const r of old) await q(supabase.from('rn_studio_hours').delete().eq('weekday', r.weekday).eq('opens', r.opens));
      msg.replaceChildren(banner('ok', 'Horário do estúdio salvo. A disponibilidade futura foi atualizada.')); void done;
    } catch (e) { msg.replaceChildren(banner('error', errMsg(e))); }
  }, 'btn--primary');
  const wide = blocks.filter((b) => b.professional_id === null);
  return h('div', { class: 'stack' }, h('section', { class: 'sect' }, h('h2', null, 'Horário de funcionamento'), banner('info', `${NOTICE} Cada profissional só atende dentro deste horário e do seu próprio.`), editor.el, msg, save),
    h('section', { class: 'sect' }, h('h2', null, 'Feriados e fechamentos'), exceptionList(wide, tz, done), btn('Adicionar feriado ou fechamento', () => addException(null, done), 'btn--secondary')));
}

/** weekly rows editor; read() validates and returns rows or null (errors shown inline) */
function weekly(rows: Rule[], withKind: boolean) {
  const state: Rule[] = rows.map((r) => ({ weekday: r.weekday, starts: String(r.starts).slice(0, 5), ends: String(r.ends).slice(0, 5), kind: r.kind }));
  const el = h('div', { class: 'week' }); const err = h('p', { class: 'field__err', role: 'alert' });
  const draw = () => {
    el.replaceChildren(...ORDER.map((wd) => {
      const mine = state.filter((r) => r.weekday === wd).sort((a, b) => a.starts.localeCompare(b.starts));
      return h('div', { class: 'week__d' }, h('h3', null, WEEKDAYS[wd]), mine.length ? mine.map((r) => {
        const lab = (t: string) => `${WEEKDAYS[wd]}: ${t}`;
        return h('div', { class: 'week__r' },
          withKind ? select([{ value: 'work', label: 'Trabalho' }, { value: 'break', label: 'Pausa' }], r.kind, { 'aria-label': lab('tipo'), on: { change: (e: Event) => { r.kind = (e.target as HTMLSelectElement).value as Rule['kind']; } } }) : h('span', { class: 'muted' }, 'Aberto'),
          h('input', { type: 'time', value: r.starts, 'aria-label': lab('início'), on: { change: (e: Event) => { r.starts = (e.target as HTMLInputElement).value; } } }),
          h('span', { 'aria-hidden': 'true' }, 'às'), h('input', { type: 'time', value: r.ends, 'aria-label': lab('fim'), on: { change: (e: Event) => { r.ends = (e.target as HTMLInputElement).value; } } }),
          h('button', { type: 'button', class: 'btn btn--ghost btn--icon', 'aria-label': `Remover intervalo de ${WEEKDAYS[wd]}`, on: { click: () => { state.splice(state.indexOf(r), 1); draw(); } } }, icon('x')));
      }) : h('p', { class: 'muted small' }, 'Fechado'),
        h('button', { type: 'button', class: 'btn btn--ghost btn--sm', on: { click: () => { const end = mine.map((r) => toMin(r.ends)).sort((a, b) => b - a)[0]; const a = end === undefined ? 9 * 60 : Math.min(end, 22 * 60); state.push({ weekday: wd, starts: hhmm(a), ends: end === undefined ? '18:00' : hhmm(a + 60), kind: 'work' }); draw(); } } }, '+ Adicionar intervalo'));
    }), err);
  };
  draw();
  return { el, read: (): Rule[] | null => {
    err.textContent = '';
    for (const r of state) if (!r.starts || !r.ends || toMin(r.ends) <= toMin(r.starts)) { err.textContent = `${WEEKDAYS[r.weekday]}: o fim precisa ser depois do início.`; return null; }
    for (const wd of ORDER) { const w = state.filter((r) => r.weekday === wd && r.kind === 'work').sort((a, b) => a.starts.localeCompare(b.starts));
      for (let i = 1; i < w.length; i++) if (toMin(w[i].starts) < toMin(w[i - 1].ends)) { err.textContent = `${WEEKDAYS[wd]}: dois intervalos de trabalho se sobrepõem (${w[i - 1].starts}–${w[i - 1].ends} e ${w[i].starts}–${w[i].ends}).`; return null; } }
    return state.map((r) => ({ ...r }));
  } };
}
