// Painel Maison Rosé — interface. Dados sempre via adaptador (Supabase ou demonstração em memória).
import { CONFIG } from './config.js';
import { createDemoAdapter } from './data/demo.js';
import { createSupabaseAdapter } from './data/supabase.js';
import { validateCostSettings } from './data/cost-settings.js';
import { addInventoryViews } from './inventory.js';
import { addFinanceViews } from './finance.js';
import { addR3Views } from './r3-views.js';
import { addReportingViews, businessDay, shiftDay } from './reporting.js';
import { brazilianWhatsApp, orderMessage, orderMessages, whatsappLink } from './order-messages.js';
import { catalogImage } from '../js/public-catalog.js';
import { UNITS } from '../lib/pricing.js';

const api = CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY ? createSupabaseAdapter(CONFIG) : createDemoAdapter();
const DEMO = api.mode === 'demo';
document.body.classList.toggle('demo', DEMO);
document.getElementById('demo-band').hidden = !DEMO;

// ---------- utilidades ----------
const $ = (s, el = document) => el.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = (reais) => Number(reais).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const cents = (c) => (c == null ? '—' : brl(c / 100));
const pctFmt = (v, d = 1) => (v == null ? '—' : `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: d, minimumFractionDigits: d })}%`);
const dateObj = (iso) => new Date(iso + 'T12:00:00');
const dShort = (iso) => dateObj(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '');
const wd = (iso) => dateObj(iso).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
const phoneFmt = (p) => (p && p.length >= 10 ? `(${p.slice(0, 2)}) ${p.slice(2, -4)}-${p.slice(-4)}` : p || '—');
const STATUS = { solicitado: 'Solicitado', orcado: 'Orçado', confirmado: 'Confirmado', em_producao: 'Em produção', pronto: 'Pronto', entregue: 'Entregue', cancelado: 'Cancelado' };
const NEXT = { orcado: [['confirmado', 'Confirmar e reservar agenda']], confirmado: [['em_producao', 'Iniciar produção']], em_producao: [['pronto', 'Marcar como pronto']], pronto: [['entregue', 'Marcar como entregue']] };
const UNIT_LABEL = { g: 'g', kg: 'kg', ml: 'ml', l: 'L', un: 'un' };
// Converte texto de campo em número (vírgula decimal). Vazio/ inválido → NaN (o validador recusa).
// "1.250,90" → 1250.9 · "129,90" → 129.9 · "129.90" → 129.9
const numIn = (v) => { let s = String(v ?? '').trim(); if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); return s === '' ? NaN : Number(s); };
const numInDot = (v) => { const s = String(v ?? '').trim().replace(',', '.'); return s === '' ? NaN : Number(s); };

