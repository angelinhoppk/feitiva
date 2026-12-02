import { C, q, reloadStudio, supabase } from '../lib/ctx';
import { h } from '../lib/dom';
import { banner, btn, confirmDialog, empty, errMsg, field, load, select, setFieldError, toast, toastError } from '../lib/ui';
import { phoneDigits } from '../../lib/format';
import type { Route } from '../router';

const BUCKET = 'rn-gallery', MAX = 5 * 1024 * 1024, TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
interface Item { id: string; storage_path: string; alt: string; category: string | null; width: number; height: number; sort: number; visible: boolean; is_sample: boolean }
const POLICIES: [string, string][] = [['lateness', 'Atraso'], ['cancel', 'Cancelamento'], ['reschedule', 'Remarcação'], ['prep', 'Preparação para o atendimento'], ['deposit', 'Sinal / pagamento']];

export async function contentView(root: HTMLElement, _r: Route) {
  const draw = () => load(root, async () => {
    const items = await q<Item[]>(supabase.from('rn_gallery_items').select('*').order('sort'));
    return h('div', { class: 'stack' }, uploadForm(items, draw), gallerySection(items, draw), studioForm(draw));
  });
  await draw();
}

/** pure validation, also unit-tested */
export function validateUpload(file: { type: string; size: number } | undefined, alt: string): { file?: string; alt?: string } {
  const e: { file?: string; alt?: string } = {};
  if (!file) e.file = 'Escolha uma imagem.';
  else if (!(file.type in TYPES)) e.file = 'Formato não aceito. Envie JPG, PNG ou WebP.';
  else if (file.size > MAX) e.file = 'A imagem passa de 5 MB. Reduza e tente de novo.';
  else if (file.size === 0) e.file = 'O arquivo está vazio.';
  const a = alt.trim(); if (a.length < 5) e.alt = 'Descreva a imagem em pelo menos 5 caracteres (texto alternativo).'; else if (a.length > 200) e.alt = 'Use no máximo 200 caracteres.';
  return e;
}

function uploadForm(items: Item[], done: () => void) {
  const file = h('input', { id: 'g-file', type: 'file', accept: 'image/jpeg,image/png,image/webp' }) as HTMLInputElement;
  const alt = h('input', { id: 'g-alt', maxlength: 200 }) as HTMLInputElement; const cat = h('input', { id: 'g-cat', maxlength: 40, placeholder: 'Ex.: Gel, Nail art' }) as HTMLInputElement;
  const f = { file: field('Imagem (JPG, PNG ou WebP, até 5 MB)', file), alt: field('Texto alternativo (obrigatório)', alt, 'Descreva o que se vê, para quem não enxerga a imagem.'), cat: field('Categoria (opcional)', cat) };
  const msg = h('div', { 'aria-live': 'polite' });
  const send = btn('Enviar imagem', async () => {
    msg.replaceChildren(); Object.values(f).forEach((w) => setFieldError(w, ''));
    const err = validateUpload(file.files?.[0], alt.value);
    if (err.file || err.alt) { if (err.file) setFieldError(f.file, err.file); if (err.alt) setFieldError(f.alt, err.alt); (err.file ? file : alt).focus(); return; }
    const fl = file.files![0]; let w = 0, hh = 0;
    try { const bmp = await createImageBitmap(fl); w = bmp.width; hh = bmp.height; bmp.close(); } catch { setFieldError(f.file, 'Não deu pra ler essa imagem. Ela pode estar corrompida.'); file.focus(); return; }
    const path = `${crypto.randomUUID()}.${TYPES[fl.type]}`;
    const up = await supabase.storage.from(BUCKET).upload(path, fl, { contentType: fl.type, upsert: false });
    if (up.error) {
      const st = Number((up.error as any).statusCode ?? (up.error as any).status);
      msg.replaceChildren(banner('error', st === 413 ? 'A imagem passa de 5 MB.' : st === 415 ? 'Formato não aceito pelo servidor. Use JPG, PNG ou WebP.' : st === 403 || st === 401 ? 'Você não tem permissão para enviar imagens.' : /fetch|network/i.test(up.error.message) ? 'Sem conexão. A imagem não foi enviada.' : 'Não foi possível enviar a imagem. Tente de novo.')); return;
    }
    try {
      await q(supabase.from('rn_gallery_items').insert({ storage_path: path, alt: alt.value.trim(), category: cat.value.trim() || null, width: w, height: hh, sort: (items.at(-1)?.sort ?? 0) + 1, visible: false, is_sample: false }));
      toast('Imagem enviada. Ela fica oculta até você marcar "Visível no site".'); done();
    } catch (e) { await supabase.storage.from(BUCKET).remove([path]); msg.replaceChildren(banner('error', errMsg(e))); }
  }, 'btn--primary');
  return h('section', { class: 'sect' }, h('h2', null, 'Enviar imagem'), h('form', { novalidate: true, class: 'form', on: { submit: (e: Event) => { e.preventDefault(); send.click(); } } }, msg, f.file, f.alt, f.cat, send));
}

