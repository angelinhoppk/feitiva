import '../site';
import { createBooking, getBookingByToken, getAvailability, getCatalog, isApiError, STATUS_LABEL, type Alternative, type Booking, type Catalog, type Service, type Studio } from '../../lib/api';
import { addons, fallbackArt } from '../../lib/menu';
import { openDialog, makeDialog } from '../../lib/dialog';
import { escapeHtml, formatBRL, formatDuration, formatLongDate, formatPrice, formatShortDay, formatTime, isValidBRPhone, localDateKey, maskPhone, addDays, whatsappUrl } from '../../lib/format';
import { blank, clear, load, newKey, save, type BookingState } from './state';
import { dayButtons, loadWindow, nextDayWithSlots, slotChips, type Avail } from './slots';
import { WA_TEXT } from '../site';
import { photos, imgTag } from '../../lib/photos';

const base = import.meta.env.BASE_URL;
const app = document.getElementById('app')!;
let cat: Catalog, studio: Studio, tz: string;
let st: BookingState = load();
let avail: Avail | null = null, availErr = false, availLoading = false, winOffset = 0, selDay: string | undefined;
let proCounts: Record<string, number> | null = null;       // professional id | 'any' -> free slots in the next 14 days
let altBanner: { alts: Alternative[] } | null = null;
let errors: Record<string, string> = {};
let netError = false, confirming = false, topError = '';

const svc = (): Service | undefined => cat.categories.flatMap((c) => c.services).find((s) => s.id === st.serviceId);
const clean = (n: string) => n.replace(/\s*\(exemplo\)/i, '');
const proName = (id: string) => clean(cat.professionals.find((p) => p.id === id)?.name ?? 'Profissional');
const chosenAddons = () => addons.filter((a) => st.addons.includes(a.id));
const persist = () => save(st);

function totals() {
  const s = svc(); if (!s) return null;
  const cents = s.price_cents + chosenAddons().reduce((a, x) => a + x.cents, 0);
  return { cents, from: s.price_is_from, label: s.price_is_from ? `Total estimado a partir de ${formatBRL(cents)}` : `Total ${formatBRL(cents)}`, short: s.price_is_from ? `a partir de ${formatBRL(cents)}` : formatBRL(cents) };
}
function setService(id: string) { if (st.serviceId !== id) { st.serviceId = id; st.addons = []; st.pro = null; st.slot = undefined; st.key = undefined; avail = null; proCounts = null; } persist(); }
function setSlot(p: BookingState['slot']) { st.slot = p; st.key = undefined; persist(); }

/* ---------- shell ---------- */
function bar(): string {
  const back = st.step === 1 ? `<a class="btn btn-text back" href="${base}">← Voltar</a>` : `<button class="btn btn-text back" type="button" data-back>← Voltar</button>`;
  const moons = [1, 2, 3, 4, 5].map((n) => `<i class="${n < st.step ? 'on' : n === st.step ? 'cur' : ''}"></i>`).join('');
  return `<div class="book__bar">${back}<span class="label" aria-live="polite">Passo ${st.step} de 5</span></div><div class="moons" aria-hidden="true">${moons}</div>`;
}
function foot(next: { label: string; enabled: boolean; hint?: string; action?: string }): string {
  const t = totals(), s = svc();
  const sum = s && t ? `<button class="sumbtn" type="button" data-summary aria-haspopup="dialog">1 serviço${st.addons.length ? ` + ${st.addons.length} adic.` : ''} · ${formatDuration(s.duration_min)} · ${t.short}</button>` : '';
  return `<div class="book__foot">${sum}${next.hint && !next.enabled ? `<p class="small muted" id="next-hint">${next.hint}</p>` : ''}<button class="btn btn-lg btn-block" type="button" data-next="${next.action ?? ''}" ${next.enabled ? '' : 'disabled'} ${next.hint ? 'aria-describedby="next-hint"' : ''}>${next.label}</button></div>`;
}
function go(step: BookingState['step'], focus = true) { st.step = step; persist(); errors = {}; netError = false; render(); if (focus) focusTitle(); scrollTo(0, 0); }
function focusTitle() { (app.querySelector('h1') as HTMLElement | null)?.focus(); }

function render() {
  if (st.done) return void renderDone();
  const body = ({ 1: step1, 2: step2, 3: step3, 4: step4, 5: step5 } as const)[st.step]();
  app.innerHTML = bar() + body;
  if (st.step === 2) loadProCounts();
  if (st.step === 3) loadAvail();
}