let toastTimer;
function toast(msg, bad = false) {
  const t = $('#toast'); t.textContent = msg; t.classList.toggle('bad', bad); t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

// Diálogo: devolve os valores do formulário ou null se cancelado.
function dialog({ title, body = '', confirm = 'Confirmar', danger = false, validate, save, setup }) {
  const dlg = $('#dlg'), form = $('#dlg-form');
  form.innerHTML = `<h2 id="dlg-title">${esc(title)}</h2>${body}<p class="form-error" role="alert" hidden></p>
    <div class="actions"><button class="btn" value="cancel" type="submit" formnovalidate>Cancelar</button>
    <button class="btn ${danger ? 'danger' : 'primary'}" value="ok" type="submit">${esc(confirm)}</button></div>`;
  return new Promise((resolve) => {
    let saving = false, attempt;
    const preventCancel = (e) => { if (saving) e.preventDefault(); };
    const onSubmit = async (e) => {
      if (e.submitter?.value !== 'ok') return;
      const data = Object.fromEntries(new FormData(form));
      const err = validate?.(data);
      if (err) { e.preventDefault(); const p = $('.form-error', form); p.textContent = err; p.hidden = false; return; }
      if (save) {
        e.preventDefault();
        if (saving) return;
        const signature = JSON.stringify(data);
        if (attempt?.signature !== signature) attempt = { signature, id: crypto.randomUUID() };
        const error = $('.form-error', form), controls = [...form.elements].filter((el) => !el.disabled);
        saving = true;
        error.hidden = true;
        controls.forEach((el) => { el.disabled = true; });
        try {
          await save(data, attempt.id);
          form.dataset.result = signature;
          dlg.close('ok');
        } catch (err) {
          if (err.code === 'SESSION_EXPIRED') { dlg.close('cancel'); showLogin(err.message); return; }
          error.textContent = err.message;
          error.hidden = false;
        } finally {
          saving = false;
          controls.forEach((el) => { el.disabled = false; });
        }
        return;
      }
      form.dataset.result = JSON.stringify(data);
    };
    form.addEventListener('submit', onSubmit);
    dlg.addEventListener('cancel', preventCancel);
    dlg.addEventListener('close', () => {
      form.removeEventListener('submit', onSubmit);
      dlg.removeEventListener('cancel', preventCancel);
      const r = dlg.returnValue === 'ok' && form.dataset.result ? JSON.parse(form.dataset.result) : null;
      delete form.dataset.result; resolve(r);
    }, { once: true });
    setup?.(form);
    dlg.returnValue = ''; dlg.showModal();
    $('input,select,textarea', form)?.focus();
  });
}

const main = $('#main');
const loading = (title) => { main.innerHTML = `<div class="page-head"><div><h1>${esc(title)}</h1></div></div><div class="card" aria-busy="true"><div class="skeleton"></div><div class="skeleton" style="width:70%"></div><div class="skeleton" style="width:85%"></div><span class="muted small">Carregando…</span></div>`; };
const errorState = (title, err) => {
  main.innerHTML = `<div class="page-head"><div><h1>${esc(title)}</h1></div></div><div class="state error" role="alert"><p><b>Não foi possível carregar.</b> ${esc(err.message)}</p><button class="btn" id="retry">Tentar de novo</button></div>`;
  $('#retry').onclick = () => route();
};
const empty = (msg, extra = '') => `<div class="state"><p>${esc(msg)}</p>${extra}</div>`;
const head = (title, sub = '', right = '') => `<div class="page-head"><div><h1>${esc(title)}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${right}</div>`;
async function act(fn, okMsg) {
  try { await fn(); if (okMsg) toast(okMsg); return true; } catch (e) {
    if (e.code === 'SESSION_EXPIRED') { showLogin(e.message); return false; } // volta ao login dizendo que não salvou
    toast(e.message, true); return false;
  }
}

// ---------- telas ----------
const views = {};

views.painel = async () => {
  const seq = routeSeq;
  const day = businessDay(), weekEnd = shiftDay(day, 6);
  const [orders, products, cap, inventory, finance, createdToday] = await Promise.all([
    api.listOrders(), api.listProducts(), api.listCapacity(day, weekEnd), api.inventoryOverview(),
    api.financeOverview(day.slice(0, 7) + '-01', day), api.listReportOrders(day, day),
  ]);
  if (seq !== routeSeq) return;
  const open = orders.filter((o) => o.status === 'solicitado');
  const quoted = orders.filter((o) => o.status === 'orcado');
  const active = orders.filter((o) => ['confirmado', 'em_producao', 'pronto'].includes(o.status));
  const week = active.filter((o) => o.event_date >= day && o.event_date <= weekEnd);
  const capTotal = cap.reduce((a, c) => a + c.capacity_units, 0), capUsed = cap.reduce((a, c) => a + c.used_units, 0);
  const upcoming = week.slice(0, 6);
  const low = inventory.stock.filter((i) => i.active && i.minimum != null && i.available < i.minimum);
  const expiring = new Set(inventory.batches.filter((b) => b.expires >= day && b.expires <= shiftDay(day, 7)).map((b) => b.ingredient_id));
  const estimates = finance.profit.filter((p) => p.operating_estimate_cents != null);
  const profit = estimates.reduce((total, p) => total + Number(p.operating_estimate_cents), 0);
  main.innerHTML = head('Visão geral', `Indicadores de ${esc(dShort(day))} no horário de Brasília${DEMO ? ' · Dados fictícios da demonstração' : ''}.`,
    '<a class="btn primary" href="#/nova-encomenda">Nova encomenda</a>') + `
  <div class="grid kpis">
    <div class="kpi"><span>Pedidos recebidos hoje</span><b>${createdToday.length}</b></div>
    <a class="kpi" href="#/encomendas?s=solicitado" style="text-decoration:none;color:inherit"><span>Pedidos aguardando orçamento</span><b>${open.length}</b><span>${quoted.length} orçado(s) aguardando confirmação</span></a>
    <div class="kpi"><span>Encomendas nos próximos 7 dias</span><b>${week.length}</b><span>confirmadas, em produção ou prontas</span></div>
    <div class="kpi"><span>Ocupação da agenda (7 dias)</span><b>${capTotal ? Math.round((capUsed / capTotal) * 100) : 0}%</b><span>${capUsed} de ${capTotal} unidades de produção</span></div>
  </div>
  <div class="grid two">
    <section class="card"><div class="section-title"><h2>Operação</h2><a href="#/agenda">Ver agenda</a></div>
      <p>${active.filter((o) => o.status === 'confirmado').length} confirmados · ${active.filter((o) => o.status === 'em_producao').length} em produção ·
        ${active.filter((o) => o.status === 'pronto' && o.fulfillment === 'retirada').length} prontos para retirada</p>
      <p>${week.filter((o) => o.fulfillment === 'entrega').length} entregas previstas em 7 dias ·
        ${active.filter((o) => o.event_date < day).length} pedidos ativos atrasados</p>
      <p><a href="#/estoque">${low.length} ingredientes abaixo do mínimo</a> · ${expiring.size} ingredientes com lotes a vencer em 7 dias</p>
    </section>
    <section class="card"><div class="section-title"><h2>Financeiro no mês</h2><a href="#/relatorios">Ver relatórios</a></div>
      <p>Entradas realizadas <b>${cents(finance.cash.inflows)}</b> · Saldo registrado <b>${cents(finance.cash.ending_balance)}</b></p>
      <p>A receber <b>${cents(finance.totals.receivable)}</b> · A pagar <b>${cents(finance.totals.payable)}</b></p>
      <p>Resultado operacional estimado <b>${cents(estimates.length ? profit : null)}</b> · ${estimates.length} de ${finance.profit.length} registros de custo</p>
    </section>
  </div>
  <div class="grid two" style="margin-top:16px">
    <section class="card"><div class="section-title"><h2>Próximas encomendas</h2><a href="#/encomendas">ver todas</a></div>
      ${upcoming.length ? `<div class="table-wrap"><table><thead><tr><th>Data</th><th>Cliente</th><th>Itens</th><th>Estado</th></tr></thead><tbody>
      ${upcoming.map((o) => `<tr><td>${esc(wd(o.event_date))} ${esc(dShort(o.event_date))}</td><td>${esc(o.customer?.name)}</td><td>${esc(o.items.map((i) => `${i.qty}× ${i.product_name}`).join(', '))}</td><td><span class="badge ${o.status}">${STATUS[o.status]}</span></td></tr>`).join('')}
      </tbody></table></div>` : empty('Nenhuma encomenda futura.')}
    </section>
    <section class="card"><div class="section-title"><h2>Catálogo</h2><a href="#/catalogo">gerenciar</a></div>
      <p>${products.filter((p) => p.published).length} produto(s) visíveis no site · ${products.filter((p) => !p.published).length} rascunho(s)</p>
      <p class="muted small">Preços só mudam quando você publica uma simulação na <a href="#/calculadora">calculadora</a>.</p>
    </section>
  </div>`;
};

views.encomendas = async (params) => {
  const orders = await api.listOrders();
  const filter = params.get('s') || 'abertas';
  const groups = { abertas: (o) => !['entregue', 'cancelado'].includes(o.status), ...Object.fromEntries(Object.keys(STATUS).map((s) => [s, (o) => o.status === s])), todas: () => true };
  const list = orders.filter(groups[filter] || groups.abertas);
  const chip = (k, label) => `<button class="chip" data-filter="${k}" aria-pressed="${k === filter}">${label} <span class="muted">${orders.filter(groups[k]).length}</span></button>`;
  main.innerHTML = head('Encomendas', 'Pedidos do site chegam como <b>solicitados</b>. A agenda só é reservada quando você confirma, depois de enviar o orçamento.',
    '<a class="btn primary" href="#/nova-encomenda">Nova encomenda</a>') +
    `<div class="chips" role="group" aria-label="Filtrar por estado">${chip('abertas', 'Em aberto')}${Object.entries(STATUS).map(([k, v]) => chip(k, v)).join('')}${chip('todas', 'Todas')}</div>
    <div class="orders">${list.length ? list.map(orderCard).join('') : empty('Nenhuma encomenda neste filtro.')}</div>`;
  main.querySelectorAll('[data-filter]').forEach((b) => (b.onclick = () => { location.hash = `#/encomendas?s=${b.dataset.filter}`; }));
  main.querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => orderAction(b.dataset.id, b.dataset.act, orders.find((o) => o.id === b.dataset.id))));
};
views['nova-encomenda'] = async () => {
  const seq = routeSeq;
  const [products, options] = await Promise.all([api.listProducts(), api.listOrderOptions()]);
  if (seq !== routeSeq || $('#app').hidden) return;
  main.innerHTML = head('Nova encomenda', 'O pedido entra como orçado. Confirme na lista após a aprovação do cliente para reservar a agenda.',
    '<a class="btn" href="#/encomendas">Voltar às encomendas</a>') + (products.length ? `
    <form class="card" id="manual-order">
      <fieldset style="border:0;margin:0;padding:0;min-width:0">
        <div class="form-grid">
          <label>Nome do cliente<input name="name" required minlength="2" maxlength="120"></label>
          <label>Telefone com DDD<input name="phone" type="tel" required maxlength="40"></label>
          <label>E-mail (opcional)<input name="email" type="email" maxlength="254"></label>
          <div><button class="btn small" id="find-customer" type="button">Buscar cliente pelo telefone</button>
          <p id="customer-choice" class="hint" role="status"></p></div>
          <label>Data da encomenda<input name="date" type="date" required></label>
          <label>Entrega ou retirada<select name="fulfillment"><option value="retirada">Retirada</option><option value="entrega">Entrega</option></select></label>
          <label data-address hidden>Endereço de entrega<input name="address" maxlength="300"></label>
          <label>Orçamento total (R$)<input name="quote" inputmode="decimal" required></label>
        </div>
        <h2 style="margin:20px 0 8px">Produtos</h2>
        <div id="manual-lines"></div>
        <button class="btn small" id="manual-add" type="button">Adicionar produto</button>
        <label style="margin:16px 0">Observações<textarea name="notes" maxlength="1000" rows="3"></textarea></label>
        <p class="form-error" role="alert" hidden></p>
        <div class="actions" style="margin-top:14px"><button class="btn primary" type="submit">Salvar encomenda</button></div>
      </fieldset>
    </form>` : empty('Cadastre um produto antes de registrar uma encomenda.', '<a class="btn" href="#/catalogo">Abrir catálogo</a>'));
  if (!products.length) return;
  const form = $('#manual-order'), fields = $('fieldset', form), lines = $('#manual-lines'), add = $('#manual-add');
  const error = $('.form-error', form);
  let attempt, selectedCustomer;
  const customerChoice = $('#customer-choice', form);
  for (const field of ['name', 'phone', 'email']) form.elements[field].addEventListener('input', () => {
    if (!selectedCustomer) return;
    selectedCustomer = null;
    customerChoice.textContent = 'Os dados foram alterados. Busque novamente para escolher um cadastro.';
  });
  $('#find-customer', form).onclick = async () => {
    const phone = form.elements.phone.value.trim();
    const button = $('#find-customer', form);
    button.disabled = true;
    try {
      const matches = await api.findCustomersByPhone(phone);
      if (seq !== routeSeq || form.elements.phone.value.trim() !== phone) return;
      if (!matches.length) { customerChoice.textContent = 'Nenhum cadastro encontrado para esse telefone.'; return; }
      const choice = await dialog({
        title: 'Vincular cliente existente', confirm: 'Usar cadastro selecionado',
        body: `<p>Confira a identidade do cliente. Pessoas diferentes podem compartilhar o mesmo telefone.</p>
          <label>Cadastro <select name="customerId" required><option value="">Selecione</option>
          ${matches.map((customer) => `<option value="${esc(customer.id)}">${esc(customer.name)}${customer.email ? ' · ' + esc(customer.email) : ''}</option>`).join('')}</select></label>`,
      });
      if (!choice || seq !== routeSeq) return;
      selectedCustomer = matches.find((customer) => customer.id === choice.customerId);
      if (!selectedCustomer) return;
      for (const field of ['name', 'phone', 'email']) form.elements[field].value = selectedCustomer[field] ?? '';
      customerChoice.textContent = 'Cadastro vinculado: ' + selectedCustomer.name;
    } catch (err) {
      if (seq !== routeSeq) return;
      if (err.code === 'SESSION_EXPIRED') return showLogin(err.message);
      customerChoice.textContent = err.message;
    } finally {
      button.disabled = false;
    }
  };
  const updateButtons = () => {
    add.disabled = lines.children.length >= 10;
    lines.querySelectorAll('[data-remove]').forEach((button) => { button.disabled = lines.children.length === 1; });
  };
  function addLine() {
    const row = document.createElement('fieldset');
    row.className = 'card';
    row.style.cssText = 'margin:0 0 12px;min-width:0';
    row.innerHTML = `<legend>Item da encomenda</legend><div class="form-grid">
      <label>Produto<select data-product>${products.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></label>
      <label>Quantidade<input data-qty type="number" min="1" max="5" value="1" required></label>
      <label>Personalização (opcional)<input data-customization maxlength="300" placeholder="Ex.: texto da decoração"></label>
      </div><div data-options></div><button class="btn small" type="button" data-remove>Remover item</button>`;
    const select = $('[data-product]', row), choices = $('[data-options]', row);
    select.onchange = () => {
      choices.innerHTML = options.filter((opt) => opt.product_id === select.value).map((opt) =>
        `<label><input type="checkbox" value="${esc(opt.id)}"> ${esc(opt.label)}</label>`).join('');
    };
    select.onchange();
    $('[data-remove]', row).onclick = () => { row.remove(); updateButtons(); add.focus(); };
    lines.append(row);
    updateButtons();
    return select;
  }
  add.onclick = () => addLine().focus();
  addLine();
  const address = $('[data-address]', form);
  form.elements.fulfillment.onchange = () => {
    address.hidden = form.elements.fulfillment.value !== 'entrega';
    form.elements.address.required = !address.hidden;
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (fields.disabled) return;
    error.hidden = true;
    const values = new FormData(form);
    const read = (name) => values.get(name).trim();
    const quote = read('quote');
    const total = numInDot(quote);
    if (!/^\d+(?:[.,]\d{1,2})?$/.test(quote) || total > 100000) {
      error.textContent = 'Informe um orçamento entre R$ 0 e R$ 100.000, com até duas casas decimais.';
      error.hidden = false;
      form.elements.quote.focus();
      return;
    }
    const payload = {
      name: read('name'), phone: read('phone'), email: read('email'), date: read('date'),
      ...(selectedCustomer ? { customerId: selectedCustomer.id } : {}),
      fulfillment: read('fulfillment'), address: address.hidden ? '' : read('address'), notes: read('notes'),
      quotedTotalCents: Math.round(total * 100),
      items: [...lines.children].map((row) => ({
        productId: $('[data-product]', row).value, qty: Number($('[data-qty]', row).value),
        customization: $('[data-customization]', row).value.trim(),
        options: [...row.querySelectorAll('[data-options] input:checked')].map((input) => input.value),
      })),
    };
    const signature = JSON.stringify(payload);
    if (attempt?.signature !== signature) attempt = { signature, key: crypto.randomUUID() };
    fields.disabled = true;
    try {
      const order = await api.createOrder({ ...payload, idempotencyKey: attempt.key });
      if (seq === routeSeq) {
        toast(`Encomenda ${order.code} registrada.`);
        location.hash = '#/encomendas';
      }
    } catch (err) {
      if (seq !== routeSeq) return;
      if (err.code === 'SESSION_EXPIRED') return showLogin(err.message);
      error.textContent = err.message;
      error.hidden = false;
    } finally {
      fields.disabled = false;
    }
  };
};
function orderCard(o) {
  const ref = o.items.reduce((a, i) => a + ((i.unit_price_cents || 0) + (i.extra_cents || 0)) * i.qty, 0);
  const acts = [];
  if (['solicitado', 'orcado'].includes(o.status)) acts.push(`<button class="btn ${o.status === 'solicitado' ? 'primary' : ''} small" data-act="quote" data-id="${o.id}">${o.status === 'orcado' ? 'Refazer orçamento' : 'Enviar orçamento'}</button>`);
  for (const [s, label] of NEXT[o.status] || []) acts.push(`<button class="btn primary small" data-act="${s}" data-id="${o.id}">${label}</button>`);
  if (['solicitado','orcado'].includes(o.status)) acts.push(`<a class="btn small" href="#/revisar-estoque?pedido=${esc(o.id)}">Revisar ficha para produção</a>`);
  if (!['entregue', 'cancelado'].includes(o.status)) acts.push(`<button class="btn danger small" data-act="cancelado" data-id="${o.id}">Cancelar</button>`);
  if (!DEMO && brazilianWhatsApp(o.customer?.phone)) acts.push(`<button class="btn small" data-act="whatsapp" data-id="${esc(o.id)}">Preparar mensagem</button>`);
  if (!DEMO && ['solicitado','orcado','confirmado','em_producao','pronto'].includes(o.status) && o.quoted_total_cents) acts.push(`<button class="btn small" data-act="sinal" data-id="${esc(o.id)}">Registrar sinal/pagamento</button>`);
  if (!DEMO && ['confirmado','em_producao','pronto'].includes(o.status)) acts.push(`<button class="btn small" data-act="reorcar" data-id="${esc(o.id)}">Novo orçamento</button>`);
  if (o.source === 'painel') acts.push(`<button class="btn small" data-act="rastreio" data-id="${esc(o.id)}">Gerar chave de acompanhamento</button>`);
  return `<details class="order"><summary>
    <div class="when"><small>${esc(wd(o.event_date))}</small>${esc(dShort(o.event_date))}</div>
    <div class="who"><b>${esc(o.customer?.name)}</b><span class="muted small">${esc(o.public_code)} · ${esc(o.items.map((i) => `${i.qty}× ${i.product_name}`).join(', '))}</span></div>
    <span class="badge ${o.status}">${STATUS[o.status]}</span>${o.review_reason ? `<span class="badge solicitado" title="${esc(o.review_reason)}">revisar</span>` : ''}</summary>
    <div class="body">
      ${o.review_reason ? `<p class="form-error">Pedido marcado para revisão: ${esc(o.review_reason)}. Confirme o contato antes de orçar.</p>` : ''}
      <dl class="kv"><div><dt>Contato</dt><dd>${esc(phoneFmt(o.customer?.phone))}${o.customer?.email ? `<br>${esc(o.customer.email)}` : ''}</dd></div>
      <div><dt>Entrega</dt><dd>${o.fulfillment === 'entrega' ? `Entrega · ${esc(o.address)}` : 'Retirada na loja'}</dd></div>
      <div><dt>Ocupa na agenda</dt><dd>${o.capacity_units} unidade(s) ${o.capacity_reserved ? '· <b>reservada</b>' : '· não reservada'}</dd></div>
      <div><dt>Orçamento</dt><dd>${o.quoted_total_cents == null ? '<span class="muted">ainda não enviado</span>' : cents(o.quoted_total_cents)}</dd></div></dl>
      <div class="table-wrap"><table><thead><tr><th>Item</th><th>Opções</th><th class="num">Qtd</th><th class="num">Referência</th></tr></thead><tbody>
      ${o.items.map((i) => `<tr><td>${esc(i.product_name)}</td><td>${esc([...(i.options_snapshot || []).map((x) => x.label), i.customization].filter(Boolean).join(', ') || '—')}</td><td class="num">${i.qty}</td><td class="num">${cents(((i.unit_price_cents || 0) + (i.extra_cents || 0)) * i.qty)}</td></tr>`).join('')}
      <tr class="total"><td colspan="3">Referência pelos preços do site no dia do pedido</td><td class="num">${cents(ref)}</td></tr></tbody></table></div>
      ${o.notes ? `<p><b>Observações do cliente:</b> ${esc(o.notes)}</p>` : ''}
      ${acts.length ? `<div class="actions">${acts.join('')}</div>` : ''}
    </div></details>`;
}
async function orderAction(id, act, o) {
  if (act === 'sinal' || act === 'reorcar') {
    const sinal = act === 'sinal';
    const r = await dialog({ title: sinal ? `Sinal ou pagamento · ${o.public_code}` : `Novo orçamento · ${o.public_code}`, confirm: 'Registrar',
      body: sinal
        ? `<label>Valor (R$)<input name="v" inputmode="decimal" required></label><label>Forma<select name="m">${['pix','dinheiro','credito','debito','transferencia','outro'].map((m) => `<option>${m}</option>`).join('')}</select></label><label>Observação<input name="n" maxlength="300" required value="Sinal"></label>`
        : `<p class="muted">A diferença vira ajuste na conta a receber; valor abaixo do já pago vira reembolso devido.</p><label>Novo total (R$)<input name="v" inputmode="decimal" required></label><label>Motivo<input name="n" maxlength="300" required></label>`,
      validate: (d) => { const v = numIn(d.v); return Number.isFinite(v) && v >= (sinal ? 0.01 : 0) && v <= 100000 ? (String(d.n || '').trim().length >= 3 ? null : 'Informe o motivo.') : 'Valor inválido.'; } });
    if (!r) return;
    const cents = Math.round(numIn(r.v) * 100);
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
    if (await act2(() => sinal ? api.financeCommand('deposit', { orderId: id, date: today, amountCents: cents, method: r.m, note: r.n.trim() }, crypto.randomUUID())
      : api.requoteOrder(id, cents, r.n.trim()), sinal ? 'Pagamento registrado.' : 'Novo orçamento registrado.')) route();
    return;
  }
  if (act === 'rastreio') {
    let credentials;
    const saved = await dialog({
      title: 'Gerar chave de acompanhamento?', confirm: 'Gerar chave',
      body: '<p>Uma nova chave invalida a anterior. Compartilhe o código e a nova chave em um canal privado.</p>',
      save: async () => { credentials = await api.rotateManualTracking(id); },
    });
    if (!saved || !credentials) return;
    await dialog({
      title: 'Chave de acompanhamento', confirm: 'Fechar',
      body: `<p>${DEMO ? 'Chave fictícia para demonstração.' : 'Copie a chave antes de fechar esta janela.'}</p>
        <label>Código<input readonly value="${esc(credentials.code)}"></label>
        <label>Chave<input readonly value="${esc(credentials.secret)}" autocomplete="off"></label>`,
    });
    $('#dlg-form').replaceChildren();
    return;
  }
  if (act === 'whatsapp') {
    const options = Object.entries(orderMessages).filter(([key]) =>
      (key !== 'orcamento' || o.quoted_total_cents != null) &&
      (key !== 'rastreio' || o.source === 'site') &&
      (key !== 'retirada' || o.fulfillment === 'retirada') &&
      (key !== 'entrega' || o.fulfillment === 'entrega'));
    await dialog({
      title: 'Mensagem para o cliente', confirm: 'Fechar',
      body: `<label>Modelo <select name="template">${options.map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select></label>
        <p id="message-preview" aria-live="polite"></p>
        <p class="hint">Confira o destinatário ${esc(phoneFmt(o.customer.phone))} e a mensagem antes de enviar.</p>
        <a class="btn primary" id="message-open" target="_blank" rel="noopener noreferrer">Abrir WhatsApp</a>`,
      setup(form) {
        const update = () => {
          const message = orderMessage(form.elements.template.value, {
            code: o.public_code, date: o.event_date.split('-').reverse().join('/'),
            quote: o.quoted_total_cents == null ? null : cents(o.quoted_total_cents),
          });
          $('#message-preview', form).textContent = message;
          $('#message-open', form).href = whatsappLink(o.customer.phone, message);
        };
        form.elements.template.onchange = update;
        update();
      },
    });
    return;
  }
  if (act === 'quote') {
    const ref = o.items.reduce((a, i) => a + ((i.unit_price_cents || 0) + (i.extra_cents || 0)) * i.qty, 0);
    const r = await dialog({ title: `Orçamento ${o.public_code}`, confirm: 'Registrar orçamento',
      body: `<p class="muted">Valor combinado com o cliente (inclua entrega, decoração etc.). O envio ao cliente continua sendo feito por você, pelo WhatsApp.</p>
        <label>Total do orçamento (R$)<input name="v" inputmode="decimal" required value="${(((o.quoted_total_cents ?? ref) || 0) / 100).toFixed(2).replace('.', ',')}"></label>`,
      validate: (d) => { const v = numIn(d.v); return Number.isFinite(v) && v >= 0 && v <= 100000 ? null : 'Informe um valor entre R$ 0 e R$ 100.000.'; } });
    if (!r) return;
    if (await act2(() => api.quoteOrder(id, Math.round(numIn(r.v) * 100)), 'Orçamento registrado.')) route();
    return;
  }
  const msgs = { confirmado: ['Confirmar encomenda?', `Reserva ${o.capacity_units} unidade(s) da agenda de ${dShort(o.event_date)}. Só confirme depois que o cliente aceitar o orçamento.`, 'Confirmar'],
    cancelado: ['Cancelar encomenda?', o.capacity_reserved ? 'A capacidade reservada volta para a agenda. Esta ação não pode ser desfeita.' : 'Esta ação não pode ser desfeita.', 'Cancelar encomenda'] };
  if (msgs[act]) { const [t, b, c] = msgs[act]; if (!(await dialog({ title: t, body: `<p>${esc(b)}</p>`, confirm: c, danger: act === 'cancelado' }))) return; }
  try {
    await api.setOrderStatus(id, act); toast(`Encomenda: ${STATUS[act].toLowerCase()}.`); route();
  } catch (e) {
    if (e.code === 'SESSION_EXPIRED') { showLogin(e.message); return; }
    if (e.code !== 'STOCK_BLOCKED' || !['confirmado', 'em_producao'].includes(act) || /personaliza/.test(e.message)) { toast(e.message, true); return; }
    // exceção de falta: explícita, com motivo; o banco registra a falta e nunca deixa saldo negativo
    const r = await dialog({ title: 'Estoque insuficiente', confirm: 'Prosseguir com exceção', danger: true,
      body: `<p>${esc(e.message)}</p><p class="muted">Prosseguir reserva/baixa só o saldo existente e registra a falta para conferência.</p><label>Motivo<input name="why" maxlength="300" required></label>`,
      validate: (d) => (String(d.why || '').trim().length >= 3 ? null : 'Informe o motivo.') });
    if (!r) return;
    if (await act2(() => api.setOrderStatus(id, act, r.why.trim()), 'Encomenda atualizada com exceção registrada.')) route();
  }
}
const act2 = act;