function gallerySection(items: Item[], done: () => void) {
  if (!items.length) return h('section', { class: 'sect' }, h('h2', null, 'Galeria'), empty('Nenhuma imagem ainda.', 'Envie a primeira imagem acima.'));
  const swap = async (a: Item, b: Item) => { try { await q(supabase.from('rn_gallery_items').update({ sort: b.sort }).eq('id', a.id)); await q(supabase.from('rn_gallery_items').update({ sort: a.sort }).eq('id', b.id)); done(); } catch (e) { toastError(e); } };
  return h('section', { class: 'sect' }, h('h2', null, 'Galeria'), h('ul', { class: 'gal' }, items.map((it, i) => {
    const url = supabase.storage.from(BUCKET).getPublicUrl(it.storage_path).data.publicUrl;
    const alt = h('input', { id: `ga-${it.id}`, value: it.alt, maxlength: 200 }) as HTMLInputElement; const fa = field('Texto alternativo', alt);
    const vis = h('input', { type: 'checkbox', checked: it.visible }) as HTMLInputElement;
    const img = h('img', { src: url, alt: '', width: it.width, height: it.height, loading: 'lazy' }) as HTMLImageElement;
    const ph = h('div', { class: 'gal__ph', hidden: true }, it.is_sample ? 'Imagem de exemplo (sem arquivo)' : 'Imagem indisponível'); img.addEventListener('error', () => { img.hidden = true; ph.hidden = false; });
    return h('li', { class: 'gal__i' }, h('div', { class: 'gal__img' }, img, ph), fa,
      h('label', { class: 'check' }, vis, h('span', null, 'Visível no site')),
      h('div', { class: 'row' }, btn('Salvar', async () => {
        if (alt.value.trim().length < 5) { setFieldError(fa, 'Mínimo de 5 caracteres.'); alt.focus(); return; } setFieldError(fa, '');
        try { await q(supabase.from('rn_gallery_items').update({ alt: alt.value.trim(), visible: vis.checked }).eq('id', it.id)); toast(vis.checked ? 'Salvo. A imagem aparece no site.' : 'Salvo. A imagem está oculta.'); } catch (e) { toastError(e); }
      }, 'btn--secondary'),
        btn('Subir', () => swap(it, items[i - 1]), 'btn--ghost', { disabled: i === 0, 'aria-label': `Subir imagem ${i + 1}` }), btn('Descer', () => swap(it, items[i + 1]), 'btn--ghost', { disabled: i === items.length - 1, 'aria-label': `Descer imagem ${i + 1}` }),
        btn('Remover', async () => {
          if (!await confirmDialog({ title: 'Remover imagem', message: 'A imagem sai do site e o arquivo é apagado.', confirm: 'Remover', danger: true })) return;
          try { await q(supabase.from('rn_gallery_items').delete().eq('id', it.id)); if (!it.is_sample) await supabase.storage.from(BUCKET).remove([it.storage_path]); toast('Imagem removida'); done(); } catch (e) { toastError(e); }
        }, 'btn--danger-o')));
  })));
}

