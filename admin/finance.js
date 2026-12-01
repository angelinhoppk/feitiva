const directions = { receivable:'A receber',payable:'A pagar' };
const methods = { pix:'PIX',dinheiro:'Dinheiro',credito:'Cartão de crédito',debito:'Cartão de débito',transferencia:'Transferência',outro:'Outro' };
const kinds = { opening:'Saldo inicial',payment:'Pagamento',refund:'Reembolso',manual:'Movimento avulso',reversal:'Estorno',
  discount:'Desconto',adjustment:'Ajuste',cancel:'Cancelamento',purchase_balance:'Cancelamento de saldo',due:'Vencimento alterado' };
const statuses = { open:'Em aberto',partial:'Parcial',settled:'Liquidado',cancelled:'Cancelado',overdue:'Vencido' };
const sections = { resumo:'Visão geral',receber:'A receber',pagar:'A pagar',caixa:'Caixa',rentabilidade:'Rentabilidade',cadastros:'Cadastros',fechamento:'Fechamento',exportar:'Exportações' };
const stockKinds = { receipt:'Recebimento',consume:'Consumo',adjustment:'Ajuste',reserve:'Reserva',release:'Liberação',
  waste:'Desperdício',expiry:'Vencimento',return:'Devolução',reversal:'Estorno' };
const purchaseStatuses = { draft:'Rascunho',ordered:'Encomendada',partial:'Recebida em parte',received:'Recebida',cancelled:'Cancelada' };
const dateFmt = (d) => d ? d.slice(0,10).split('-').reverse().join('/') : '—';
const monthStart = (value) => value.length===7 ? value+'-01' : value;
const moneyValue = (value) => {
  if (!/^\d{1,10}(?:[.,]\d{1,2})?$/.test(value.trim())) throw new Error('Informe um valor em reais com até duas casas decimais.');
  const [whole,part=''] = value.trim().split(/[.,]/);
  return Number(whole)*100 + Number(part.padEnd(2,'0'));
};
const moneyInput = (value) => (value/100).toFixed(2).replace('.',',');
const sum = (rows,key) => rows.reduce((total,row) => total+Number(row[key]),0);

export function csvCell(value) {
  if (typeof value === 'number') return '"' + String(value).replace('.',',') + '"';
  const raw = String(value ?? '');
  const protectedValue = /^[\s\u0000-\u001f\u007f\uFEFF]*[=+@\-]/u.test(raw) || /^[\t\r\n]/.test(raw) ? "'" + raw : raw;
  return '"' + protectedValue.replaceAll('"','""') + '"';
}

export function downloadCsv(name, rows) {
  const csv = '\uFEFF'+rows.map((r) => r.map(csvCell).join(';')).join('\r\n')+'\r\n';
  const url = URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const link = document.createElement('a');
  link.href=url; link.download=name+'.csv'; link.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
}

const download = downloadCsv;