views.agenda = async () => {
  const seq = routeSeq, day = businessDay();
  const [cap, orders] = await Promise.all([api.listCapacity(day, shiftDay(day, 27)), api.listOrders()]);
  if (seq !== routeSeq) return;
  const byDay = Object.fromEntries(cap.map((c) => [c.day, c]));
  const days = Array.from({ length: 28 }, (_, i) => shiftDay(day, i));
  main.innerHTML = head('Agenda e capacidade', 'Capacidade = quantas unidades de produção cabem no dia (um bolo assinatura ocupa 2). Só encomendas confirmadas ocupam.') +
    `<div class="days">${days.map((d) => {
      const c = byDay[d] || { capacity_units: 0, used_units: 0 };
      const pend = orders.filter((o) => o.event_date === d && ['solicitado', 'orcado'].includes(o.status)).length;
      const pct = c.capacity_units ? Math.min(100, (c.used_units / c.capacity_units) * 100) : 0;
      return `<div class="day ${c.capacity_units === 0 ? 'closed' : ''}"><div class="d"><span class="muted small">${esc(wd(d))}</span><b>${esc(dShort(d))}</b></div>
        <div class="bar ${c.used_units >= c.capacity_units && c.capacity_units ? 'full' : ''}" role="img" aria-label="${c.used_units} de ${c.capacity_units} ocupadas"><i style="width:${pct}%"></i></div>
        <span class="small">${c.capacity_units === 0 ? 'Fechado' : `${c.used_units}/${c.capacity_units} ocupadas`}${pend ? ` · ${pend} pedido(s) em aberto` : ''}</span>
        <form data-day="${d}"><label class="sr" style="display:contents"><span class="small">Total</span><input name="u" inputmode="numeric" value="${c.capacity_units}" aria-label="Capacidade de ${esc(dShort(d))}"></label><button class="btn small">Salvar</button></form></div>`;
    }).join('')}</div>`;
  main.querySelectorAll('form[data-day]').forEach((f) => (f.onsubmit = async (e) => {
    e.preventDefault();
    const u = Number(f.u.value);
    if (!Number.isInteger(u) || u < 0 || u > 200) return toast('Capacidade: número inteiro entre 0 e 200.', true);
    if (await act(() => api.setCapacity(f.dataset.day, u), 'Capacidade atualizada.')) route();
  }));
};

