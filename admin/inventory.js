import { UNITS } from '../lib/pricing.js';

const statuses = { draft: 'Rascunho', ordered: 'Encomendada', partial: 'Recebida em parte', received: 'Recebida', cancelled: 'Cancelada' };
const movementNames = { receipt: 'Recebimento', consume: 'Consumo', adjustment: 'Ajuste', reserve: 'Reserva',
  release: 'Liberação', waste: 'Desperdício', expiry: 'Vencimento', return: 'Devolução', reversal: 'Estorno' };
const norm = (value) => String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const quantity = (value) => /^\d{1,10}(?:[.,]\d{1,6})?$/.test(value.trim()) ? Number(value.replace(',', '.')) : NaN;
const cash = (value) => /^\d{1,10}(?:[.,]\d{1,2})?$/.test(value.trim()) ? Math.round(Number(value.replace(',', '.')) * 100) : NaN;
const qtyFmt = (value) => Number(value).toLocaleString('pt-BR', { maximumFractionDigits: 6 });
const dateFmt = (value) => value ? value.slice(0, 10).split('-').reverse().join('/') : '—';
const moneyInput = (value = 0) => (value / 100).toFixed(2).replace('.', ',');
const addDays = (day, days) => new Date(Date.parse(day) + days * 86400000).toISOString().slice(0, 10);