/* ---------- step 1: service + add-ons ---------- */
function step1(): string {
  const tab = st.tab ?? cat.categories[0]?.name;
  const tabs = cat.categories.map((c) => `<button class="chip" type="button" data-tab="${escapeHtml(c.name)}" aria-pressed="${c.name === tab}">${escapeHtml(c.name)}</button>`).join('');
  const list = (cat.categories.find((c) => c.name === tab)?.services ?? []).map((s) => {
    const on = s.id === st.serviceId;
    const extras = on ? `<div class="addons" role="group" aria-labelledby="ad-h"><h3 id="ad-h">Quer adicionar?</h3>${addons.map((a) => `<label class="check"><input type="checkbox" data-addon="${a.id}" ${st.addons.includes(a.id) ? 'checked' : ''}><span>${escapeHtml(a.name)} <b>+${formatBRL(a.cents)}</b></span></label>`).join('')}<p class="small muted">Adicionais não mudam o tempo reservado; se precisarem de mais tempo, combinamos no atendimento.</p></div>` : '';
    return `<label class="opt"><input type="radio" name="service" value="${s.id}" ${on ? 'checked' : ''}><span><span class="opt__name">${escapeHtml(s.name)}</span><br><span class="opt__meta">${formatDuration(s.duration_min)} · ${escapeHtml(formatPrice(s.price_cents, s.price_is_from))}</span>${s.description ? `<details class="opt__incl"><summary>O que inclui</summary>${escapeHtml(s.description)}</details>` : ''}</span></label>${extras}`;
  }).join('');
  const sel = svc();
  const other = sel && !cat.categories.find((c) => c.name === tab)?.services.some((s) => s.id === sel.id) ? `<p class="notice" style="margin-bottom:var(--s-4)">Selecionado: <b>${escapeHtml(sel.name)}</b>. Para trocar, escolha outro serviço abaixo.</p>` : '';
  return `<h1 tabindex="-1">O que vamos fazer hoje?</h1><div class="tabs" role="group" aria-label="Categorias">${tabs}</div>${other}<fieldset style="border:0;padding:0;margin:0"><legend class="sr-only">Serviço</legend>${list}</fieldset><p class="small muted">${studio.is_sample ? 'Conteúdo de exemplo — projeto conceito. Preços e durações ilustrativos.' : ''}</p>${foot({ label: 'Continuar (1 serviço)', enabled: !!sel, hint: 'Escolha pelo menos um serviço' })}`;
}

/* ---------- step 2: professional ---------- */
async function loadProCounts() {
  const s = svc(); if (!s || proCounts) return;
  const today = localDateKey(new Date(), tz), to = addDays(today, 13);
  const targets: (string | null)[] = [null, ...s.professional_ids];
  const res = await Promise.all(targets.map((p) => getAvailability(s.id, p, today, to)));
  proCounts = {};
  targets.forEach((p, i) => { const r = res[i]; proCounts![p ?? 'any'] = r.ok ? new Set(r.data.map((x) => x.slot_start)).size : -1; });
  if (st.step === 2) { render(); }
}
function step2(): string {
  const s = svc()!;
  const counts = proCounts;
  const noneAny = counts && counts.any === 0;
  const opt = (id: string, title: string, sub: string, disabled: boolean, extra = '') => `<label class="opt ${id === 'any' ? 'opt--any' : ''}"><input type="radio" name="pro" value="${id}" ${st.pro === id ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span><span class="opt__name">${escapeHtml(title)}</span><br><span class="opt__meta">${sub}</span>${extra}</span></label>`;
  const rows = [opt('any', 'Qualquer profissional', 'Mostramos todos os horários livres. A pessoa é definida na confirmação.', false)];
  for (const p of cat.professionals) {
    const can = s.professional_ids.includes(p.id);
    const none = counts && counts[p.id] === 0;
    rows.push(opt(p.id, clean(p.name), can ? (none ? 'Sem horários nos próximos 14 dias' : 'Faz o serviço escolhido') : `Não faz ${escapeHtml(s.name)}`, !can));
  }
  const pick = st.pro && st.pro !== 'any' && counts && counts[st.pro] === 0;
  const msg = pick ? `<div class="notice" role="status" style="margin-bottom:var(--s-4)"><p>${escapeHtml(proName(st.pro!))} está com a agenda cheia nas próximas duas semanas.</p><p style="margin-top:var(--s-3)" class="actions"><button class="btn" type="button" data-pickany>Ver qualquer profissional</button><button class="btn btn-secondary" type="button" data-clearpro>Escolher outra pessoa</button></p></div>` : '';
  const loading = !counts ? '<p class="small muted" role="status">Buscando horários livres…</p>' : '';
  const empty = noneAny ? '<div class="notice is-error" role="status"><p>Não há horários livres para este serviço nos próximos 14 dias. Fale com o estúdio pelo WhatsApp.</p></div>' : '';
  return `<h1 tabindex="-1">Com quem você quer agendar?</h1>${loading}${empty}${msg}<fieldset style="border:0;padding:0;margin:0"><legend class="sr-only">Profissional</legend>${rows.join('')}</fieldset>${foot({ label: 'Ver horários', enabled: !!st.pro && !pick && !noneAny, hint: 'Escolha com quem agendar' })}`;
}