// ---- calculadora ----
const calcState = { pid: null, version: '', margin: '', fees: '', discount: '0' };
const percentInput = (rate) => (rate * 100).toLocaleString('pt-BR', { useGrouping: false, maximumFractionDigits: 15 });
let savingCosts;
views.custos = async () => {
  const seq = routeSeq;
  const settings = await api.getSettings();
  if (seq !== routeSeq || $('#app').hidden) return;
  const money = (key) => (settings[key] / 100).toFixed(2).replace('.', ',');
  main.innerHTML = head('Configurações de custos', 'Os valores entram nas próximas simulações. O histórico e os preços publicados são preservados.',
    '<a class="btn" href="#/calculadora">Voltar à calculadora</a>') + `
    <form class="card" id="cost-settings">
      <div class="form-grid">
        <label>Despesas fixas mensais (R$)<input name="overhead" inputmode="decimal" value="${money('overhead_monthly_cents')}" required></label>
        <label>Mão de obra por hora (R$)<input name="labor" inputmode="decimal" value="${money('labor_hour_cents')}" required></label>
        <label>Produção mensal estimada (unidades)<input name="units" inputmode="numeric" value="${esc(settings.units_monthly)}" required></label>
        <label>Taxa fixa por unidade (R$)<input name="fixed" inputmode="decimal" value="${money('fixed_fee_cents')}" required></label>
        <label>Taxas sobre a venda (%)<input name="fees" inputmode="decimal" value="${esc(percentInput(settings.pct_fees))}" required></label>
        <label>Margem de lucro padrão (%)<input name="margin" inputmode="decimal" value="${esc(percentInput(settings.default_margin))}" required></label>
      </div>
      <p class="hint">Use vírgula ou ponto para os decimais, sem separador de milhares. Taxas percentuais e margem devem somar menos de 100%.</p>
      <p class="form-error" role="alert" hidden></p>
      <div class="actions" style="margin-top:14px"><button class="btn primary" type="submit">Salvar configurações</button></div>
    </form>`;
  const form = $('#cost-settings'), button = $('button', form), error = $('.form-error', form);
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (button.disabled || savingCosts) return;
    error.hidden = true;
    const fields = new FormData(form);
    const read = (key, pattern) => {
      const value = fields.get(key).trim();
      return pattern.test(value) ? numInDot(value) : NaN;
    };
    const decimal = /^\d+(?:[.,]\d+)?$/;
    const amount = (key) => Math.round(100 * read(key, /^\d+(?:[.,]\d{1,2})?$/));
    button.disabled = true;
    try {
      const next = validateCostSettings({
        overhead_monthly_cents: amount('overhead'), labor_hour_cents: amount('labor'),
        units_monthly: read('units', /^\d+$/), fixed_fee_cents: amount('fixed'),
        pct_fees: read('fees', decimal) / 100, default_margin: read('margin', decimal) / 100,
      });
      form.querySelectorAll('input').forEach((input) => { input.readOnly = true; });
      savingCosts = api.saveSettings(next);
      await savingCosts;
      calcState.margin = calcState.fees = '';
      if (seq === routeSeq) toast('Configurações de custos salvas.');
    } catch (err) {
      if (seq !== routeSeq) return;
      if (err.code === 'SESSION_EXPIRED') return showLogin(err.message);
      error.textContent = err.message;
      error.hidden = false;
    } finally {
      savingCosts = null;
      form.querySelectorAll('input').forEach((input) => { input.readOnly = false; });
      button.disabled = false;
    }
  };
};
views.calculadora = async (params) => {
  const seq = routeSeq;
  await savingCosts?.catch(() => {});
  const [products, settings] = await Promise.all([api.listProducts(), api.getSettings()]);
  if (seq !== routeSeq || $('#app').hidden) return;
  const withRecipe = products;
  if (params.get('p')) calcState.pid = params.get('p');
  if (!calcState.pid || !products.some((p) => p.id === calcState.pid)) calcState.pid = products[0]?.id;
  if (calcState.margin === '') calcState.margin = percentInput(settings.default_margin);
  if (calcState.fees === '') calcState.fees = percentInput(settings.pct_fees);
  const recipes = calcState.pid ? await api.listRecipes(calcState.pid) : [];
  if (seq !== routeSeq || $('#app').hidden) return;
  const prod = products.find((p) => p.id === calcState.pid);
  main.innerHTML = head('Calculadora de preço', 'Simular não muda nada no site. O preço só muda quando você publica uma simulação guardada.',
    '<a class="btn" href="#/custos">Configurações de custos</a>') + `
  <div class="grid calc">
    <form class="card" id="calc-form" novalidate>
      <div style="display:grid;gap:12px">
        <label>Produto<select name="pid">${withRecipe.map((p) => `<option value="${p.id}" ${p.id === calcState.pid ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
        <label>Ficha técnica<select name="version"><option value="">Mais recente${recipes[0] ? ` (v${recipes[0].version})` : ''}</option>${recipes.slice(1).map((r) => `<option value="${r.version}" ${String(r.version) === calcState.version ? 'selected' : ''}>v${r.version}</option>`).join('')}</select></label>
        <label>Margem sobre o preço (%)<input name="margin" inputmode="decimal" value="${esc(calcState.margin)}"><span class="hint">Lucro que sobra a cada R$ 100 vendidos.</span></label>
        <label>Taxas sobre a venda (%)<input name="fees" inputmode="decimal" value="${esc(calcState.fees)}"><span class="hint">Cartão, marketplace… Taxas + margem precisam somar menos de 100%.</span></label>
        <label>Desconto para simular (%)<input name="discount" inputmode="decimal" value="${esc(calcState.discount)}"></label>
        <p class="form-error" role="alert" hidden></p>
        <button class="btn primary" type="submit">Simular</button>
        <p class="muted small">Mão de obra ${cents(settings.labor_hour_cents)}/h · despesas fixas ${cents(settings.overhead_monthly_cents)}/mês rateadas em ${settings.units_monthly} unidades · taxa fixa ${cents(settings.fixed_fee_cents)}.</p>
      </div>
    </form>
    <div id="calc-out">${recipes.length ? '<div class="state">Ajuste os parâmetros e clique em <b>Simular</b>.</div>' : empty('Este produto ainda não tem ficha técnica.', '<a class="btn" href="#/fichas">Criar ficha técnica</a>')}</div>
  </div>
  <section class="card" style="margin-top:16px"><div class="section-title"><h2>Histórico de simulações · ${esc(prod?.name)}</h2></div><div id="sim-history"><div class="skeleton"></div></div></section>`;
  const form = $('#calc-form');
  form.pid.onchange = () => { calcState.pid = form.pid.value; calcState.version = ''; route(); };
  form.onsubmit = (e) => { e.preventDefault(); runSim(prod); };
  loadHistory(prod);
  if (recipes.length) runSim(prod);
};
function readCalc() {
  const f = $('#calc-form');
  Object.assign(calcState, { version: f.version.value, margin: f.margin.value, fees: f.fees.value, discount: f.discount.value });
  const m = numInDot(f.margin.value) / 100, t = numInDot(f.fees.value) / 100, d = numInDot(f.discount.value) / 100;
  if (![m, t, d].every(Number.isFinite)) throw new Error('Preencha margem, taxas e desconto com números.');
  if (m < 0 || t < 0 || d < 0) throw new Error('Valores não podem ser negativos.');
  if (m + t >= 1) throw new Error('Taxas + margem precisam somar menos de 100%.');
  if (d >= 1) throw new Error('Desconto precisa ser menor que 100%.');
  return { margin: m, pctFees: t, discount: d, version: f.version.value ? Number(f.version.value) : null };
}
async function runSim(prod) {
  const err = $('#calc-form .form-error'); err.hidden = true;
  let opts; try { opts = readCalc(); } catch (e) { err.textContent = e.message; err.hidden = false; return; }
  const out = $('#calc-out'); out.setAttribute('aria-busy', 'true');
  try {
    const s = await api.simulate(prod.id, opts);
    out.innerHTML = simView(s, prod, opts);
    $('#save-sim').onclick = async () => { if (await act(() => api.saveSimulation(prod.id, opts), 'Simulação guardada no histórico.')) loadHistory(prod); };
  } catch (e) { out.innerHTML = `<div class="state error" role="alert">${esc(e.message)}</div>`; }
  out.removeAttribute('aria-busy');
}
function simView(s, prod, opts) {
  const r = s.result, b = r.breakdown, cur = prod.published_price_cents;
  const curMargin = cur != null && cur > 0 ? (cur / 100 - r.totalCost - (cur / 100) * opts.pctFees) / (cur / 100) : null;
  const diff = cur != null ? r.price - cur / 100 : null;
  const snap = s.costSnapshot;
  return `<section class="card">
    <p class="eyebrow">Ficha v${s.recipeVersion} · ${esc(prod.name)}</p>
    <div class="price-hero"><div><span class="muted small">Preço sugerido</span><br><b>${brl(r.price)}</b></div>
      <div><span class="muted small">Preço publicado hoje</span><br><span style="font-size:22px">${cents(cur)}</span>
      ${diff != null ? `<br><span class="small delta ${diff >= 0 ? 'up' : 'down'}">${diff >= 0 ? '+' : ''}${brl(diff)} (${cur ? pctFmt(diff / (cur / 100)) : '—'})</span>` : ''}</div></div>
    <div class="stat-row">
      <div class="stat"><span>Custo total por unidade</span><b>${brl(r.totalCost)}</b></div>
      <div class="stat"><span>Lucro por unidade</span><b>${brl(r.profit)}</b></div>
      <div class="stat"><span>Margem real (sobre o preço)</span><b>${pctFmt(r.marginOnRevenue)}</b></div>
      <div class="stat"><span>Markup (sobre o custo)</span><b>${pctFmt(r.markupOnCost)}</b></div>
      <div class="stat"><span>Margem no preço atual</span><b>${pctFmt(curMargin)}</b></div>
      <div class="stat"><span>Ponto de equilíbrio</span><b>${r.breakEvenUnits == null ? 'não cobre' : `${r.breakEvenUnits} un/mês`}</b></div>
    </div>
    <div class="table-wrap"><table><thead><tr><th>Composição do custo</th><th class="num">Valor</th></tr></thead><tbody>
      <tr><td>Ingredientes (com perda de ${pctFmt(snap.lossPct)}, rendimento ${snap.yieldUnits})</td><td class="num">${brl(b.ingredients)}</td></tr>
      <tr><td>Embalagem</td><td class="num">${brl(b.packaging)}</td></tr>
      <tr><td>Mão de obra (${snap.laborMinutes} min)</td><td class="num">${brl(b.labor)}</td></tr>
      <tr><td>Despesas fixas rateadas</td><td class="num">${brl(b.overhead)}</td></tr>
      <tr><td>Taxas fixas</td><td class="num">${brl(b.fixedFees)}</td></tr>
      <tr class="total"><td>Custo total</td><td class="num">${brl(r.totalCost)}</td></tr>
      <tr><td>Taxas sobre a venda (${pctFmt(opts.pctFees)})</td><td class="num">${brl(r.pctFeesValue)}</td></tr>
    </tbody></table></div>
    ${opts.discount > 0 ? `<p style="margin-top:14px"><b>Com ${pctFmt(opts.discount)} de desconto:</b> ${brl(r.discounted.price)} · lucro ${brl(r.discounted.profit)} · margem ${pctFmt(r.discounted.marginOnRevenue)}${r.discounted.profit < 0 ? ' — <b style="color:var(--bad)">vende com prejuízo</b>' : ''}</p>` : ''}
    <details class="more"><summary>Ingredientes desta ficha (custos de hoje)</summary><div class="table-wrap"><table><thead><tr><th>Ingrediente</th><th class="num">Qtd</th><th class="num">Custo</th></tr></thead><tbody>
      ${snap.items.map((i) => `<tr><td>${esc(i.ingredient)}</td><td class="num">${esc(String(i.qty).replace('.', ','))} ${UNIT_LABEL[i.unit]}</td><td class="num">${brl(i.cost)}</td></tr>`).join('')}
    </tbody></table></div></details>
    <div class="actions" style="margin-top:14px"><button class="btn primary" id="save-sim">Guardar simulação</button><span class="muted small" style="align-self:center">Guardar não altera o site. Para publicar, use o histórico abaixo.</span></div>
  </section>`;
}
async function loadHistory(prod) {
  const el = $('#sim-history'); if (!el) return;
  try {
    const sims = await api.listSimulations(prod.id);
    el.innerHTML = sims.length ? `<div class="table-wrap"><table><thead><tr><th>Quando</th><th>Ficha</th><th class="num">Margem</th><th class="num">Taxas</th><th class="num">Custo</th><th class="num">Preço</th><th></th></tr></thead><tbody>
      ${sims.map((s) => `<tr><td>${new Date(s.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</td><td>v${s.recipe_version}</td><td class="num">${pctFmt(s.inputs.margin)}</td><td class="num">${pctFmt(s.inputs.pctFees)}</td><td class="num">${brl(s.result.totalCost)}</td><td class="num"><b>${cents(s.price_cents)}</b></td>
        <td class="num">${s.price_cents === prod.published_price_cents ? '<span class="badge on">publicado</span>' : `<button class="btn small" data-pub="${s.id}">Publicar</button>`}</td></tr>`).join('')}
      </tbody></table></div>` : empty('Nenhuma simulação guardada para este produto.');
    el.querySelectorAll('[data-pub]').forEach((btn) => (btn.onclick = async () => {
      const s = sims.find((x) => x.id === btn.dataset.pub);
      const ok = await dialog({ title: 'Publicar novo preço?', confirm: `Publicar ${cents(s.price_cents)}`,
        body: `<p><b>${esc(prod.name)}</b>: ${cents(prod.published_price_cents)} → <b>${cents(s.price_cents)}</b></p><p class="muted">O novo preço passa a aparecer no site${DEMO ? ' (aqui, só na demonstração)' : ''}. Fica registrado no histórico de publicações.</p>` });
      if (!ok) return;
      if (await act(() => api.publishPrice(s.id, s.price_cents), 'Preço publicado.')) route();
    }));
  } catch (e) { el.innerHTML = `<div class="state error">${esc(e.message)}</div>`; }
}

// ---- fichas técnicas ----
let fichaPid = null;
views.fichas = async (params) => {
  const [products, ingredients] = await Promise.all([api.listProducts(), api.listIngredients()]);
  if (params.get('p')) fichaPid = params.get('p');
  if (!fichaPid || !products.some((p) => p.id === fichaPid)) fichaPid = products[0]?.id;
  const recipes = fichaPid ? await api.listRecipes(fichaPid) : [];
  const latest = recipes[0];
  main.innerHTML = head('Fichas técnicas', 'Quantidades <b>líquidas</b> (o que vai no bolo). A perda é aplicada uma vez sobre o total. Fichas não são editadas: cada mudança vira uma nova versão, e simulações antigas continuam apontando para a versão que usaram.') + `
    <div class="card" style="margin-bottom:16px"><label style="max-width:360px">Produto<select id="ficha-p">${products.map((p) => `<option value="${p.id}" ${p.id === fichaPid ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label></div>
    <div class="grid two">
      <section class="card"><div class="section-title"><h2>Versões</h2></div>
        ${recipes.length ? recipes.map((r, i) => `<details ${i === 0 ? 'open' : ''} class="more"><summary><b>v${r.version}</b> ${i === 0 ? '<span class="badge on">atual</span>' : ''} · ${new Date(r.created_at).toLocaleDateString('pt-BR')}</summary>
          <p class="small muted">Rende ${r.yield_units} · perda ${pctFmt(r.loss_pct)} · embalagem ${cents(r.packaging_cents)} · ${r.labor_minutes} min de trabalho</p>
          <div class="table-wrap"><table><tbody>${r.items.map((it) => `<tr><td>${esc(it.ingredient?.name)}</td><td class="num">${esc(String(it.qty).replace('.', ','))} ${UNIT_LABEL[it.unit]}</td></tr>`).join('')}</tbody></table></div></details>`).join('') : empty('Ainda não há ficha para este produto.')}
      </section>
      <form class="card" id="ficha-form" novalidate><div class="section-title"><h2>Nova versão</h2></div>
        <div class="form-grid">
          <label>Rendimento (unidades)<input name="yield" inputmode="decimal" value="${latest ? String(latest.yield_units).replace('.', ',') : '1'}"></label>
          <label>Perda (%)<input name="loss" inputmode="decimal" value="${latest ? String(+(latest.loss_pct * 100).toFixed(2)).replace('.', ',') : '5'}"></label>
          <label>Embalagem (R$)<input name="pack" inputmode="decimal" value="${latest ? (latest.packaging_cents / 100).toFixed(2).replace('.', ',') : '0,00'}"></label>
          <label>Trabalho (min)<input name="labor" inputmode="numeric" value="${latest ? latest.labor_minutes : '60'}"></label>
        </div>
        <h3 style="margin:18px 0 8px">Ingredientes</h3>
        <div id="rows"></div>
        <button type="button" class="btn small" id="add-row">+ Ingrediente</button>
        <p class="form-error" role="alert" hidden style="margin-top:12px"></p>
        <div class="actions" style="margin-top:14px"><button class="btn primary">Criar versão ${latest ? latest.version + 1 : 1}</button></div>
      </form>
    </div>`;
  const ingById = Object.fromEntries(ingredients.map((i) => [i.id, i]));
  const unitOpts = (ingId, sel) => { const dim = UNITS[ingById[ingId]?.purchase_unit]?.dim; return Object.keys(UNITS).filter((u) => UNITS[u].dim === dim).map((u) => `<option value="${u}" ${u === sel ? 'selected' : ''}>${UNIT_LABEL[u]}</option>`).join(''); };
  const rowHtml = (it = {}) => { const id = it.ingredient_id || ingredients[0]?.id; return `<div class="form-grid row" style="grid-template-columns:minmax(0,2fr) minmax(0,1fr) minmax(0,.8fr) auto;align-items:end;margin-bottom:8px">
      <label>Ingrediente<select name="ing">${ingredients.map((i) => `<option value="${i.id}" ${i.id === id ? 'selected' : ''}>${esc(i.name)}</option>`).join('')}</select></label>
      <label>Qtd<input name="qty" inputmode="decimal" value="${it.qty != null ? String(it.qty).replace('.', ',') : ''}"></label>
      <label>Unid.<select name="unit">${unitOpts(id, it.unit)}</select></label>
      <button type="button" class="btn small danger" data-rm aria-label="Remover ingrediente">×</button></div>`; };
  const rows = $('#rows');
  rows.innerHTML = (latest?.items.length ? latest.items : [{}]).map(rowHtml).join('');
  $('#ficha-p').onchange = (e) => { fichaPid = e.target.value; route(); };
  $('#add-row').onclick = () => rows.insertAdjacentHTML('beforeend', rowHtml());
  rows.addEventListener('click', (e) => { if (e.target.matches('[data-rm]') && rows.children.length > 1) e.target.closest('.row').remove(); });
  // unidade acompanha a dimensão do ingrediente escolhido (evita 100 ml de farinha comprada em kg)
  rows.addEventListener('change', (e) => { if (e.target.name === 'ing') { const sel = e.target.closest('.row').querySelector('[name=unit]'); sel.innerHTML = unitOpts(e.target.value); } });
  $('#ficha-form').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target, err = $('.form-error', f); err.hidden = true;
    const payload = { yieldUnits: numInDot(f.yield.value), lossPct: numInDot(f.loss.value) / 100, packagingCents: Math.round(numIn(f.pack.value) * 100), laborMinutes: numInDot(f.labor.value),
      items: [...rows.querySelectorAll('.row')].map((r) => ({ ingredientId: r.querySelector('[name=ing]').value, qty: numInDot(r.querySelector('[name=qty]').value), unit: r.querySelector('[name=unit]').value })) };
    const bad = !(payload.yieldUnits > 0) ? 'Rendimento precisa ser maior que zero.' : !(payload.lossPct >= 0 && payload.lossPct < 1) ? 'Perda entre 0 e 99%.'
      : !(payload.packagingCents >= 0) || !(payload.laborMinutes >= 0) ? 'Embalagem e trabalho não podem ser negativos.'
      : payload.items.some((i) => !(i.qty > 0)) ? 'Toda quantidade precisa ser maior que zero.'
      : new Set(payload.items.map((i) => i.ingredientId)).size !== payload.items.length ? 'Há ingrediente repetido.' : null;
    if (bad) { err.textContent = bad; err.hidden = false; return; }
    if (await act(() => api.createRecipeVersion(fichaPid, payload), 'Nova versão criada.')) route();
  };
};

// ---- ingredientes ----
views.ingredientes = async () => {
  const list = await api.listIngredients();
  const suggestions = !DEMO && api.ingredientCostSuggestions ? Object.fromEntries((await api.ingredientCostSuggestions()).map((x) => [x.ingredientId, x])) : {};
  const per = (i) => { const u = UNITS[i.purchase_unit]; const big = u.dim === 'massa' ? ['kg', 1000] : u.dim === 'volume' ? ['L', 1000] : ['un', 1]; return `${brl((i.purchase_cost_cents / 100) / (i.purchase_qty * u.toBase) * big[1])}/${big[0]}`; };
  main.innerHTML = head('Ingredientes', 'Custo de aquisição: quanto você paga e em que embalagem compra. O painel calcula o custo por kg, litro ou unidade.',
    '<div class="actions"><a class="btn" href="#/estoque">Gerenciar estoque</a><button class="btn primary" id="new-ing">+ Novo ingrediente</button></div>') +
    `<section class="card">${list.length ? `<div class="table-wrap"><table><thead><tr><th>Ingrediente</th><th class="num">Compra</th><th class="num">Pago</th><th class="num">Custo</th><th></th></tr></thead><tbody>
      ${list.map((i) => `<tr><td>${esc(i.name)}${i.is_demo ? ' <span class="badge off">demo</span>' : ''}</td><td class="num">${esc(String(i.purchase_qty).replace('.', ','))} ${UNIT_LABEL[i.purchase_unit]}</td><td class="num">${cents(i.purchase_cost_cents)}</td><td class="num">${per(i)}</td>
        <td class="num"><div class="actions" style="justify-content:flex-end"><button class="btn small" data-edit="${i.id}">Editar</button>${suggestions[i.id]?.averagePerBase ? `<button class="btn small" data-cost="${i.id}" title="Média do estoque ${esc(suggestions[i.id].averagePerBase)} centavos por unidade-base">Usar custo do estoque</button>` : ''}${i.used ? '' : `<button class="btn small danger" data-del="${i.id}">Apagar</button>`}</div></td></tr>`).join('')}
    </tbody></table></div>` : empty('Nenhum ingrediente cadastrado.')}</section>`;
  const form = async (i = {}) => {
    const r = await dialog({ title: i.id ? `Editar ${i.name}` : 'Novo ingrediente', confirm: 'Salvar',
      body: `<label>Nome<input name="name" required maxlength="80" value="${esc(i.name || '')}"></label>
        <div class="form-grid"><label>Quantidade comprada<input name="qty" inputmode="decimal" value="${i.purchase_qty != null ? String(i.purchase_qty).replace('.', ',') : ''}"></label>
        <label>Unidade<select name="unit">${Object.keys(UNITS).map((u) => `<option value="${u}" ${u === i.purchase_unit ? 'selected' : ''}>${UNIT_LABEL[u]}</option>`).join('')}</select></label>
        <label>Valor pago (R$)<input name="cost" inputmode="decimal" value="${i.purchase_cost_cents != null ? (i.purchase_cost_cents / 100).toFixed(2).replace('.', ',') : ''}"></label></div>
        ${i.used ? '<p class="hint">Usado em fichas: a unidade só pode mudar dentro da mesma medida (ex.: kg ↔ g).</p>' : ''}`,
      validate: (d) => (d.name.trim().length < 2 ? 'Informe o nome.' : !(numInDot(d.qty) > 0) ? 'Quantidade comprada precisa ser maior que zero.' : !(numIn(d.cost) >= 0) ? 'Informe o valor pago.' : null) });
    if (!r) return;
    if (await act(() => api.saveIngredient({ id: i.id, name: r.name.trim(), purchase_qty: numInDot(r.qty), purchase_unit: r.unit, purchase_cost_cents: Math.round(numIn(r.cost) * 100) }), 'Ingrediente salvo.')) route();
  };
  $('#new-ing').onclick = () => form();
  main.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => form(list.find((i) => i.id === b.dataset.edit))));
  main.querySelectorAll('[data-cost]').forEach((b) => (b.onclick = async () => {
    const sug = suggestions[b.dataset.cost];
    const r = await dialog({ title: `Atualizar custo de ${sug.name}?`, confirm: 'Aplicar à precificação',
      body: `<p>Por unidade-base: cadastro ${esc(sug.manualPerBase)} · média do estoque ${esc(sug.averagePerBase)} · última compra ${esc(sug.lastPerBase ?? '—')} (centavos).</p>
        <label>Usar<select name="src"><option value="average">Média ponderada do estoque</option>${sug.lastPerBase ? '<option value="last">Última compra</option>' : ''}</select></label>
        <label>Motivo<input name="why" maxlength="300" required></label><p class="hint">Simulações já guardadas mantêm o custo antigo. Publique um novo preço pela calculadora se quiser.</p>`,
      validate: (d) => (String(d.why || '').trim().length >= 3 ? null : 'Informe o motivo.') });
    if (!r) return;
    if (await act(() => api.applyIngredientCost(sug.ingredientId, r.src, r.why.trim()), 'Custo atualizado.')) route();
  }));
  main.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
    const i = list.find((x) => x.id === b.dataset.del);
    if (!(await dialog({ title: `Apagar ${i.name}?`, body: '<p>Esta ação não pode ser desfeita.</p>', confirm: 'Apagar', danger: true }))) return;
    if (await act(() => api.deleteIngredient(i.id), 'Ingrediente apagado.')) route();
  }));
};