export function addInventoryViews({ views, api, main, head, dialog, toast, empty, esc, cents, route, currentRoute }) {
  const $ = (selector, root = main) => root.querySelector(selector);
  const opt = (value, label, selected) => `<option value="${esc(value)}" ${value === selected ? 'selected' : ''}>${esc(label)}</option>`;
  const input = (name, label, value, attrs = '') => `<label>${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
  const units = (name, unit, current = unit) => `<label>Unidade<select name="${name}">${Object.keys(UNITS).filter((key) =>
    UNITS[key].dim === UNITS[unit]?.dim).map((key) => opt(key, key, current)).join('')}</select></label>`;
  const table = (columns, rows, message) => rows.length ? `<div class="table-wrap"><table><thead><tr>${columns.map((label) =>
    `<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>` : empty(message);
  const row = (...cells) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join('')}</tr>`;
  const button = (attr, id, label) => `<button class="btn small" type="button" data-${attr}="${esc(id)}">${label}</button>`;
  const links = '<div class="actions"><a class="btn small" href="#/ingredientes">Ingredientes</a><a class="btn small" href="#/fornecedores">Fornecedores</a><a class="btn small" href="#/compras">Compras</a></div>';
  const bind = (root, attr, handler) => root.querySelectorAll(`[data-${attr}]`).forEach((el) => { el.onclick = () => handler(el.getAttribute(`data-${attr}`)); });
  const finite = (value, message) => { if (!Number.isFinite(value)) throw new Error(message); return value; };
  const decimal = (value) => finite(quantity(value), 'Informe uma quantidade com até seis casas decimais.');
  const reais = (value) => finite(cash(value), 'Informe um valor em reais com até duas casas decimais.');
  const save = async (command, payload, opts) => {
    const seq = currentRoute();
    const completed = await dialog({ confirm: 'Salvar', ...opts, save: (data, id) => api.inventoryCommand(command, payload(data), id) });
    if (completed && seq === currentRoute()) { toast('Operação registrada.'); route(); }
  };
  const active = (value) => `<label>Situação<select name="active">${opt('true', 'Ativo', String(value !== false))}${opt('false','Inativo',String(value !== false))}</select></label>`;
  const optional = (value) => value?.trim() || null;
  const textArea = (name, label, value, max) => `<label>${label}<textarea name="${name}" rows="2" maxlength="${max}">${esc(value)}</textarea></label>`;
  const supplierOptions = (suppliers, selected, blank = 'Selecione') => opt('', blank, selected)
    + suppliers.map((s) => opt(s.id, s.name, selected)).join('');

  views.estoque = async () => {
    const seq = currentRoute();
    const [data, suppliers, exceptions] = await Promise.all([api.inventoryOverview(),api.listSuppliers(),api.listInventoryExceptions()]);
    if (seq !== currentRoute()) return;
    const { today, stock, batches } = data;
    let movements = data.movements, hasMore = movements.length === 100;
    const localDate = new Intl.DateTimeFormat('pt-BR', { timeZone: data.timezone, dateStyle: 'short' });
    const category = [...new Set(stock.map((i) => i.category).filter(Boolean))].sort();
    const names = new Map(stock.map((i) => [i.id, i]));
    const quantityOf = (value, id) => `${qtyFmt(value)} ${esc(names.get(id)?.base_unit)}`;
    const expired = batches.filter((b) => b.expires && b.expires < today);
    const soon = batches.filter((b) => b.expires && b.expires >= today && b.expires <= addDays(today, 7));
    const low = stock.filter((i) => i.active && i.minimum != null && i.available < i.minimum);
    main.innerHTML = head('Estoque', 'O disponível desconta as reservas e exclui lotes vencidos.', links)
      + `<div class="grid two">
        <section class="card"><h2>Valor do estoque físico</h2><p><b>${cents(stock.reduce((sum, i) => sum + Number(i.valuation_cents), 0))}</b></p>
        <p class="hint">${stock.some((i) => i.missing_cost) ? 'Estimativa parcial. Há lotes sem custo informado.' : 'Estimado pelo custo remanescente dos lotes.'}</p></section>
        <section class="card"><h2>Alertas</h2><p>${low.length} abaixo do mínimo · ${expired.length} vencidos · ${soon.length} vencem em até 7 dias</p>
        ${data.enabledAt ? `<p class="hint">Reserva automática ativa para novos pedidos desde ${dateFmt(data.enabledAt)}.</p><button class="btn small danger" id="stock-disable">Desativar reservas</button>`
          : '<button class="btn small" id="stock-enable">Ativar reservas para novos pedidos</button>'}</section>
      </div>
      <section class="card" style="margin-top:16px"><div class="section-title"><h2>Ingredientes</h2></div>
      <div class="form-grid"><label>Buscar nome ou SKU<input type="search" id="stock-search"></label>
      <label>Categoria<select id="stock-category">${opt('', 'Todas')}${category.map((c) => opt(c,c)).join('')}</select></label>
      <label>Situação<select id="stock-filter">${opt('active','Ativos')}${opt('all','Todos')}${opt('low','Abaixo do mínimo')}${opt('inactive','Inativos')}</select></label></div>
      <div id="stock-list"></div></section>
      <section class="card"><div class="section-title"><h2>Lotes em estoque</h2></div>
        <label>Validade<select id="lot-filter">${opt('','Todos')}${opt('expired','Vencidos')}${opt('soon','Próximos do vencimento')}</select></label>
        <div id="stock-lots"></div></section>
      <section class="card"><div class="section-title"><h2>Últimos movimentos</h2></div>
      <label>Ingrediente<select id="movement-filter">${opt('','Todos')}${stock.map((i) => opt(i.id,i.name)).join('')}</select></label>
      <div id="stock-movements"></div></section>
      <section class="card"><h2>Bloqueios recentes de encomendas</h2>${table(['Data','Ação','Motivo','Encomenda'],exceptions.map((r) => row(
        localDate.format(new Date(r.created_at)),r.requested_status==='confirmado'?'Confirmar':'Iniciar produção',esc(r.detail),
        `<a href="#/revisar-estoque?pedido=${esc(r.order_id)}">Revisar ficha</a>`)), 'Nenhum bloqueio recente.')}</section>`;
    const configuration = (i) => save('profile', (d) => ({
      ingredientId: i.id, sku: optional(d.sku), category: optional(d.category), minimum: decimal(d.minimum),
      target: decimal(d.target), supplierId: optional(d.supplier), location: optional(d.location),
      notes: optional(d.notes), active: d.active === 'true',
    }), { title: `Estoque de ${i.name}`, body: `<div class="form-grid">
      ${input('sku','SKU', i.sku, 'maxlength="60"')}${input('category','Categoria',i.category,'maxlength="80"')}
      ${input('minimum',`Mínimo (${esc(i.base_unit)})`, i.minimum ?? 0,'required inputmode="decimal"')}
      ${input('target',`Meta (${esc(i.base_unit)})`, i.target ?? 0,'required inputmode="decimal"')}
      <label>Fornecedor preferido<select name="supplier">${supplierOptions(suppliers,i.supplier_id,'Nenhum')}</select></label>
      ${input('location','Local de armazenamento',i.location,'maxlength="120"')}${active(i.active)}</div>${textArea('notes','Notas internas',i.notes,1000)}` });
    const intake = (i) => save('intake', (d) => ({ ...d, ingredientId: i.id, quantity: decimal(d.quantity), totalCents: reais(d.cost) }), {
      title: `Entrada por ajuste · ${i.name}`,
      body: `<p class="hint">Para entrada de compra, registre o recebimento na tela Compras. Informe custo zero se o custo do ajuste for desconhecido.</p>
      <div class="form-grid">${input('batchCode','Lote','', 'required maxlength="80"')}${input('date','Data de aquisição',today,'type="date" required')}
      ${input('expires','Validade','', 'type="date"')}${input('quantity','Quantidade','', 'required inputmode="decimal"')}${units('unit',i.base_unit)}
      ${input('cost','Custo total (R$)','', 'required inputmode="decimal"')}</div>${textArea('reason','Motivo','',300)}`,
    });
    function drawStock() {
      const search = norm($('#stock-search').value), cat = $('#stock-category').value, mode = $('#stock-filter').value;
      const items = stock.filter((i) => norm(`${i.name} ${i.sku ?? ''}`).includes(search) && (!cat || cat === i.category)
        && (mode === 'all' || (mode === 'inactive' ? !i.active : i.active && (mode !== 'low' || low.includes(i)))));
      $('#stock-list').innerHTML = table(['Ingrediente','Físico','Reservado','Disponível','Compra sugerida','Custo médio / base','Ações'],
        items.map((i) => row(`<b>${esc(i.name)}</b><br><span class="hint">${esc([i.sku,i.category,i.location].filter(Boolean).join(' · '))}</span>
          ${i.supplier_id ? `<br><a href="#/compras?fornecedor=${esc(i.supplier_id)}">${esc(suppliers.find((s) => s.id === i.supplier_id)?.name)}</a>` : ''}
          ${i.last_purchase ? `<br><span class="hint">Última compra em ${dateFmt(i.last_purchase)}</span>` : ''}
          ${i.missing_cost || Number(i.purchase_cost_cents) === 0 ? '<br><span class="muted">Custo faltante</span>' : ''}
          ${low.includes(i) ? '<br><span class="muted">Abaixo do mínimo</span>' : ''}`,
        quantityOf(i.physical,i.id),quantityOf(i.reserved,i.id),quantityOf(i.available,i.id),
        i.target == null ? '—' : quantityOf(Math.max(0,i.target-i.available),i.id),
        i.physical > 0 && !i.missing_cost ? cents(i.valuation_cents/i.physical) : '—',
        `<div class="actions">${button('profile',i.id,'Configurar')}${button('intake',i.id,'Entrada')}</div>`)), 'Nenhum ingrediente neste filtro.');
      bind($('#stock-list'),'profile',(id) => configuration(names.get(id)));
      bind($('#stock-list'),'intake',(id) => intake(names.get(id)));
    }
    function drawLots() {
      const filter = $('#lot-filter').value;
      const rows = (filter === 'expired' ? expired : filter === 'soon' ? soon : batches)
        .map((b) => row(esc(b.batch_code),esc(names.get(b.ingredient_id)?.name),dateFmt(b.acquired),
          `${dateFmt(b.expires)}${expired.includes(b) ? ' · Vencido' : soon.includes(b) ? ' · Em breve' : ''}`,
          quantityOf(b.initial_qty,b.ingredient_id),quantityOf(b.remaining_qty,b.ingredient_id),
          esc(suppliers.find((s) => s.id === b.supplier_id)?.name || '—'),cents(b.initial_cents),button('remove',b.id,'Baixa')));
      $('#stock-lots').innerHTML = table(['Lote','Ingrediente','Aquisição','Validade','Recebido','Saldo','Fornecedor','Custo inicial','Ação'],rows,'Nenhum lote neste filtro.');
      bind($('#stock-lots'),'remove',(id) => {
        const b = batches.find((entry) => entry.id === id);
        return save('remove', (d) => ({ ...d, batchId: id, quantity: decimal(d.quantity) }), {
          title: `Baixa do lote ${b.batch_code}`, danger: true, confirm: 'Registrar baixa',
          body: `<div class="form-grid">${input('quantity','Quantidade','','required inputmode="decimal"')}${units('unit',names.get(b.ingredient_id).base_unit)}
          <label>Tipo<select name="kind">${['adjustment','waste','expiry','return'].map((k) => opt(k,movementNames[k])).join('')}</select></label></div>${textArea('reason','Motivo','',300)}`,
        });
      });
    }
    function drawMoves() {
      const rows = movements.map((m) => row(
        localDate.format(new Date(m.created_at)),esc(names.get(m.ingredient_id)?.name),esc(movementNames[m.kind]),quantityOf(m.physical_delta,m.ingredient_id),
        quantityOf(m.reserved_delta,m.ingredient_id),esc(m.reason), m.kind !== 'receipt' && ['adjustment','waste','expiry','return'].includes(m.kind)
          && !movements.some((entry) => entry.reverses_id === m.id) ? button('reverse',m.id,'Estornar') : '—'));
      $('#stock-movements').innerHTML = table(['Data','Ingrediente','Tipo','Variação física','Variação reservada','Motivo','Ação'],rows,'Nenhum movimento neste filtro.')
        + (hasMore ? '<button class="btn small" id="movements-more" type="button">Carregar anteriores</button>' : '');
      if ($('#movements-more')) $('#movements-more').onclick = () => loadMoves(movements.at(-1)?.id);
      bind($('#stock-movements'),'reverse',(id) => save('reverse',(d) => ({ ...d, movementId: Number(id) }),{
        title: 'Estornar movimento', danger: true, confirm: 'Registrar estorno',
        body: `<p>O movimento original permanece no histórico.</p>${textArea('reason','Motivo','',300)}`,
      }));
    }
    let movementSeq = 0;
    async function loadMoves(before) {
      const selected = $('#movement-filter').value, token = ++movementSeq;
      if ($('#movements-more')) $('#movements-more').disabled = true;
      try {
        const page = await api.listInventoryMovements(before, selected);
        if (seq !== currentRoute() || token !== movementSeq) return;
        movements = before ? movements.concat(page) : page;
        hasMore = page.length === 100;
        drawMoves();
      } catch (err) {
        if (seq !== currentRoute() || token !== movementSeq) return;
        toast(err.message,true);
        if ($('#movements-more')) $('#movements-more').disabled = false;
      }
    }
    $('#stock-search').oninput = drawStock;
    $('#stock-category').onchange = $('#stock-filter').onchange = drawStock;
    $('#lot-filter').onchange = drawLots;
    $('#movement-filter').onchange = () => loadMoves();
    if ($('#stock-disable')) $('#stock-disable').onclick = () => save('disable_orders',(d) => ({ reason:d.reason }), {
      title: 'Desativar reserva de ingredientes', confirm: 'Desativar', danger: true,
      body: `<p>As reservas das encomendas ainda não produzidas são devolvidas ao saldo. O estoque físico não muda e a operação fica registrada.</p>${textArea('reason','Motivo','',300)}`,
    });
    if ($('#stock-enable')) $('#stock-enable').onclick = () => save('enable_orders',() => ({}), {
      title: 'Ativar reserva de ingredientes', confirm: 'Ativar para novos pedidos',
      body: '<p>Cadastre lotes com custo e revise as fichas antes de ativar. A partir da ativação, novos pedidos exigem fichas válidas e estoque disponível para confirmar. Pedidos anteriores seguem o fluxo atual.</p>',
    });
    drawStock(); drawLots(); drawMoves();
  };

  views.fornecedores = async () => {
    const seq = currentRoute();
    const [suppliers, ingredients, purchases, finance] = await Promise.all([
      api.listSuppliers(),api.listIngredients(),api.listPurchases(),api.financeOverview(null,null),
    ]);
    if (seq !== currentRoute()) return;
    main.innerHTML = head('Fornecedores','Contatos, ingredientes e histórico de compras.',
      '<button class="btn primary" id="supplier-new">Novo fornecedor</button>')
      + `<section class="card"><div class="form-grid"><label>Buscar fornecedor<input type="search" id="supplier-search"></label>
      <label>Situação<select id="supplier-filter">${opt('active','Ativos')}${opt('all','Todos')}${opt('inactive','Inativos')}</select></label></div>
      <div id="supplier-list"></div></section>`;
    const fields = [['name','Empresa ou fornecedor',120,'required'],['contact','Pessoa de contato',120],['phone','Telefone',40,'type="tel"'],
      ['whatsapp','WhatsApp',40,'type="tel"'],['email','E-mail',254,'type="email"'],['tax_id','CPF/CNPJ (opcional)',14,'inputmode="numeric"'],
      ['address','Endereço',300],['terms','Condições de pagamento',240]];
    const edit = (s = {}) => save('supplier',(d) => ({
      id: s.id ?? null, ...Object.fromEntries(fields.map(([key]) => [key, optional(d[key])])),
      leadDays: decimal(d.leadDays), notes: optional(d.notes), active: d.active === 'true',
      ingredients: Object.keys(d).filter((key) => key.startsWith('ing-')).map((key) => key.slice(4)),
    }), { title: s.id ? 'Editar fornecedor' : 'Novo fornecedor',
      body: `<div class="form-grid">${fields.map(([key,label,length,attrs='']) => input(key,label,s[key],`maxlength="${length}" ${attrs}`)).join('')}
      ${input('leadDays','Prazo estimado (dias)',s.lead_days ?? 0,'type="number" min="0" max="365" required')}${active(s.active)}</div>
      ${textArea('notes','Notas internas',s.notes,1000)}<fieldset class="inventory-checks"><legend>Ingredientes fornecidos</legend>
      ${ingredients.map((i) => `<label><input type="checkbox" name="ing-${esc(i.id)}" ${s.ingredients?.includes(i.id) ? 'checked' : ''}> ${esc(i.name)}</label>`).join('')}</fieldset>` });
    const draw = () => {
      const mode = $('#supplier-filter').value, search = norm($('#supplier-search').value);
      const rows = suppliers.filter((s) => norm(`${s.name} ${s.contact ?? ''}`).includes(search) && (mode === 'all' || s.active === (mode === 'active')));
      $('#supplier-list').innerHTML = table(['Fornecedor','Contato','Prazo','Ingredientes','Compras','Em aberto','Ação'],
        rows.map((s) => row(`<b>${esc(s.name)}</b>${s.active ? '' : ' · Inativo'}`,
          esc([s.contact,s.whatsapp || s.phone,s.email].filter(Boolean).join(' · ') || '—'),`${s.lead_days} dia(s)`,
          esc(ingredients.filter((i) => s.ingredients.includes(i.id)).map((i) => i.name).join(', ') || '—'),
          `<a href="#/compras?fornecedor=${esc(s.id)}">${purchases.filter((p) => p.supplier_id === s.id).length} compra(s)</a>`,
          `<a href="#/financeiro?visao=pagar&amp;fornecedor=${esc(s.id)}">${cents(finance.obligations.filter((o) =>
            o.direction==='payable'&&o.supplier_id===s.id&&!o.cancelled).reduce((sum,o) => sum+Number(o.outstanding_cents),0))}</a>`,
          button('supplier-edit',s.id,'Editar'))),'Nenhum fornecedor neste filtro.');
      bind($('#supplier-list'),'supplier-edit',(id) => edit(suppliers.find((s) => s.id === id)));
    };
    $('#supplier-new').onclick = () => edit();
    $('#supplier-search').oninput = $('#supplier-filter').onchange = draw;
    draw();
  };

  views.compras = async (params) => {
    const seq = currentRoute();
    const [{ today, stock }, suppliers, purchases] = await Promise.all([api.inventoryOverview(),api.listSuppliers(),api.listPurchases()]);
    if (seq !== currentRoute()) return;
    const ingredient = (id) => stock.find((i) => i.id === id);
    main.innerHTML = head('Compras','Só o recebimento de mercadoria aumenta o estoque.',
      '<button class="btn primary" id="purchase-new">Nova compra</button>')
      + `<section class="card"><div class="form-grid"><label>Fornecedor<select id="purchase-supplier">${supplierOptions(suppliers,params.get('fornecedor'),'Todos')}</select></label>
      <label>Situação<select id="purchase-status">${opt('','Todas')}${Object.entries(statuses).map(([key,label]) => opt(key,label)).join('')}</select></label>
      <label>Compra a partir de<input type="date" id="purchase-from"></label></div><div id="purchase-list"></div></section>`;
    function edit(p = {}) {
      if (!suppliers.some((s) => s.active) || !stock.some((i) => i.active)) {
        toast('Cadastre um fornecedor e um ingrediente ativos para criar uma compra.',true);
        return;
      }
      return save('purchase',(d) => ({
        id: p.id ?? null, supplierId: d.supplier, date: d.date, expected: d.expected, terms: d.terms,
        freightCents: reais(d.freight), expensesCents: reais(d.expenses), discountCents: reais(d.discount),
        items: Object.keys(d).filter((key) => key.startsWith('ingredient-')).map((key) => {
          const id = key.slice(11);
          return { ingredientId: d[key], unit: d[`unit-${id}`], quantity: decimal(d[`qty-${id}`]), unitCents: reais(d[`cost-${id}`]) };
        }),
      }), { title: p.id ? 'Editar rascunho' : 'Nova compra', confirm: 'Salvar rascunho',
        body: `<div class="form-grid"><label>Fornecedor<select name="supplier" required>${supplierOptions(suppliers.filter((s) => s.active),p.supplier_id)}</select></label>
        ${input('date','Data da compra',p.purchase_date || today,'type="date" required')}${input('expected','Entrega prevista',p.expected_date,'type="date"')}
        ${input('freight','Frete (R$)',moneyInput(p.freight_cents),'required inputmode="decimal"')}
        ${input('expenses','Outras despesas (R$)',moneyInput(p.expenses_cents),'required inputmode="decimal"')}
        ${input('discount','Desconto (R$)',moneyInput(p.discount_cents),'required inputmode="decimal"')}</div>
        ${input('terms','Condições de pagamento',p.terms,'maxlength="240"')}
        <div data-buy-lines></div><button class="btn small" type="button" data-buy-add>Adicionar ingrediente</button>`,
        setup: (form) => {
          const list = $('[data-buy-lines]',form), add = $('[data-buy-add]',form);
          let index = 0;
          const addLine = (line = {}) => {
            const id = ++index, box = document.createElement('fieldset');
            box.className = 'inventory-buy-line';
            const available = stock.filter((i) => i.active || i.id === line.ingredient_id);
            box.innerHTML = `<legend>Item da compra</legend><div class="form-grid"><label>Ingrediente<select name="ingredient-${id}">
            ${available.map((i) => opt(i.id,i.name,line.ingredient_id)).join('')}</select></label><div data-buy-unit></div>
            ${input(`qty-${id}`,'Quantidade',line.quantity ?? '', 'required inputmode="decimal"')}
            ${input(`cost-${id}`,'Preço por unidade (R$)',line.unit_cents == null ? '' : moneyInput(line.unit_cents),'required inputmode="decimal"')}</div>
            <button type="button" class="btn small" data-buy-remove>Remover</button>`;
            const select = $(`[name="ingredient-${id}"]`,box);
            const unit = (selected) => { $('[data-buy-unit]',box).innerHTML = units(`unit-${id}`,ingredient(select.value).purchase_unit,selected); };
            select.onchange = () => unit(ingredient(select.value).purchase_unit);
            unit(line.unit || ingredient(select.value).purchase_unit);
            $('[data-buy-remove]',box).onclick = () => { if (list.children.length > 1) box.remove(); add.focus(); };
            list.append(box);
            return select;
          };
          (p.items?.length ? p.items : [{}]).forEach(addLine);
          add.onclick = () => { if (list.children.length < 50) addLine().focus(); };
        },
      });
    }
    const receive = (purchase, line) => {
      const i = ingredient(line.ingredient_id);
      return save('receive',(d) => ({ id: purchase.id, date: d.date,
        items: [{ itemId: line.id, quantity: decimal(d.quantity), unit: d.unit, batchCode: d.batchCode, expires: d.expires }],
      }), { title: `Receber · ${i.name}`, confirm: 'Registrar recebimento',
        body: `<p>Pendente: ${qtyFmt(line.base_quantity-line.received_quantity)} ${esc(i.base_unit)}.</p><div class="form-grid">
        ${input('quantity','Quantidade recebida','','required inputmode="decimal"')}${units('unit',i.base_unit)}
        ${input('batchCode','Identificação do lote','','required maxlength="80"')}
        ${input('date','Data do recebimento',today,'required type="date"')}${input('expires','Data de validade','','type="date"')}</div>` });
    };
    function draw() {
      const supplier = $('#purchase-supplier').value, status = $('#purchase-status').value, from = $('#purchase-from').value;
      const rows = purchases.filter((p) => (!supplier || p.supplier_id === supplier) && (!status || p.status === status) && (!from || p.purchase_date >= from));
      $('#purchase-list').innerHTML = rows.length ? rows.map((p) =>
        `<details class="inventory-purchase"><summary><b>${esc(suppliers.find((s) => s.id === p.supplier_id)?.name || '—')}</b>
        · ${dateFmt(p.purchase_date)} · ${esc(statuses[p.status])} · ${cents(p.total_cents)}</summary>
        <p>Entrega prevista: ${dateFmt(p.expected_date)} · Pagamento: ${esc(p.terms || '—')}</p>
        ${table(['Ingrediente','Comprado','Recebido na unidade-base','Custo alocado','Ação'],p.items.map((i) => row(
          esc(ingredient(i.ingredient_id)?.name), `${qtyFmt(i.quantity)} ${esc(i.unit)}`,
          `${qtyFmt(i.received_quantity)} ${esc(ingredient(i.ingredient_id)?.base_unit)}`,cents(i.allocated_cents),
          ['ordered','partial'].includes(p.status) && i.received_quantity < i.base_quantity ? button('purchase-receive',i.id,'Receber lote') : '—'
        )), 'Nenhum item.')}
        <div class="actions">${p.status === 'draft' ? button('purchase-edit',p.id,'Editar') + button('purchase-send',p.id,'Marcar como encomendada') : ''}
        ${['draft','ordered','partial'].includes(p.status) ? button('purchase-cancel',p.id,'Cancelar saldo') : ''}</div></details>`).join('')
        : empty('Nenhuma compra neste filtro.');
      bind($('#purchase-list'),'purchase-edit',(id) => edit(rows.find((p) => p.id === id)));
      bind($('#purchase-list'),'purchase-send',(id) => save('order_purchase',() => ({ id }),{
        title:'Marcar como encomendada',confirm:'Confirmar compra',body:'<p>O estoque será atualizado conforme os recebimentos.</p>',
      }));
      bind($('#purchase-list'),'purchase-cancel',(id) => save('cancel_purchase',() => ({ id }),{
        title:'Cancelar saldo da compra',confirm:'Cancelar saldo',danger:true,body:'<p>Os lotes já recebidos permanecem registrados.</p>',
      }));
      bind($('#purchase-list'),'purchase-receive',(id) => {
        const purchase = rows.find((p) => p.items.some((i) => i.id === id));
        return receive(purchase,purchase.items.find((i) => i.id === id));
      });
    }
    $('#purchase-new').onclick = () => edit();
    $('#purchase-supplier').onchange = $('#purchase-status').onchange = $('#purchase-from').onchange = draw;
    draw();
  };

  views['revisar-estoque'] = async (params) => {
    const seq = currentRoute();
    const [orders, stock] = await Promise.all([api.listOrders(),api.inventoryOverview()]);
    const order = orders.find((o) => o.id === params.get('pedido'));
    const eligible = order && stock.enabledAt && Date.parse(order.created_at) >= Date.parse(stock.enabledAt)
      && ['solicitado','orcado'].includes(order.status);
    const [recipes, approvals] = eligible ? await Promise.all([
      Promise.all(order.items.map((i) => api.listRecipes(i.product_id))), api.listInventoryRecipes(order.items.map((i) => i.id)),
    ]) : [[], []];
    if (seq !== currentRoute()) return;
    main.innerHTML = head('Ficha para produção','Escolha uma ficha existente e informe quantas unidades dela correspondem a cada unidade vendida.',
      '<a class="btn" href="#/encomendas">Voltar às encomendas</a>')
      + (eligible ? `<section class="card">${table(['Item','Personalização','Fichas','Ação'],
        order.items.map((i,index) => row(esc(i.product_name),esc([i.customization,...(i.options_snapshot || []).map((o) => o.label)].filter(Boolean).join(', ') || '—'),
          approvals.some((a) => a.order_item_id === i.id) ? 'Ficha aprovada' : recipes[index].length ? 'Aguardando revisão' : 'Sem ficha',
          recipes[index].length ? button('recipe-approve',i.id,'Revisar ficha') : '<a href="#/fichas">Criar ficha</a>')), 'Nenhum item.')}</section>`
        : empty('Esta encomenda não está aberta para revisão de estoque.'));
    bind(main,'recipe-approve',(id) => {
      const index = order.items.findIndex((i) => i.id === id);
      const existing = approvals.find((a) => a.order_item_id === id);
      return save('approve_recipe',(d) => ({ orderItemId: id, recipeId: d.recipe, unitsPerItem: decimal(d.multiplier) }),{
        title: `Revisar ficha · ${order.items[index].product_name}`,
        body: `<label>Versão<select name="recipe">${recipes[index].map((r) => opt(r.id,`Versão ${r.version}`,existing?.recipe_id)).join('')}</select></label>
        ${input('multiplier','Unidades de produção por unidade vendida',existing?.units_per_item ?? 1,'required inputmode="decimal"')}`,
      });
    });
  };
}