/* ---------- step 3: date and time ---------- */
async function loadAvail(keepDay = false) {
  const s = svc(); if (!s || availLoading) return;
  availLoading = true; availErr = false; if (!avail) render3Live();
  const today = localDateKey(new Date(), tz);
  const horizon = addDays(today, studio.horizon_days);
  const from = addDays(today, winOffset);
  const r = await loadWindow(s.id, st.pro === 'any' ? null : st.pro, from, tz, horizon);
  availLoading = false;
  if (!r.ok) { availErr = true; avail = null; } else {
    avail = r.data;
    if (!keepDay) selDay = (st.slot && localDateKey(st.slot.start, tz)) || r.data.days.find((k) => r.data.byDay.get(k)!.length);
  }
  if (st.step === 3) render3Live();
}
function step3(): string {
  const s = svc()!;
  const alt = altBanner ? `<div class="notice" id="alt-banner" tabindex="-1" role="alert" style="margin-bottom:var(--s-4)"><h2 style="font-size:1.25rem;font-family:var(--font-sans)">Esse horário acabou de ser reservado.</h2><p>Separamos outros parecidos pra você. Seus dados e serviços continuam salvos.</p><div class="alts">${altBanner.alts.slice(0, 3).map((a) => `<button class="chip" type="button" data-alt="${escapeHtml(a.start)}" data-alt-pros="${a.professional_ids.join(',')}">${formatTime(a.start, tz)}${st.pro === 'any' ? '' : ` com ${escapeHtml(proName(a.professional_ids[0]))}`} · ${formatShortDay(a.start, tz)}</button>`).join('')}</div><button class="btn btn-text" type="button" data-allslots>Ver todos os horários</button></div>` : '';
  return `<h1 tabindex="-1">Quando fica bom?</h1>${alt}<div id="live3" aria-live="polite"></div>${foot({ label: 'Continuar', enabled: !!st.slot, hint: 'Escolha um horário' })}<p class="small muted">${escapeHtml(s.name)}${st.pro && st.pro !== 'any' ? ` com ${escapeHtml(proName(st.pro))}` : ''}</p>`;
}
function render3Live() {
  const host = document.getElementById('live3'); if (!host) return;
  const s = svc()!;
  if (availLoading && !avail) { host.innerHTML = '<p class="small muted" role="status">Buscando horários livres…</p><div class="book-loading"><div class="skeleton"></div><div class="skeleton"></div></div>'; setNext(); return; }
  if (availErr || !avail) { host.innerHTML = `<div class="notice is-error" role="alert"><p>Não conseguimos buscar os horários agora.</p><p style="margin-top:var(--s-2)"><button class="btn btn-secondary" type="button" data-reload-avail>Tentar de novo</button></p></div>`; setNext(); return; }
  const av = avail;
  const slots = (selDay && av.byDay.get(selDay)) || [];
  const tot = av.days.reduce((n, k) => n + av.byDay.get(k)!.length, 0);
  const more = winOffset + 14 <= studio.horizon_days ? `<button class="btn btn-secondary" type="button" data-more>Ver mais 14 dias</button>` : '';
  const back = winOffset > 0 ? `<button class="btn btn-text" type="button" data-less>Datas anteriores</button>` : '';
  let body: string;
  if (!tot) body = `<div class="empty"><p><b>Sem horários nesta quinzena.</b></p><p class="muted">${more ? 'Veja as próximas datas.' : 'Fale com o estúdio pelo WhatsApp.'}</p></div>`;
  else if (!slots.length) { const nx = nextDayWithSlots(avail, selDay ?? ''); body = `<div class="empty"><p><b>Esse dia está completo.</b></p>${nx ? `<button class="btn" type="button" data-day="${nx}">Próximo dia com vaga: ${formatShortDay(nx + 'T12:00:00Z', 'UTC')}</button>` : ''}</div>`; }
  else body = slotChips(slots, tz, st.slot?.start);
  let info = '';
  if (st.slot) {
    const end = new Date(new Date(st.slot.start).getTime() + s.duration_min * 60000);
    info = `<p class="notice" style="margin-top:var(--s-4)">Duração total: ${formatDuration(s.duration_min)} · ${formatTime(st.slot.start, tz)} às ${formatTime(end, tz)}<br>${st.pro === 'any' ? 'A profissional é definida ao confirmar.' : `Com ${escapeHtml(proName(st.pro!))}.`}</p>`;
  }
  host.innerHTML = `<div class="days" role="group" aria-label="Datas">${dayButtons(avail, selDay)}</div><div class="actions" style="margin-bottom:var(--s-3)">${back}${more}</div>${body}${info}`;
  setNext();
}
function setNext() { const b = app.querySelector<HTMLButtonElement>('[data-next]'); if (b) b.disabled = !st.slot; const h = document.getElementById('next-hint'); if (h) h.hidden = !!st.slot; }