// ---- catálogo ----
views.catalogo = async () => {
  const products = await api.listProducts();
  main.innerHTML = head('Catálogo', 'O site mostra só produtos visíveis, com o preço publicado. Editar textos aqui não muda preço.', '<button class="btn primary" id="new-p">+ Novo produto</button>') +
    `<div class="products">${products.map((p) => `<article class="product">
      ${catalogImage(p.image_path) ? `<img src="../${esc(p.image_path)}" alt="" loading="lazy">` : '<div class="ph">sem foto</div>'}
      <div class="pb"><div style="display:flex;justify-content:space-between;gap:8px;align-items:start"><h3>${esc(p.name)}</h3><span class="badge ${p.published ? 'on' : 'off'}">${p.published ? 'visível' : 'rascunho'}</span></div>
      <span class="price">${cents(p.published_price_cents)}</span>
      <p class="small muted" style="margin:0">${esc(p.serves || '')}${p.serves ? ' · ' : ''}ocupa ${p.capacity_units} na agenda</p>
      <div class="actions" style="margin-top:auto"><button class="btn small" data-edit="${p.id}">Editar</button><a class="btn small" href="#/calculadora?p=${p.id}">Precificar</a>
      <button class="btn small" data-vis="${p.id}">${p.published ? 'Ocultar do site' : 'Mostrar no site'}</button></div></div></article>`).join('')}</div>`;
  const form = async (p = {}) => {
    const r = await dialog({ title: p.id ? `Editar ${p.name}` : 'Novo produto', confirm: 'Salvar',
      body: `<label>Nome<input name="name" required maxlength="80" value="${esc(p.name || '')}"></label>
        <label>Descrição<textarea name="description" maxlength="600">${esc(p.description || '')}</textarea></label>
        <label>Imagem do site<input name="image" maxlength="240" value="${esc(p.image_path || '')}" placeholder="img/produto.webp"></label>
        <div class="form-grid"><label>Serve<input name="serves" maxlength="60" value="${esc(p.serves || '')}"></label>
        <label>Ocupa na agenda<input name="cap" inputmode="numeric" value="${p.capacity_units ?? 1}"></label></div>
        ${p.id ? '' : '<p class="hint">Novo produto nasce como rascunho e sem preço. Crie a ficha técnica e publique um preço pela calculadora.</p>'}`,
      validate: (d) => {
        if (d.name.trim().length < 2) return 'Informe o nome.';
        if (!(Number.isInteger(Number(d.cap)) && +d.cap >= 1 && +d.cap <= 20)) return 'Agenda: inteiro de 1 a 20.';
        if (d.image.trim() && !catalogImage(d.image.trim())) return 'Informe o caminho de uma imagem WebP, AVIF, PNG ou JPEG em img/.';
        return null;
      } });
    if (!r) return;
    if (await act(() => api.saveProduct({ id: p.id, name: r.name.trim(), description: r.description.trim(), serves: r.serves.trim(),
      image_path: r.image.trim() || null, capacity_units: Number(r.cap) }), 'Produto salvo.')) route();
  };
  $('#new-p').onclick = () => form();
  main.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => form(products.find((p) => p.id === b.dataset.edit))));
  main.querySelectorAll('[data-vis]').forEach((b) => (b.onclick = async () => {
    const p = products.find((x) => x.id === b.dataset.vis);
    if (p.published && !(await dialog({ title: `Ocultar ${p.name}?`, body: '<p>Some do site. Encomendas já feitas continuam com o produto.</p>', confirm: 'Ocultar' }))) return;
    if (await act(() => api.setPublished(p.id, !p.published), p.published ? 'Produto oculto.' : 'Produto visível no site.')) route();
  }));
};