export function addFinanceViews({ views,api,main,head,dialog,toast,empty,esc,cents,route,currentRoute }) {
  const $ = (selector, root = main) => root.querySelector(selector);
  const option = (value,label,selected) => `<option value="${esc(value)}" ${String(value)===String(selected) ? 'selected' : ''}>${esc(label)}</option>`;
  const select = (field,label,entries,current,attrs='') => `<label>${label}<select name="${field}" ${attrs}>${entries.map(([k,v]) => option(k,v,current)).join('')}</select></label>`;
  const input = (name,label,value,attrs='') => `<label>${label}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
  const note = (name='note',label='Motivo ou descrição',length=300) => `<label>${label}<textarea name="${name}" maxlength="${length}" required rows="2"></textarea></label>`;
  const amount = (value='',label='Valor (R$)') => input('amount',label,value,'required inputmode="decimal"');
  const table = (cols, rows, message='Nenhum registro neste filtro.') => rows.length
    ? `<div class="table-wrap"><table><thead><tr>${cols.map((x) => `<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${rows.map((r) =>
      `<tr>${r.map((x) => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : empty(message);
  const btn = (action,id,label) => `<button class="btn small" type="button" data-fin-action="${action}" data-fin-id="${esc(id)}">${label}</button>`;
  const actions = (...buttons) => `<div class="actions">${buttons.join('')}</div>`;
  const card = (title,body) => `<section class="card"><h2>${title}</h2>${body}</section>`;
  const identifier = (value) => value == null ? '—' : esc(value);

  views.financeiro = async (params) => {
    const seq = currentRoute();
    const [data,suppliers] = await Promise.all([api.financeOverview(params.get('de'),params.get('ate')),api.listSuppliers()]);
    if (seq!==currentRoute()) return;
    const { today,from,to } = data;
    const section = Object.hasOwn(sections,params.get('visao')) ? params.get('visao') : 'resumo';
    const query = (page, extra={}) => '#/financeiro?' + new URLSearchParams({ visao:page,de:from,ate:to,...extra });
    const supplierNames = new Map(suppliers.map((s) => [s.id,s.name]));
    const categoryNames = new Map(data.categories.map((s) => [s.id,s.name]));
    const categoryPicker = (type,value) => select('category','Categoria',
      [['','Selecione'],...data.categories.filter((c) => c.active&&c.direction===type).map((c) => [c.id,c.name])],value,'required');
    const supplierPicker = (value) => select('supplier','Fornecedor (opcional)',
      [['','Nenhum'],...suppliers.filter((s) => s.active || s.id===value).map((s) => [s.id,s.name])],value);
    const when = () => input('date','Data do lançamento',today,'type="date" required');
    const method = () => select('method','Forma de pagamento',Object.entries(methods),'pix');
    const sign = () => select('direction','Sinal',[['receivable','Positivo'],['payable','Negativo']],'receivable');
    const save = async (command,payload,opts) => {
      const done = await dialog({ confirm:'Registrar',...opts,save:(d,key) => api.financeCommand(command,payload(d),key) });
      if (done && seq===currentRoute()) { toast('Operação registrada.'); route(); }
    };
    const payments = (kind,ref) => save(kind,(d) => ({
      ...ref,date:d.date,method:d.method,reference:d.reference,note:d.note,amountCents:moneyValue(d.amount),
    }), { title:kind==='payment' ? 'Registrar pagamento' : 'Registrar reembolso',danger:kind==='refund',
      confirm:kind==='payment' ? 'Confirmar pagamento' : 'Confirmar reembolso',
      body:`<div class="form-grid">${when()}${amount()}${method()}${input('reference','Referência (opcional)','','maxlength="120"')}</div>
      <p class="hint">Informe apenas a referência que identifica o movimento. Não inclua dados de cartão.</p>${note()}` });
    const adjust = (obligation,command) => save(command,(d) => ({ obligationId:obligation.id,
      date:d.date,note:d.note,due:d.due,sign:d.sign,amountCents:d.amount == null ? undefined : moneyValue(d.amount),
    }), { title:command==='due' ? 'Alterar vencimento' : kinds[command],danger:command==='cancel',
      body:`<p>${esc(obligation.description)} · A alteração entra no histórico da conta.</p><div class="form-grid">${when()}
      ${command==='due' ? input('due','Novo vencimento',obligation.due_date,'type="date" required')
        : command==='cancel' ? '' : amount()}
      ${command==='adjustment' ? select('sign','Operação',[['increase','Aumentar valor'],['decrease','Reduzir valor']]) : ''}</div>${note()}` });
    const addExpense = () => save('expense',(d) => ({ description:d.description,date:d.date,due:d.due,categoryId:d.category,
      supplierId:d.supplier || null,amountCents:moneyValue(d.amount),installments:Number(d.installments) }),
    { title:'Nova despesa a pagar',
      body:`<div class="form-grid">${input('description','Descrição','','required maxlength="180"')}
      ${when()}${input('due','Primeiro vencimento',today,'type="date" required')}${amount()}
      ${input('installments','Parcelas mensais','1','type="number" min="1" max="36" required')}
      ${categoryPicker('payable')}${supplierPicker()}</div>` });
    async function adopt() {
      const orders = await api.listOrders();
      if (seq!==currentRoute()) return;
      const eligible = orders.filter((o) => ['confirmado','em_producao','pronto','entregue'].includes(o.status) && o.quoted_total_cents>0
        && !data.obligations.some((account) => account.order_id===o.id));
      if (!eligible.length) { toast('Nenhuma encomenda anterior disponível.'); return; }
      return save('adopt_order',(d) => ({ orderId:d.order,date:d.date,due:d.due }),{
        title:'Registrar encomenda anterior',confirm:'Confirmar conta a receber',
        body:`<p>Confira o orçamento e os pagamentos anteriores antes de registrar. A operação cria apenas a conta a receber.</p>
        <div class="form-grid">${select('order','Encomenda',eligible.map((o) => [o.id,`${o.public_code} · ${cents(o.quoted_total_cents)}`]))}
        ${when()}${input('due','Vencimento',today,'type="date" required')}</div>`,
      });
    }
    const opening = () => save('opening',(d) => ({ date:d.date,direction:d.direction,amountCents:moneyValue(d.amount),note:d.note }),
      { title:'Registrar saldo inicial',confirm:'Confirmar saldo inicial',danger:true,
        body:`<p>Registre o saldo conciliado na data anterior ao primeiro movimento que deseja acompanhar. Use zero quando esse for o saldo real.</p>
        <div class="form-grid">${when()}${amount()}${sign()}</div>${note()}` });
    const manual = (direction) => save('manual',(d) => ({ direction,date:d.date,method:d.method,categoryId:d.category,
      amountCents:moneyValue(d.amount),note:d.note,reference:d.reference }),
    { title:direction==='receivable' ? 'Recebimento avulso' : 'Pagamento avulso',
      body:`<p>Use para movimentos sem conta a receber ou a pagar vinculada.</p><div class="form-grid">${when()}${amount()}${method()}
      ${categoryPicker(direction)}${input('reference','Referência (opcional)','','maxlength="120"')}</div>${note()}` });
    const reverse = (id) => save('reversal',(d) => ({ transactionId:id,date:d.date,note:d.note }),
      { title:'Estornar lançamento',danger:true,confirm:'Confirmar estorno',
        body:`<p>O movimento original será preservado. O efeito contrário entra na data do estorno.</p>${when()}${note()}` });
    const editCategory = (category={}) => save('category',(d) => ({ id:category.id ?? null,name:d.name,direction:category.direction || d.direction,
      active:d.active==='true' }),{ title:category.id?'Editar categoria':'Nova categoria',
      body:`<div class="form-grid">${input('name','Nome',category.name,'required maxlength="80"')}
      ${select('direction','Direção',Object.entries(directions),category.direction,category.id?'disabled':'')}
      ${select('active','Situação',[['true','Ativa'],['false','Inativa']],String(category.active!==false))}</div>` });
    const recurrence = (r={}) => save('recurring',(d) => ({ id:r.id ?? null,description:d.description,categoryId:d.category,
      supplierId:d.supplier || null,amountCents:moneyValue(d.amount),month:monthStart(d.start),dueDay:Number(d.dueDay),active:d.active==='true' }),
    { title:r.id?'Editar recorrência':'Nova despesa recorrente',
      body:`<p>Gere uma conta por competência quando precisar, na lista de recorrências.</p><div class="form-grid">
      ${input('description','Descrição',r.description,'required maxlength="180"')}${categoryPicker('payable',r.category_id)}
      ${supplierPicker(r.supplier_id)}${amount(r.amount_cents==null?'':moneyInput(r.amount_cents))}
      ${input('start','Competência inicial',(r.start_month || today).slice(0,7),'type="month" required')}
      ${input('dueDay','Dia de vencimento',r.due_day || 1,'type="number" min="1" max="31" required')}
      ${select('active','Situação',[['true','Ativa'],['false','Inativa']],String(r.active!==false))}</div>` });
    const generate = (id) => save('generate',(d) => ({ id,month:monthStart(d.month) }),{
      title:'Gerar conta da recorrência',body:input('month','Competência',today.slice(0,7),'type="month" required') });
    const methodKeys = ['pix','dinheiro','credito','debito','transferencia','outro'];
    const close = (command) => save(command,(d) => {
      const methods = Object.fromEntries(methodKeys.filter((k) => String(d['m_'+k] ?? '').trim()).map((k) => {
        const raw = String(d['m_'+k]).trim(); const negative = raw.startsWith('-');
        return [k,(negative ? -1 : 1) * moneyValue(negative ? raw.slice(1) : raw)];
      }));
      return { month:monthStart(d.month),note:d.note,
        reconciledCents:d.amount == null ? undefined : moneyValue(d.amount),direction:d.direction,
        ...(Object.keys(methods).length ? { methods } : {}), ...(d.ack ? { acknowledgeRefunds:true } : {}) };
    },
    { title:command==='close'?'Fechar período':'Reabrir último período',danger:true,
      confirm:command==='close'?'Confirmar fechamento':'Confirmar reabertura',
      body:`<p>${command==='close'?'Compare o saldo final com suas evidências de caixa e banco. O período e as datas anteriores ficarão bloqueados.':'A reabertura mantém o fechamento anterior no histórico.'}</p>
      <div class="form-grid">${input('month','Competência',command==='reopen'?data.lastClosed?.slice(0,7):to.slice(0,7),'type="month" required')}
      ${command==='close' ? amount('','Saldo conciliado (R$)')+sign() : ''}</div>
      ${command==='close' ? `<fieldset><legend>Movimento líquido do mês por forma (R$, negativo para saídas)</legend><div class="form-grid">
        ${methodKeys.map((k) => input('m_'+k,k,'','inputmode="decimal"')).join('')}</div>
        <p class="hint">Obrigatório quando o mês teve mais de uma forma de pagamento.</p></fieldset>
        <label><input type="checkbox" name="ack" value="1"> Estou ciente dos reembolsos devidos a clientes (${cents(data.totals.refunds_due ?? 0)})</label>` : ''}
      ${note('note','Notas da operação',1000)}` });

    const transactionRows = (rows, withActions=true) => rows.map((t) => [
      dateFmt(t.book_date),esc(kinds[t.kind]),identifier(categoryNames.get(t.category_id)),identifier(methods[t.method]),cents(t.signed_cents),
      esc(t.note),identifier(t.reference),t.parent_id ? '#' + esc(t.parent_id) : '—',
      withActions && !rows.some((v) => v.parent_id===t.id&&v.kind==='reversal')
        ? actions(...(t.kind==='payment'?[btn('refund',t.id,'Reembolsar')]:[]),
          ...(['payment','refund','manual'].includes(t.kind)?[btn('reversal',t.id,'Estornar')]:[])) : '',
    ]);
    const txCols = ['Data','Tipo','Categoria','Forma','Valor','Descrição','Referência','Movimento de origem','Ações'];
    function renderSummary() {
      const profit = data.profit.filter((p) => p.operating_estimate_cents!=null);
      const kpis = [
        ['Receita líquida recebida',cents(data.cash.net_income)],
        ['Despesas líquidas pagas',cents(data.cash.net_expenses)],
        ['Saldo de caixa',data.cash.has_opening?cents(data.cash.ending_balance):'Sem saldo inicial'],
        ['A receber em aberto',cents(data.totals.receivable)],['A pagar em aberto',cents(data.totals.payable)],
        ['Saldo vencido',cents(data.totals.overdue)],
        ['Reembolsos devidos a clientes',cents(data.totals.refunds_due ?? 0)],
        ['Lucro operacional estimado',profit.length ? cents(sum(profit,'operating_estimate_cents')) : 'Sem estimativa'],
      ];
      return `<div class="grid two">${kpis.map(([label,value]) => `<div class="card kpi"><span>${label}</span><b>${value}</b></div>`).join('')}</div>
      <p class="hint">O caixa inclui somente transações registradas. Os saldos em aberto são apurados na data final do intervalo ou na data de hoje, se ela vier antes.
      A estimativa abrange ${profit.length} de ${data.profit.length} pedido(s) com snapshot no período e não deduz as despesas pagas novamente.</p>`
      + card('Fluxo mensal',series(data.monthly,'month',true))
      + card('Despesas pagas por categoria',table(['Categoria','Valor líquido'],data.expenses.map((r) => [esc(r.name),cents(r.net_cents)])))
      + card('Próximos vencimentos',accountTable(data.obligations.filter((o) => o.outstanding_cents>0 && !o.cancelled && o.due_date>=today).slice(0,12),false))
      + card('Movimentos recentes',table(txCols,transactionRows(data.transactions.slice(0,10),false)));
    }
    function series(rows,dateKey,chart=false) {
      const active = rows.filter((r) => r.inflows || r.outflows || r.projected_in || r.projected_out);
      const max = Math.max(1,...active.flatMap((r) => [r.inflows,r.outflows,r.projected_in,r.projected_out].map(Number)));
      return (chart&&active.length ? `<div class="finance-chart" aria-hidden="true">${active.map((r) => `<div><span>${esc(r[dateKey].slice(0,7))}</span>
        <div class="finance-bars">${['inflows','outflows','projected_in','projected_out'].map((k) =>
          `<i class="${k}" style="width:${100*Number(r[k])/max}%"></i>`).join('')}</div></div>`).join('')}</div>` : '')
        + table(['Data','Entradas reais','Saídas reais','A receber por vencimento','A pagar por vencimento'],
          active.map((r) => [dateFmt(r[dateKey]),cents(r.inflows),cents(r.outflows),cents(r.projected_in),cents(r.projected_out)]));
    }
    function accountTable(rows,buttons=true) {
      return table(['Conta','Vence em','Situação','Original','Valor líquido','Pago líquido','Em aberto','Excedente','Ações'],rows.map((o) => [
        esc(o.description)+(o.supplier_id?`<br><span class="hint">${esc(supplierNames.get(o.supplier_id))}</span>`:''),
        dateFmt(o.due_date),esc(statuses[o.status]),cents(o.amount_cents),cents(o.net_cents),cents(o.paid_cents),
        cents(o.outstanding_cents),cents(o.credit_cents),buttons?actions(btn('history',o.id,'Histórico'),
          ...(o.outstanding_cents>0&&!o.cancelled?[btn('payment',o.id,'Registrar pagamento'),btn('due',o.id,'Vencimento')]:[]),
          ...(!o.cancelled?[btn('discount',o.id,'Desconto'),btn('adjustment',o.id,'Ajuste')]:[]),
          ...(!o.cancelled&&!o.order_id&&!o.purchase_id?[btn('cancel',o.id,'Cancelar conta')]:[])) : '',
      ]));
    }
    function accounts(type) {
      const supplier = params.get('fornecedor') || '';
      return `<section class="card"><div class="form-grid"><label>Buscar conta<input type="search" id="acct-search"></label>
      ${select('acct-status','Situação',[['','Todas'],...Object.entries(statuses)])}
      ${type==='payable'?select('acct-supplier','Fornecedor',[['','Todos'],...suppliers.map((s) => [s.id,s.name])],supplier):''}</div>
      <div id="acct-list"></div></section>`;
    }
    function profitability() {
      const groups = new Map();
      for (const row of data.profit) {
        const ids = [...new Set(row.recipe_snapshots.map((s) => s.productId))];
        if (ids.length!==1 || row.operating_estimate_cents==null) continue;
        const group = groups.get(ids[0]) || { name:row.recipe_snapshots[0].name,estimate:0,count:0 };
        group.estimate += Number(row.operating_estimate_cents); group.count++;
        groups.set(ids[0],group);
      }
      return card('Por encomenda', '<p class="hint">“Estimado” usa a ficha e parâmetros congelados na confirmação. O custo efetivo de ingredientes vem dos movimentos de consumo. “—” indica informação insuficiente ou margem não aplicável.</p>'
        + table(['Pedido','Receita líquida','Reduções líquidas','Ingredientes estimados','Ingredientes efetivos','Embalagem','Mão de obra','Rateio fixo','Taxas estimadas','Margem de contribuição','Lucro bruto estimado','Lucro operacional estimado','Dados faltantes'],
          data.profit.map((r) => [esc(r.public_code),cents(r.net_revenue_cents),cents(r.net_reductions_cents),cents(r.ingredients_cents),cents(r.actual_ingredient_cents),
            cents(r.packaging_cents),cents(r.labor_cents),cents(r.overhead_cents),cents(r.fees_cents),cents(r.contribution_cents),
            cents(r.gross_estimate_cents),cents(r.operating_estimate_cents),esc(r.missing_items.join(', ') || '—')])))
        + card('Por produto','<p class="hint">Totais de encomendas com um único produto e custos completos. Encomendas mistas não têm preço discriminado por produto.</p>'
          + table(['Produto','Encomendas','Lucro operacional estimado'],[...groups.values()].map((r) => [esc(r.name),r.count,cents(r.estimate)])));
    }
    const periods = () => card('Histórico de fechamento','<p class="hint">Fechamento gerencial interno. Use o relatório do mês para conciliar antes de concluir.</p>'
      + table(['Mês','Ação','Notas','Saldo conciliado','A receber','A pagar','Contas abertas'],data.periods.map((r) => [
        esc(r.month.slice(0,7)),r.kind==='close'?'Fechamento':'Reabertura',esc(r.note),cents(r.snapshot?.reconciledCents),
        cents(r.snapshot?.balances.receivable),cents(r.snapshot?.balances.payable),r.snapshot?.unpaid?.length ?? '—',
      ])));
    const catalogs = () => card('Categorias',table(['Nome','Direção','Situação','Ação'],data.categories.map((c) =>
      [esc(c.name),esc(directions[c.direction]),c.active?'Ativa':'Inativa',btn('category',c.id,'Editar')]))) +
      card('Despesas recorrentes',table(['Descrição','Valor','Vencimento','Situação','Ações'],data.recurring.map((r) =>
        [esc(r.description),cents(r.amount_cents),r.due_day,r.active?'Ativa':'Inativa',actions(btn('recurring',r.id,'Editar'),...(r.active?[btn('generate',r.id,'Gerar competência')]:[]))])));

    const headings = {
      receber:btn('adopt','','Encomenda anterior'),pagar:btn('expense','','Nova despesa'),caixa:actions(
        ...(!data.cash.has_opening?[btn('opening','','Saldo inicial')]:[]),btn('manual','receivable','Recebimento avulso'),btn('manual','payable','Pagamento avulso')),
      cadastros:actions(btn('category','','Nova categoria'),btn('recurring','','Nova recorrência')),
      fechamento:actions(btn('close','','Fechar mês'),...(data.lastClosed?[btn('reopen','','Reabrir último mês')]:[])),
    };
    const pages = {
      resumo:renderSummary,receber:() => accounts('receivable'),pagar:() => accounts('payable'),
      caixa:() => card('Caixa realizado',`<p>Saldo inicial no intervalo: ${data.cash.has_opening?cents(data.cash.opening_balance):'Sem abertura registrada'}
        · Entradas: ${cents(data.cash.inflows)} · Saídas: ${cents(data.cash.outflows)}</p>`
        + table(txCols,transactionRows(data.transactions))) + card('Resumo diário',series(data.daily)),
      rentabilidade:profitability,cadastros:catalogs,fechamento:periods,
      exportar:() => card('Exportar CSV','<p>Caixa, compras e movimentações usam o intervalo acima. As contas refletem os saldos na data de referência.</p>'
        + actions(...[['receivable','A receber'],['payable','A pagar'],['cash','Caixa'],['stock','Movimentos de estoque'],
          ['purchases','Compras'],['summary','Resumo financeiro']].map(([id,label]) => btn('export',id,label)))),
    };
    main.innerHTML = head('Financeiro','Controle gerencial de compromissos, pagamentos e caixa.',headings[section])
      + `<nav class="chips" aria-label="Seções do financeiro">${Object.entries(sections).map(([key,label]) =>
        `<a class="chip" href="${esc(query(key))}" ${key===section?'aria-current="page"':''}>${label}</a>`).join('')}</nav>
      <form class="card finance-dates" id="fin-dates"><div class="form-grid">
      ${input('from','De',from,'type="date" required')}${input('to','Até',to,'type="date" required')}
      <div class="actions"><button class="btn" type="submit">Aplicar período</button></div></div></form>${pages[section]()}`;
    $('#fin-dates').onsubmit = (e) => {
      e.preventDefault();
      const fields = new FormData(e.target), start = fields.get('from'), end = fields.get('to');
      if (start>end || Date.parse(end)-Date.parse(start)>366*86400000) { toast('Escolha um intervalo válido de até 367 dias.',true); return; }
      location.hash = query(section,{de:start,ate:end,...(params.get('fornecedor')?{fornecedor:params.get('fornecedor')}:{})});
    };
    if ($('#acct-list')) {
      const draw = () => {
        const queryText = $('#acct-search').value.trim().toLowerCase(), status = $('[name="acct-status"]').value, supplier = $('[name="acct-supplier"]')?.value;
        const type = section==='receber'?'receivable':'payable';
        $('#acct-list').innerHTML = accountTable(data.obligations.filter((o) => o.direction===type && (!supplier||o.supplier_id===supplier)
          && (!status||o.status===status) && `${o.description} ${supplierNames.get(o.supplier_id)||''}`.toLowerCase().includes(queryText)));
      };
      $('#acct-search').oninput = $('[name="acct-status"]').onchange = draw;
      if ($('[name="acct-supplier"]')) $('[name="acct-supplier"]').onchange = draw;
      draw();
    }
    async function history(o) {
      const data = await api.financeHistory(o.id);
      if (seq!==currentRoute()) return;
      const clicks = new AbortController();
      await dialog({title:`Histórico · ${o.description}`,confirm:'Fechar',
        body:table(txCols,transactionRows(data.transactions)) + '<h3>Ajustes</h3>' + table(['Data','Tipo','Variação','Vencimento','Motivo'],
          data.adjustments.map((a) => [dateFmt(a.book_date),esc(kinds[a.kind]),cents(a.delta_cents),dateFmt(a.new_due_date),esc(a.reason)])),
        setup: (form) => form.addEventListener('click',(event) => {
          const b = event.target.closest('[data-fin-action]');
          if (!b) return;
          form.closest('dialog').addEventListener('close',() => {
            const id = Number(b.dataset.finId);
            if (b.dataset.finAction==='refund') payments('refund',{transactionId:id}); else reverse(id);
          },{once:true});
          form.closest('dialog').close('cancel');
        },{signal:clicks.signal}),
      });
      clicks.abort();
    }
    async function exportData(id) {
      const m = (n) => Number(n)/100;
      if (['receivable','payable'].includes(id)) {
        download(id==='receivable'?'contas-a-receber':'contas-a-pagar', [['Conta','Vencimento','Situação','Original (R$)','Líquido (R$)','Pago (R$)','Em aberto (R$)'],
          ...data.obligations.filter((o) => o.direction===id).map((o) => [o.description,dateFmt(o.due_date),statuses[o.status],
            m(o.amount_cents),m(o.net_cents),m(o.paid_cents),m(o.outstanding_cents)])]);
      } else if (id==='cash') {
        download('caixa',[['Data','Tipo','Categoria','Forma','Valor (R$)','Identificador','Origem'],
          ...data.transactions.map((t) => [dateFmt(t.book_date),kinds[t.kind],categoryNames.get(t.category_id),methods[t.method],m(t.signed_cents),t.id,t.parent_id])]);
      } else if (id==='purchases') {
        const rows = await api.listPurchases();
        download('compras',[['Compra','Data','Situação','Total (R$)','Fornecedor'],
          ...rows.filter((p) => p.purchase_date>=from&&p.purchase_date<=to).map((p) =>
            [p.id,dateFmt(p.purchase_date),purchaseStatuses[p.status],m(p.total_cents),supplierNames.get(p.supplier_id)])]);
      } else if (id==='stock') {
        const inventory = await api.inventoryOverview();
        const localDay = (v) => new Date(v).toLocaleDateString('sv-SE',{timeZone:inventory.timezone});
        const names = new Map(inventory.stock.map((r) => [r.id,r.name]));
        let before, page, rows=[];
        do {
          page = await api.listInventoryMovements(before);
          rows.push(...page.filter((r) => localDay(r.created_at)>=from && localDay(r.created_at)<=to));
          before = page.at(-1)?.id;
        } while (page.length===100 && localDay(page.at(-1).created_at)>=from);
        download('movimentos-de-estoque',[['Data','Ingrediente','Tipo','Variação física','Variação reservada','Valor (R$)','Referência'],
          ...rows.map((r) => [dateFmt(localDay(r.created_at)),names.get(r.ingredient_id),stockKinds[r.kind],Number(r.physical_delta),Number(r.reserved_delta),m(r.cost_delta_cents),r.reference_id])]);
      } else {
        download('resumo-financeiro',[['Data','Entradas reais (R$)','Saídas reais (R$)','A receber projetado (R$)','A pagar projetado (R$)'],
          ...data.daily.map((r) => [dateFmt(r.day),m(r.inflows),m(r.outflows),m(r.projected_in),m(r.projected_out)])]);
      }
      if (seq===currentRoute()) toast('Arquivo CSV gerado.');
    }
    main.onclick = async (event) => {
      const button = event.target.closest('[data-fin-action]');
      if (!button || seq!==currentRoute()) return;
      const { finAction:act,finId:id } = button.dataset;
      const o = data.obligations.find((row) => row.id===id);
      const commands = { payment:() => payments('payment',{obligationId:id}),refund:() => payments('refund',{transactionId:Number(id)}),
        reversal:() => reverse(Number(id)),expense:addExpense,adopt,opening,manual:() => manual(id),history:() => history(o),
        category:() => editCategory(data.categories.find((c) => c.id===id)),recurring:() => recurrence(data.recurring.find((r) => r.id===id)),
        generate:() => generate(id),close:() => close('close'),reopen:() => close('reopen'),export:() => exportData(id),
        ...Object.fromEntries(['discount','adjustment','due','cancel'].map((name) => [name,() => adjust(o,name)])) };
      button.disabled=true;
      try { await commands[act](); } catch (e) { if (seq===currentRoute()) toast(e.message,true); }
      finally { button.disabled=false; }
    };
  };
}