/* ---------- step 4: details ---------- */
function field(id: string, label: string, input: string, hint = ''): string {
  const err = errors[id];
  return `<div class="field"><label for="f-${id}">${label}</label>${input.replace('<input', `<input id="f-${id}" name="${id}" ${err ? `aria-invalid="true" aria-describedby="e-${id}"` : hint ? `aria-describedby="h-${id}"` : ''}`).replace('<textarea', `<textarea id="f-${id}" name="${id}" ${err ? `aria-invalid="true" aria-describedby="e-${id}"` : ''}`)}${hint && !err ? `<span class="hint" id="h-${id}">${hint}</span>` : ''}${err ? `<span class="field-error" id="e-${id}">${escapeHtml(err)}</span>` : ''}</div>`;
}
function step4(): string {
  const n = Object.keys(errors).length;
  const sum = n ? `<div class="notice is-error" id="err-sum" tabindex="-1" role="alert" style="margin-bottom:var(--s-4)"><p><b>Confira ${n} ${n === 1 ? 'campo' : 'campos'}:</b></p><ul>${Object.entries(errors).map(([k, m]) => `<li><a href="#f-${k}" data-jump="${k}">${escapeHtml(m)}</a></li>`).join('')}</ul></div>` : '';
  return `<h1 tabindex="-1">Pra quem é o horário?</h1>${sum}<form novalidate id="details" autocomplete="on">
    ${field('name', 'Nome', `<input type="text" autocomplete="name" maxlength="80" value="${escapeHtml(st.name)}">`)}
    ${field('phone', 'WhatsApp', `<input type="tel" inputmode="tel" autocomplete="tel-national" placeholder="(11) 91234-5678" maxlength="16" value="${escapeHtml(st.phone)}">`, 'Com DDD. Usamos só pra confirmar e lembrar do seu horário.')}
    ${field('email', 'E-mail (opcional)', `<input type="email" autocomplete="email" maxlength="254" value="${escapeHtml(st.email)}">`)}
    ${field('note', 'Alguma observação? (opcional)', `<textarea maxlength="300" placeholder="Ex.: unha quebrada, alergia a algum produto">${escapeHtml(st.note)}</textarea>`, 'Até 300 caracteres.')}
    <div class="hp" aria-hidden="true"><label>Não preencha <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
    <div class="field"><label class="check"><input type="checkbox" id="f-consent" name="consent" ${st.consent ? 'checked' : ''} ${errors.consent ? 'aria-invalid="true" aria-describedby="e-consent"' : ''}><span>Concordo em receber a confirmação pelo WhatsApp e com a <a href="${base}privacidade/" target="_blank" rel="noopener">política de privacidade</a>.</span></label>${errors.consent ? `<span class="field-error" id="e-consent">${escapeHtml(errors.consent)}</span>` : ''}</div>
    </form>${foot({ label: 'Revisar', enabled: true, action: 'details' })}`;
}
function validate(): boolean {
  errors = {};
  if (st.name.trim().length < 2) errors.name = 'Digite seu nome.';
  if (!isValidBRPhone(st.phone)) errors.phone = 'Digite um WhatsApp com DDD, ex.: (11) 91234-5678.';
  if (st.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(st.email.trim())) errors.email = 'Esse e-mail parece incompleto.';
  if (!st.consent) errors.consent = 'Aceite para continuar.';
  return !Object.keys(errors).length;
}

