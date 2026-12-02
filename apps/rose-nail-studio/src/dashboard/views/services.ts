import { formatDuration, formatPrice } from '../../lib/format';
import { isOwner, q, rpc, supabase } from '../lib/ctx';
import { h, icon } from '../lib/dom';
import { loadCatalog, type Svc } from '../lib/forms';
import { banner, btn, empty, errMsg, field, load, openPanel, select, setFieldError, toast, toastError } from '../lib/ui';
import { centsToInput, parseBRL } from '../lib/time';
import type { Route } from '../router';
import { C } from '../lib/ctx';

export async function servicesView(root: HTMLElement, _r: Route) {
  let showArchived = false;
  const draw = () => load(root, async () => {
    const { svcs, cats, links } = await loadCatalog();
    const pros = C().pros;
    const ordered = [...svcs].sort((a, b) => a.sort - b.sort);
    const move = async (s: Svc, dir: -1 | 1) => {
      const same = ordered.filter((x) => x.category_id === s.category_id && !x.archived_at); const i = same.findIndex((x) => x.id === s.id); const o = same[i + dir]; if (!o) return;
      const ids = ordered.map((x) => x.id); const a = ids.indexOf(s.id), b = ids.indexOf(o.id); [ids[a], ids[b]] = [ids[b], ids[a]];
      try { await rpc('rn_reorder_services', { p_ids: ids }); await draw(); document.querySelector<HTMLElement>(`[data-svc="${s.id}"] [data-dir="${dir}"]`)?.focus(); } catch (e) { toastError(e); }
    };
    const rows = (cat: { id: string }) => ordered.filter((s) => s.category_id === cat.id && (showArchived || !s.archived_at));
    const sections = cats.map((cat) => ({ cat, rows: rows(cat) })).filter((x) => x.rows.length).map(({ cat, rows }) => h('section', { class: 'sect' }, h('h2', null, cat.name),
      h('ul', { class: 'rows' }, rows.map((s, i, arr) => h('li', { 'data-svc': s.id, class: s.archived_at ? 'is-archived' : '' }, h('div', { class: 'row72' },
        h('span', { class: 'row72__m' }, h('strong', null, s.name, s.archived_at ? h('span', { class: 'tag' }, 'Arquivado') : null), h('span', null, `${formatDuration(s.duration_min)} · ${formatPrice(s.price_cents, s.price_is_from)} · ${links.filter((l) => l.service_id === s.id).length} profissional(is)`)),
        isOwner() ? h('span', { class: 'row72__x' },
          !s.archived_at && h('button', { type: 'button', class: 'btn btn--ghost btn--icon', 'data-dir': -1, disabled: i === 0, 'aria-label': `Subir ${s.name}`, on: { click: () => move(s, -1) } }, icon('up')),
          !s.archived_at && h('button', { type: 'button', class: 'btn btn--ghost btn--icon', 'data-dir': 1, disabled: i === arr.filter((x) => !x.archived_at).length - 1 || !!s.archived_at, 'aria-label': `Descer ${s.name}`, on: { click: () => move(s, 1) } }, icon('down')),
          btn('Editar', () => edit(s, cats, pros, links.filter((l) => l.service_id === s.id).map((l) => l.professional_id), draw), 'btn--secondary'),
          btn(s.archived_at ? 'Reativar' : 'Arquivar', async () => { try { const r = await rpc<any>('rn_archive_service', { p_id: s.id, p_archived: !s.archived_at }); toast(s.archived_at ? 'Serviço reativado' : `Serviço arquivado. ${r.future_appointments_unchanged} agendamento(s) futuro(s) continuam valendo.`); await draw(); } catch (e) { toastError(e); } }, 'btn--ghost')) : null))))));
    return h('div', null,
      banner('info', 'Alterações valem para novos agendamentos. Os agendamentos existentes mantêm valor e duração de quando foram feitos.'),
      isOwner() ? h('div', { class: 'toolbar' }, btn('Novo serviço', () => edit(null, cats, pros, [], draw), 'btn--primary'),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: showArchived, on: { change: (e: Event) => { showArchived = (e.target as HTMLInputElement).checked; void draw(); } } }), h('span', null, 'Mostrar arquivados'))) : h('p', { class: 'muted' }, 'Somente leitura. A dona edita o catálogo.'),
      sections.length ? sections : empty('Nenhum serviço cadastrado.', 'Crie o primeiro serviço para liberar o agendamento online.'));
  });
  await draw();
}