// ---------- roteador e sessão ----------
const TITLES = { painel: 'Visão geral', encomendas: 'Encomendas', 'nova-encomenda': 'Nova encomenda', agenda: 'Agenda e capacidade', calculadora: 'Calculadora de preço', custos: 'Configurações de custos', fichas: 'Fichas técnicas', ingredientes: 'Ingredientes', catalogo: 'Catálogo', estoque: 'Estoque', fornecedores: 'Fornecedores', compras: 'Compras', 'revisar-estoque': 'Ficha para produção', financeiro: 'Financeiro', relatorios: 'Relatórios' , clientes: 'Clientes', retencao: 'Retenção de dados', opcoes: 'Fatores de produção', prontidao: 'Prontidão do estoque' , seguranca: 'Segurança da conta' };
addInventoryViews({ views, api, main, head, dialog, toast, empty, esc, cents, route, currentRoute: () => routeSeq });
addFinanceViews({ views, api, main, head, dialog, toast, empty, esc, cents, route, currentRoute: () => routeSeq });
addR3Views({ views, api, main, head, dialog, toast, empty, esc, route, demo: DEMO });
addReportingViews({ views, api, main, head, empty, esc, cents, pctFmt, currentRoute: () => routeSeq });
let routeSeq = 0;
async function route() {
  const [path, qs] = (location.hash.slice(2) || 'painel').split('?');
  const name = views[path] ? path : 'painel';
  document.querySelectorAll('.nav a').forEach((a) => (a.getAttribute('data-route') === name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  document.title = `${TITLES[name]} · Painel Maison Rosé`;
  closeNav();
  const seq = ++routeSeq;
  loading(TITLES[name]);
  try { await views[name](new URLSearchParams(qs || '')); } catch (e) {
    if (seq !== routeSeq) return;
    if (e.code === 'SESSION_EXPIRED' || /sessão expirada/i.test(e.message)) return showLogin(e.message);
    errorState(TITLES[name], e);
  }
}
window.addEventListener('hashchange', () => { if (!$('#app').hidden) { route(); main.focus({ preventScroll: true }); } });

const navEl = $('#nav'), menuBtn = $('.menu-btn'), navClose = $('.nav-close'), topbar = $('.topbar');
function closeNav(restoreFocus = false) {
  navEl.classList.remove('open');
  menuBtn.setAttribute('aria-expanded', 'false');
  main.inert = topbar.inert = false;
  if (restoreFocus) menuBtn.focus();
}
menuBtn.onclick = () => {
  navEl.classList.add('open');
  menuBtn.setAttribute('aria-expanded', 'true');
  main.inert = topbar.inert = true;
  navClose.focus();
};
navClose.onclick = () => closeNav(true);
navEl.addEventListener('click', (event) => {
  if (event.target.closest('a') && navEl.classList.contains('open')) {
    closeNav();
    main.focus({ preventScroll: true });
  }
});
matchMedia('(max-width:860px)').addEventListener('change', () => closeNav());
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && navEl.classList.contains('open')) closeNav(true); });