/* ---------- step 5: review + confirm ---------- */
function step5(): string {
  const s = svc()!, t = totals()!, sl = st.slot!;
  const end = new Date(new Date(sl.start).getTime() + s.duration_min * 60000);
  const edit = (n: number, what: string) => `<button class="btn btn-text" type="button" data-edit="${n}" aria-label="Alterar ${what}">Alterar</button>`;
  const addonLines = chosenAddons().map((a) => `<br>+ ${escapeHtml(a.name)} · ${formatBRL(a.cents)}`).join('');
  const who = st.pro === 'any' ? 'Qualquer profissional (definida ao confirmar)' : proName(st.pro!);
  const top = netError ? `<div class="notice is-error" id="net" tabindex="-1" role="alert" style="margin-bottom:var(--s-4)"><p><b>Não conseguimos falar com o estúdio agora.</b> Seu pedido não foi duplicado.</p></div>` : topError ? `<div class="notice is-error" id="net" tabindex="-1" role="alert" style="margin-bottom:var(--s-4)"><p>${escapeHtml(topError)}</p></div>` : '';
  return `<h1 tabindex="-1">Confere se está tudo certo</h1>${top}<dl class="review">
    <div><dt>Serviço</dt><dd>${escapeHtml(s.name)} · ${formatDuration(s.duration_min)} · ${escapeHtml(formatPrice(s.price_cents, s.price_is_from))}${addonLines}</dd>${edit(1, 'serviço')}</div>
    <div><dt>Profissional</dt><dd>${escapeHtml(who)}</dd>${edit(2, 'profissional')}</div>
    <div><dt>Data e horário</dt><dd>${escapeHtml(formatLongDate(sl.start, tz))} · ${formatTime(sl.start, tz)}–${formatTime(end, tz)}</dd>${edit(3, 'data e horário')}</div>
    ${studio.address && !/definir|exemplo/i.test(studio.address) ? `<div><dt>Local</dt><dd>${escapeHtml(studio.address)}</dd></div>` : ''}
    <div><dt>Seus dados</dt><dd>${escapeHtml(st.name)}<br>${escapeHtml(maskPhone(st.phone))}${st.email ? `<br>${escapeHtml(st.email)}` : ''}${st.note ? `<br><span class="muted">${escapeHtml(st.note)}</span>` : ''}</dd>${edit(4, 'seus dados')}</div>
    <div><dt>Total</dt><dd class="total">${escapeHtml(t.label)}</dd></div></dl>
    ${t.from ? '<p class="notice">Valor a partir de — o valor final é combinado no atendimento.</p>' : ''}
    <p class="small" style="margin-top:var(--s-4)">Cancelamento ou remarcação até ${studio.cancel_window_h} h antes pelo link que você vai receber.</p>
    <p class="small">Nenhum pagamento é cobrado pelo site.${studio.is_sample ? ' Este é um projeto conceito: o agendamento é de exemplo e nenhum atendimento real vai acontecer.' : ''}</p>
    ${foot({ label: confirming ? 'Confirmando…' : netError ? 'Tentar de novo' : 'Confirmar agendamento', enabled: !confirming, action: 'confirm' })}`;
}