function edit(s: Svc | null, cats: { id: string; name: string }[], pros: { id: string; name: string; active: boolean }[], eligible: string[], done: () => Promise<void> | void) {
  openPanel({ title: s ? 'Editar serviço' : 'Novo serviço', build: (p) => {
    const full = s ? q<any[]>(supabase.from('rn_services').select('description,buffer_before_min,buffer_after_min').eq('id', s.id)).then((r) => r[0]) : Promise.resolve({ description: '', buffer_before_min: 0, buffer_after_min: 0 });
    const body = h('div', null, h('p', { class: 'muted' }, 'Carregando…'));
    full.then((x) => {
      const name = h('input', { id: 's-name', maxlength: 80, value: s?.name ?? '' }) as HTMLInputElement;
      const cat = select(cats.map((c) => ({ value: c.id, label: c.name })), s?.category_id ?? cats[0]?.id ?? '', { id: 's-cat' }) as HTMLSelectElement;
      const newCat = h('input', { id: 's-newcat', maxlength: 40, placeholder: 'Ou crie uma categoria nova' }) as HTMLInputElement;
      const desc = h('textarea', { id: 's-desc', rows: 2, maxlength: 400 }, x.description ?? '') as HTMLTextAreaElement;
      const dur = h('input', { id: 's-dur', type: 'number', min: 5, max: 480, step: 5, value: String(s?.duration_min ?? 60) }) as HTMLInputElement;
      const bb = h('input', { id: 's-bb', type: 'number', min: 0, max: 120, step: 5, value: String(x.buffer_before_min ?? 0) }) as HTMLInputElement;
      const ba = h('input', { id: 's-ba', type: 'number', min: 0, max: 120, step: 5, value: String(x.buffer_after_min ?? 0) }) as HTMLInputElement;
      const price = h('input', { id: 's-price', inputmode: 'decimal', value: s ? centsToInput(s.price_cents) : '' }) as HTMLInputElement;
      const from = h('input', { type: 'checkbox', checked: s?.price_is_from ?? false }) as HTMLInputElement;
      const boxes = pros.filter((x) => x.active).map((x) => ({ x, i: h('input', { type: 'checkbox', checked: eligible.includes(x.id) }) as HTMLInputElement }));
      const f = { name: field('Nome', name), cat: field('Categoria', cat), nc: field('Nova categoria', newCat), price: field('Preço (R$)', price), dur: field('Duração (min)', dur), bb: field('Intervalo antes (min)', bb), ba: field('Intervalo depois (min)', ba) };
      const msg = h('div');
      const save = btn('Salvar serviço', async () => {
        msg.replaceChildren(); Object.values(f).forEach((w) => setFieldError(w, ''));
        const cents = parseBRL(price.value); const errs: [HTMLElement, string][] = [];
        if (name.value.trim().length < 2) errs.push([f.name, 'Digite o nome do serviço.']); if (cents === null) errs.push([f.price, 'Digite um valor, ex.: 80 ou 80,50.']);
        if (!(+dur.value >= 5 && +dur.value <= 480)) errs.push([f.dur, 'Entre 5 e 480 minutos.']); if (!(+bb.value >= 0 && +bb.value <= 120)) errs.push([f.bb, 'Entre 0 e 120.']); if (!(+ba.value >= 0 && +ba.value <= 120)) errs.push([f.ba, 'Entre 0 e 120.']);
        if (errs.length) { errs.forEach(([w, t]) => setFieldError(w, t)); errs[0][0].querySelector<HTMLElement>('input')?.focus(); msg.replaceChildren(banner('error', `Confira ${errs.length} campo(s).`)); return; }
        try {
          let catId = cat.value; if (newCat.value.trim()) catId = await rpc<string>('rn_upsert_category', { p_id: null, p_name: newCat.value.trim(), p_sort: cats.length + 1 });
          const r = await rpc<any>('rn_upsert_service', { p_id: s?.id ?? null, p_professional_ids: boxes.filter((b) => b.i.checked).map((b) => b.x.id),
            p_data: { category_id: catId, name: name.value.trim(), description: desc.value.trim() || null, duration_min: +dur.value, buffer_before_min: +bb.value, buffer_after_min: +ba.value, price_cents: cents, price_is_from: from.checked } });
          if (r?.error) { msg.replaceChildren(banner('error', r.message)); return; }
          toast(s ? `Serviço salvo. ${r.future_appointments_keeping_snapshot} agendamento(s) futuro(s) mantêm o valor e a duração anteriores.` : 'Serviço criado'); p.close(); await done();
        } catch (e) { msg.replaceChildren(banner('error', errMsg(e))); }
      }, 'btn--primary');
      body.replaceChildren(h('form', { novalidate: true, on: { submit: (e: Event) => { e.preventDefault(); save.click(); } } }, msg,
        s ? banner('info', 'Agendamentos existentes mantêm valor e duração. A mudança vale para novos agendamentos.') : null, f.name, h('div', { class: 'grid2' }, f.cat, f.nc), field('Descrição (opcional)', desc),
        h('div', { class: 'grid2' }, f.price, h('div', { class: 'field' }, h('span', { class: 'label' }, 'Tipo de preço'), h('label', { class: 'check' }, from, h('span', null, 'Mostrar como "a partir de"')))),
        h('div', { class: 'grid3' }, f.dur, f.bb, f.ba),
        h('fieldset', { class: 'fs' }, h('legend', null, 'Quem faz este serviço'), boxes.map((b) => h('label', { class: 'check' }, b.i, h('span', null, b.x.name)))),
        h('div', { class: 'dlg__actions' }, h('button', { type: 'button', class: 'btn btn--ghost', on: { click: () => p.close() } }, 'Voltar'), save)));
    }, (e) => body.replaceChildren(banner('error', errMsg(e))));
    return body;
  } });
}