function studioForm(done: () => void) {
  const s = C().studio;
  const inp = (id: string, v: string | number | null, extra: Record<string, unknown> = {}) => h('input', { id, value: String(v ?? ''), ...extra }) as HTMLInputElement;
  const name = inp('st-name', s.name, { maxlength: 80 }), address = inp('st-addr', s.address, { maxlength: 160 }), area = inp('st-area', s.area, { maxlength: 80 }), wa = inp('st-wa', s.whatsapp, { inputmode: 'tel', maxlength: 20 }), ig = inp('st-ig', s.instagram, { maxlength: 40, placeholder: 'usuario' });
  const about = h('textarea', { id: 'st-about', rows: 3, maxlength: 600 }, s.about ?? '') as HTMLTextAreaElement;
  const mode = select([{ value: 'auto', label: 'Automática: o horário já fica confirmado' }, { value: 'manual', label: 'Manual: fica "aguardando" até a dona confirmar' }], s.approval_mode, { id: 'st-mode' }) as HTMLSelectElement;
  const step = select([5, 10, 15, 30].map((n) => ({ value: String(n), label: `${n} min` })), String(s.slot_step_min), { id: 'st-step' }) as HTMLSelectElement;
  const num = (id: string, v: number, min: number, max: number) => inp(id, v, { type: 'number', min, max });
  const hor = num('st-hor', s.horizon_days, 1, 365), lead = num('st-lead', s.min_lead_min, 0, 10080), cw = num('st-cw', s.cancel_window_h, 0, 720), rw = num('st-rw', s.reschedule_window_h, 0, 720);
  const pol = POLICIES.map(([k, l]) => ({ k, l, t: h('textarea', { id: `po-${k}`, rows: 2, maxlength: 500 }, s.policies?.[k] ?? '') as HTMLTextAreaElement }));
  const f = { name: field('Nome do estúdio', name), address: field('Endereço', address), area: field('Bairro / região', area), wa: field('WhatsApp', wa), ig: field('Instagram (sem @)', ig), hor: field('Dias à frente que podem ser agendados', hor), lead: field('Antecedência mínima (min)', lead), cw: field('Cancelar online até (horas antes)', cw), rw: field('Remarcar online até (horas antes)', rw) };
  const msg = h('div', { 'aria-live': 'polite' });
  const save = btn('Salvar informações', async () => {
    msg.replaceChildren(); Object.values(f).forEach((w) => setFieldError(w, ''));
    const errs: [HTMLElement, string][] = [];
    if (name.value.trim().length < 2) errs.push([f.name, 'Informe o nome.']);
    if (wa.value.trim() && phoneDigits(wa.value).length < 10) errs.push([f.wa, 'Digite o WhatsApp com DDD.']);
    if (ig.value.trim() && !/^@?[A-Za-z0-9._]{1,30}$/.test(ig.value.trim())) errs.push([f.ig, 'Use só o nome de usuário, ex.: rosenailstudio.']);
    if (!(+hor.value >= 1 && +hor.value <= 365)) errs.push([f.hor, 'Entre 1 e 365 dias.']); if (!(+lead.value >= 0)) errs.push([f.lead, 'Use 0 ou mais.']);
    if (!(+cw.value >= 0)) errs.push([f.cw, 'Use 0 ou mais.']); if (!(+rw.value >= 0)) errs.push([f.rw, 'Use 0 ou mais.']);
    if (errs.length) { errs.forEach(([w, t]) => setFieldError(w, t)); errs[0][0].querySelector<HTMLElement>('input')?.focus(); msg.replaceChildren(banner('error', `Confira ${errs.length} campo(s).`)); return; }
    try {
      await q(supabase.from('rn_studio').update({ name: name.value.trim(), address: address.value.trim() || null, area: area.value.trim() || null, whatsapp: phoneDigits(wa.value) ? '55' + phoneDigits(wa.value) : null,
        instagram: ig.value.trim().replace(/^@/, '') || null, about: about.value.trim() || null, approval_mode: mode.value, slot_step_min: +step.value, horizon_days: +hor.value, min_lead_min: +lead.value,
        cancel_window_h: +cw.value, reschedule_window_h: +rw.value, policies: Object.fromEntries(pol.map((p) => [p.k, p.t.value.trim()])), updated_at: new Date().toISOString() }).eq('id', 1));
      await reloadStudio(); msg.replaceChildren(banner('ok', 'Informações salvas. Regras de agendamento valem para novos agendamentos.'));
    } catch (e) { msg.replaceChildren(banner('error', errMsg(e))); }
  }, 'btn--primary');
  return h('section', { class: 'sect' }, h('h2', null, 'Informações do estúdio'), h('form', { novalidate: true, class: 'form', on: { submit: (e: Event) => { e.preventDefault(); save.click(); } } }, msg,
    s.is_sample ? banner('info', 'Os dados atuais são de exemplo. Troque pelos reais antes de publicar.') : null,
    f.name, f.address, f.area, h('div', { class: 'grid2' }, f.wa, f.ig), field('Sobre o estúdio', about),
    h('h3', null, 'Regras de agendamento'), field('Aprovação', mode), h('div', { class: 'grid2' }, field('Intervalo entre horários', step), f.hor), h('div', { class: 'grid3' }, f.lead, f.cw, f.rw),
    h('h3', null, 'Políticas (aparecem no site)'), pol.map((p) => field(p.l, p.t)), save));
}