async function confirm() {
  if (confirming) return;
  const s = svc(), sl = st.slot; if (!s || !sl) return;
  confirming = true; netError = false; topError = ''; st.key ??= newKey(); persist();
  app.querySelector('[data-next]')?.setAttribute('aria-busy', 'true'); const btn = app.querySelector<HTMLButtonElement>('[data-next]'); if (btn) { btn.disabled = true; btn.textContent = 'Confirmando…'; }
  const adds = chosenAddons();
  const note = [adds.length ? `Adicionais: ${adds.map((a) => `${a.name} (${formatBRL(a.cents)})`).join(', ')}.` : '', st.note.trim()].filter(Boolean).join(' ').slice(0, 500);
  const honey = (document.querySelector<HTMLInputElement>('input[name=website]')?.value) ?? '';
  const r = await createBooking({ key: st.key, service: s.id, professional: st.pro === 'any' ? null : st.pro, start: sl.start, name: st.name.trim(), phone: st.phone, email: st.email.trim(), note, honeypot: honey });
  confirming = false;
  if (!r.ok) { netError = true; render(); (document.getElementById('net') as HTMLElement | null)?.focus(); return; }
  const d = r.data;
  if (!isApiError(d)) {
    const token = d.manage_token!;
    clear(); st = { ...blank(), done: { token, addonText: adds.map((a) => `${a.name} (${formatBRL(a.cents)})`).join(', ') } }; persist();
    return void renderDone();
  }
  switch (d.error) {
    case 'slot_taken': {
      altBanner = { alts: d.alternatives ?? [] }; setSlot(undefined); avail = null; winOffset = 0; go(3, false);
      (document.getElementById('alt-banner') as HTMLElement | null)?.focus(); return;
    }
    case 'validation': { errors = { [d.field === 'request' ? 'name' : d.field ?? 'name']: d.message }; st.step = 4; persist(); render(); (document.getElementById('err-sum') as HTMLElement | null)?.focus(); return; }
    case 'idempotency_conflict': st.key = undefined; persist(); topError = 'Não foi possível concluir. Tente confirmar de novo.'; break;
    default: topError = d.message;
  }
  render(); (document.getElementById('net') as HTMLElement | null)?.focus();
}