function showLogin(msg) {
  ++routeSeq;
  closeNav();
  main.replaceChildren();
  $('#user-email').textContent = '';
  $('#app').hidden = true; $('#login').hidden = false;
  const p = $('#login .form-error'); p.hidden = !msg; p.textContent = msg || '';
}
$('#login-form').onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target, p = $('.form-error', f), btn = $('button', f);
  if (!DEMO && (!f.email.value || !f.password.value)) { p.textContent = 'Informe e-mail e senha.'; p.hidden = false; return; }
  btn.disabled = true; p.hidden = true;
  try {
    const s = await api.signIn(f.email.value, f.password.value, f.totp?.value);
    f.password.value = ''; if (f.totp) f.totp.value = ''; $('#totp-field').hidden = true;
    $('#user-email').textContent = DEMO ? 'Demonstração' : s.email;
    $('#login').hidden = true; $('#app').hidden = false; route();
  } catch (err) {
    if (err.code === 'MFA_REQUIRED') { $('#totp-field').hidden = false; f.totp.focus(); }
    p.textContent = err.message; p.hidden = false;
  } finally { btn.disabled = false; }
};
$('#logout').onclick = async () => {
  const logout = api.signOut();
  showLogin();
  const submit = $('#login-form button');
  submit.disabled = true;
  try {
    await logout;
  } catch {
    showLogin('Você saiu deste painel. A confirmação de encerramento pelo servidor está indisponível.');
  } finally {
    submit.disabled = false;
  }
};

(async () => { const s = await api.session(); if (s) { $('#app').hidden = false; route(); } else showLogin(); })();