/* ---------- confirmation (rendered from the persisted appointment) ---------- */
async function renderDone() {
  const token = st.done!.token;
  app.innerHTML = '<div class="book-loading"><div class="skeleton"></div><div class="skeleton"></div></div>';
  let b: Booking | null = null;
  const r = await getBookingByToken(token);
  if (r.ok) b = r.data;
  if (!b) { app.innerHTML = `<h1 tabindex="-1">Não conseguimos abrir seu agendamento agora</h1><div class="notice is-error" role="alert"><p>Seu pedido foi enviado. Guarde este link para ver o agendamento:</p><p><a href="${base}agendamento/#t=${encodeURIComponent(token)}">Gerenciar agendamento</a></p><button class="btn btn-secondary" type="button" data-redo>Tentar de novo</button></div>`; focusTitle(); return; }
  const zone = b.timezone;
  const confirmed = b.status === 'confirmed', pending = b.status === 'pending';
  const title = confirmed ? 'Agendamento confirmado' : pending ? 'Solicitação recebida' : `Agendamento ${STATUS_LABEL[b.status]?.toLowerCase() ?? b.status}`;
  const lead = confirmed ? `Te esperamos ${formatLongDate(b.start_at, zone)}, às ${formatTime(b.start_at, zone)}.` : pending ? 'O estúdio confirma pelo WhatsApp em até 2 horas no horário de funcionamento.' : '';
  const price = b.price_is_from ? `Valor a partir de ${formatBRL(b.quoted_price_cents)} — o valor final é combinado no atendimento.` : `Valor: ${formatBRL(b.quoted_price_cents)}.`;
  const manage = `${base}agendamento/#t=${encodeURIComponent(token)}`;
  const wa = whatsappUrl(studio.whatsapp, WA_TEXT);
  const p05 = photos['05'];
  app.innerHTML = `<div class="done">
    ${imgTag('05', { sizes: '(min-width: 600px) 560px, 100vw', pos: '50% 20%', cls: 'photo' })}
    <div><span class="status" data-status="${b.status}" style="margin-bottom:var(--s-3)">${escapeHtml(STATUS_LABEL[b.status] ?? b.status)}</span>
    <h1 tabindex="-1" style="margin-top:var(--s-2)">${title}</h1><p class="lead">${lead}</p></div>
    <dl class="done__list">
      <div><dt>Serviço</dt><dd>${escapeHtml(b.service_name)}${st.done!.addonText ? `<br><span class="muted">Adicionais pedidos: ${escapeHtml(st.done!.addonText)} (valor combinado no atendimento)</span>` : ''}</dd></div>
      <div><dt>Profissional</dt><dd>${escapeHtml(clean(b.professional_name))}</dd></div>
      <div><dt>Quando</dt><dd>${escapeHtml(formatLongDate(b.start_at, zone))} · ${formatTime(b.start_at, zone)}–${formatTime(b.end_at, zone)}</dd></div>
      ${b.studio_address && !/definir|exemplo/i.test(b.studio_address) ? `<div><dt>Local</dt><dd>${escapeHtml(b.studio_address)}</dd></div>` : ''}
      <div><dt>Valor</dt><dd>${escapeHtml(price)}</dd></div>
      <div><dt>Política</dt><dd>Cancelamento até ${b.cancel_window_h} h antes e remarcação até ${b.reschedule_window_h} h antes, pelo link abaixo.</dd></div>
    </dl>
    <div class="actions"><a class="btn btn-lg" href="${manage}">Gerenciar agendamento</a><button class="btn btn-secondary btn-lg" type="button" data-ics>Adicionar à agenda</button>${wa ? `<a class="btn btn-secondary btn-lg" href="${wa}" rel="noopener">Falar no WhatsApp</a>` : ''}</div>
    <p class="small"><b>Guarde este link: é por ele que você remarca ou cancela.</b><br>Nenhum pagamento foi cobrado.${b.is_sample ? ' Projeto conceito: agendamento de exemplo.' : ''}</p>
    <p><a href="${base}agendar/" data-new>Fazer outro agendamento</a></p></div>`;
  void p05;
  app.querySelector('[data-ics]')?.addEventListener('click', () => downloadIcs(b!));
  focusTitle();
}
function downloadIcs(b: Booking) {
  const f = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Feitiva//Rose Nail Studio concept//PT', 'BEGIN:VEVENT', `UID:${b.appointment_id}@rose-nail-studio.example`, `DTSTAMP:${f(new Date().toISOString())}`,
    `DTSTART:${f(b.start_at)}`, `DTEND:${f(b.end_at)}`, `SUMMARY:${b.service_name} · ${b.studio_name}`, `LOCATION:${(b.studio_address ?? '').replace(/[,;]/g, ' ')}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = 'agendamento.ics'; a.click(); URL.revokeObjectURL(a.href);
}

/* ---------- summary sheet ---------- */
function openSummary(opener: HTMLElement) {
  const s = svc(), t = totals(); if (!s || !t) return;
  const dlg = makeDialog({ title: 'Resumo', body: `<dl class="review"><div><dt>Serviço</dt><dd>${escapeHtml(s.name)} · ${formatDuration(s.duration_min)} · ${escapeHtml(formatPrice(s.price_cents, s.price_is_from))}${chosenAddons().map((a) => `<br>+ ${escapeHtml(a.name)} · ${formatBRL(a.cents)}`).join('')}</dd></div>${st.pro ? `<div><dt>Profissional</dt><dd>${st.pro === 'any' ? 'Qualquer profissional' : escapeHtml(proName(st.pro))}</dd></div>` : ''}${st.slot ? `<div><dt>Quando</dt><dd>${escapeHtml(formatLongDate(st.slot.start, tz))} · ${formatTime(st.slot.start, tz)}</dd></div>` : ''}<div><dt>Total</dt><dd class="total">${escapeHtml(t.label)}</dd></div></dl>`, footer: '<button class="btn" type="button" data-close data-autofocus>Fechar</button>' });
  openDialog(dlg, opener);
}

/* ---------- events (delegated; app.innerHTML is replaced on every render) ---------- */
app.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const q = <T extends HTMLElement>(sel: string) => t.closest<T>(sel);
  if (q('[data-back]')) return go(Math.max(1, st.step - 1) as BookingState['step']);
  const tab = q('[data-tab]'); if (tab) { st.tab = tab.dataset.tab; persist(); return render(); }
  if (q('[data-summary]')) return openSummary(q('[data-summary]')!);
  const ed = q('[data-edit]'); if (ed) return go(Number(ed.dataset.edit) as BookingState['step']);
  const day = q('[data-day]'); if (day) { selDay = day.dataset.day; return render3Live(); }
  const slot = q('[data-slot]'); if (slot) {
    const sl = avail?.byDay.get(selDay ?? '')?.find((x) => x.slot_start === slot.dataset.slot); if (sl) { altBanner = null; document.getElementById('alt-banner')?.remove(); setSlot({ start: sl.slot_start, proIds: sl.professional_ids }); render3Live(); }
    return;
  }
  if (q('[data-more]')) { winOffset += 14; avail = null; return void loadAvail(); }
  if (q('[data-less]')) { winOffset = Math.max(0, winOffset - 14); avail = null; return void loadAvail(); }
  if (q('[data-reload-avail]')) return void loadAvail();
  if (q('[data-pickany]')) { st.pro = 'any'; persist(); return render(); }
  if (q('[data-clearpro]')) { st.pro = null; persist(); return render(); }
  const alt = q('[data-alt]'); if (alt) { setSlot({ start: alt.dataset.alt!, proIds: (alt.dataset.altPros ?? '').split(',').filter(Boolean) }); altBanner = null; return go(st.step === 3 ? 5 : st.step); }
  if (q('[data-allslots]')) { altBanner = null; document.getElementById('alt-banner')?.remove(); selDay = undefined; return void loadAvail(); }
  const jump = q('[data-jump]'); if (jump) { e.preventDefault(); document.getElementById('f-' + jump.dataset.jump)?.focus(); return; }
  if (q('[data-redo]')) return void renderDone();
  if (q('[data-new]')) { e.preventDefault(); clear(); st = blank(); persist(); render(); return; }
  const next = q<HTMLButtonElement>('[data-next]'); if (next && !next.disabled) {
    if (next.dataset.next === 'confirm') return void confirm();
    if (next.dataset.next === 'details') { if (!validate()) { render(); (document.getElementById('err-sum') as HTMLElement | null)?.focus(); return; } return go(5); }
    if (st.step === 1 && st.serviceId) return go(2);
    if (st.step === 2 && st.pro) { avail = null; winOffset = 0; return go(3); }
    if (st.step === 3 && st.slot) return go(4);
  }
});
app.addEventListener('change', (e) => {
  const t = e.target as HTMLInputElement;
  if (t.name === 'service') { setService(t.value); render(); app.querySelector<HTMLInputElement>('input[name=service]:checked')?.focus(); }
  else if (t.dataset.addon) { st.addons = t.checked ? [...new Set([...st.addons, t.dataset.addon])] : st.addons.filter((x) => x !== t.dataset.addon); persist(); const f = foot({ label: 'Continuar (1 serviço)', enabled: true }); app.querySelector('.book__foot')!.outerHTML = f; }
  else if (t.name === 'pro') { st.pro = t.value; st.slot = undefined; st.key = undefined; avail = null; persist(); render(); app.querySelector<HTMLInputElement>('input[name=pro]:checked')?.focus(); }
  else if (t.name === 'consent') { st.consent = t.checked; persist(); }
});
app.addEventListener('input', (e) => {
  const t = e.target as HTMLInputElement;
  if (t.name === 'name') st.name = t.value; else if (t.name === 'email') st.email = t.value; else if (t.name === 'note') st.note = t.value;
  else if (t.name === 'phone') { const pos = t.selectionStart; t.value = maskPhone(t.value); st.phone = t.value; if (pos !== null && pos >= t.value.length - 1) t.setSelectionRange(t.value.length, t.value.length); }
  else return;
  persist();
});

/* ---------- init ---------- */
(async () => {
  const r = await getCatalog();
  if (!r.ok) { app.innerHTML = `<h1 tabindex="-1">Agendar horário</h1><div class="notice is-error" role="alert"><p>Não conseguimos falar com o estúdio agora. Tente de novo em instantes.</p><p style="margin-top:var(--s-2)"><button class="btn btn-secondary" type="button" onclick="location.reload()">Tentar de novo</button></p></div>`; return; }
  cat = r.data; studio = cat.studio; tz = studio.timezone;
  const q = new URLSearchParams(location.search);
  const want = q.get('servico'), wantCat = q.get('categoria');
  if (!st.done) {
    const all = cat.categories.flatMap((c) => c.services);
    if (want && all.some((s) => s.id === want)) { setService(want); st.tab = cat.categories.find((c) => c.services.some((s) => s.id === want))?.name; if (st.step === 1) st.step = 2; persist(); }
    else if (wantCat) { const c = cat.categories.find((x) => fallbackArt(x.name).slug === wantCat); if (c) { st.tab = c.name; persist(); } }
    if (st.serviceId && !all.some((s) => s.id === st.serviceId)) { st = blank(); persist(); }
    if (st.step >= 3 && (!st.serviceId || !st.pro)) st.step = st.serviceId ? 2 : 1;
    if (st.step >= 4 && !st.slot) st.step = 3;
    if (st.step === 5 && !validate()) st.step = 4;
    errors = {};
  }
  render(); if (st.step > 1 && !st.done) focusTitle();
})();
