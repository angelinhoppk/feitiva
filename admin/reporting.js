import { downloadCsv } from './finance.js';

export const businessDay = (date = new Date()) => date.toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const dateAt = (day) => new Date(day + 'T00:00:00Z');
export function shiftDay(day, offset) {
  const date = dateAt(day);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

const presets = {
  hoje: 'Hoje', ontem: 'Ontem', semana: 'Semana atual', mes: 'Mês atual',
  anterior: 'Mês anterior', ano: 'Ano atual', personalizado: 'Personalizado',
};
const validDay = (day) => /^\d{4}-\d{2}-\d{2}$/.test(day) &&
  Number.isFinite(+dateAt(day)) && shiftDay(day, 0) === day;

export function reportRange(preset, today, from, to) {
  const month = today.slice(0, 7) + '-01';
  const lastMonth = shiftDay(month, -1);
  const yesterday = shiftDay(today, -1);
  const ranges = {
    hoje: [today, today], ontem: [yesterday, yesterday],
    semana: [shiftDay(today, -((dateAt(today).getUTCDay() + 6) % 7)), today],
    mes: [month, today], anterior: [lastMonth.slice(0, 7) + '-01', lastMonth],
    ano: [today.slice(0, 4) + '-01-01', today], personalizado: [from, to],
  };
  const range = ranges[preset];
  if (!Array.isArray(range) || !range.every(validDay) || range[1] < range[0] ||
      dateAt(range[1]) - dateAt(range[0]) > 366 * 86400000 || range[1] > today) {
    throw new Error('Informe um período válido de até 367 dias, com término até hoje.');
  }
  return range;
}

export function precedingRange(from, to) {
  const inclusiveDays = (dateAt(to) - dateAt(from)) / 86400000 + 1;
  return [shiftDay(from, -inclusiveDays), shiftDay(from, -1)];
}

const confirmed = new Set(['confirmado', 'em_producao', 'pronto', 'entregue']);
const sum = (rows, field) => rows.reduce((total, row) => total + Number(row[field] ?? 0), 0);
const rate = (numerator, denominator) => denominator ? numerator / denominator : null;

export function salesMetrics(orders) {
  const sales = orders.filter((order) => confirmed.has(order.status));
  const quoted = orders.filter((order) => order.quoted_total_cents != null);
  const pricedSales = sales.filter((order) => order.quoted_total_cents != null);
  const cancelled = orders.filter((order) => order.status === 'cancelado').length;
  const total = sum(pricedSales, 'quoted_total_cents');
  const products = new Map();
  const customers = new Map();
  for (const order of sales) {
    if (order.customer_id) customers.set(order.customer_id, (customers.get(order.customer_id) ?? 0) + 1);
    for (const item of order.items) {
      const key = item.product_id ?? item.product_name;
      const product = products.get(key) ?? { name: item.product_name || 'Produto sem nome histórico', quantity: 0 };
      product.quantity += item.qty;
      products.set(key, product);
    }
  }
  return {
    received: orders.length, quoted: quoted.length, sold: sales.length, cancelled, total,
    average: pricedSales.length ? Math.round(total / pricedSales.length) : null,
    repeatCustomers: [...customers.values()].filter((count) => count > 1).length,
    cancellation: rate(cancelled, orders.length), conversion: rate(pricedSales.length, quoted.length),
    products: [...products.values()].sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name)),
    byDay: groupedSales(sales, (o) => businessDay(new Date(o.created_at))),
    byWeek: groupedSales(sales, (o) => reportRange('semana', businessDay(new Date(o.created_at)))[0]),
    byMonth: groupedSales(sales, (o) => businessDay(new Date(o.created_at)).slice(0, 7)),
    byFulfillment: groupedSales(sales, (o) => o.fulfillment),
    bySource: groupedSales(sales, (o) => o.source),
  };
}

function groupedSales(orders, keyOf) {
  const groups = new Map();
  for (const order of orders) {
    const key = keyOf(order);
    const group = groups.get(key) ?? { key, count: 0, total: 0 };
    group.count++;
    group.total += Number(order.quoted_total_cents ?? 0);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => a.key.localeCompare(b.key));
}

export function addReportingViews({ views, api, main, head, empty, esc, cents, pctFmt, currentRoute }) {
  const table = (headers, rows) => rows.length ? `<div class="table-wrap"><table><thead><tr>
    ${headers.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>
    ${rows.map((r) => `<tr>${r.map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : empty('Nenhum registro no período.');
  const card = (title, body) => `<section class="card"><h2>${title}</h2>${body}</section>`;
  const format = (date) => date.split('-').reverse().join('/');
  const money = (value) => value == null ? '—' : cents(value);
  views.relatorios = async (params) => {
    const seq = currentRoute();
    const requested = params.get('periodo');
    const preset = Object.hasOwn(presets, requested) ? requested : 'mes';
    const today = businessDay();
    let [from, to] = reportRange('mes', today);
    let error;
    try { [from, to] = reportRange(preset, today, params.get('de'), params.get('ate')); }
    catch (err) { error = err.message; }

    const filters = `<form id="report-filters" class="card"><div class="form-grid">
      <label>Período <select name="periodo">${Object.entries(presets).map(([key, label]) =>
        `<option value="${key}" ${key === preset ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      <label>De <input type="date" name="de" required value="${esc(params.get('de') || from)}" max="${today}"></label>
      <label>Até <input type="date" name="ate" required value="${esc(params.get('ate') || to)}" max="${today}"></label></div>
      <button class="btn primary" type="submit">Aplicar filtro</button></form>`;
    let sales, finance, capacity = [], comparison;
    if (!error) {
      try {
        [sales, finance, capacity] = await Promise.all([
          api.salesSummary(from, to), api.financeOverview(from, to), api.listCapacity(from, to),
        ]);
      } catch (err) {
        if (err.code === 'SESSION_EXPIRED') throw err;
        error = err.message;
      }
    }
    if (seq !== currentRoute()) return;
    const compareFrom = params.get('comparar') === '1' ? precedingRange(from, to) : null;
    if (!error && compareFrom) {
      try {
        comparison = await api.salesSummary(...compareFrom);
      } catch (err) {
        if (err.code === 'SESSION_EXPIRED') throw err;
        comparison = null;
      }
    }
    if (seq !== currentRoute()) return;
    const estimates = finance?.profit.filter((row) => row.operating_estimate_cents != null) ?? [];
    const actual = finance?.profit.filter((row) => row.actual_ingredient_cents != null) ?? [];
    const metrics = finance ? [
      ['Pedidos recebidos', sales.received], ['Pedidos com orçamento', sales.quoted],
      ['Vendas confirmadas', sales.sold], ['Pedidos cancelados', sales.cancelled],
      ['Clientes com mais de uma venda no período', sales.repeatCustomers],
      ['Valor orçado das encomendas vendidas, por data do pedido (R$)', sales.total / 100, money(sales.total)],
      ...(sales.netTotal != null ? [['Valor líquido a receber dessas encomendas, após descontos e ajustes (R$)', sales.netTotal / 100, money(sales.netTotal)]] : []),
      ...(finance?.totals?.refunds_due != null ? [['Reembolsos devidos a clientes (R$)', finance.totals.refunds_due / 100, money(finance.totals.refunds_due)]] : []),
      ['Ticket médio (R$)', sales.average == null ? null : sales.average / 100, money(sales.average)],
      ['Cancelamento (%)', sales.cancellation == null ? null : sales.cancellation * 100, pctFmt(sales.cancellation)],
      ['Conversão de orçamentos (%)', sales.conversion == null ? null : sales.conversion * 100, pctFmt(sales.conversion)],
      ['Entradas realizadas (R$)', finance.cash.inflows / 100, money(finance.cash.inflows)],
      ['Saídas realizadas (R$)', finance.cash.outflows / 100, money(finance.cash.outflows)],
      ['Saldo registrado (R$)', finance.cash.ending_balance / 100, money(finance.cash.ending_balance)],
      ['Reembolsos brutos registrados (R$)', -sum(finance.transactions.filter((t) => t.kind === 'refund'), 'signed_cents') / 100,
        money(-sum(finance.transactions.filter((t) => t.kind === 'refund'), 'signed_cents'))],
      ['Em aberto a receber (R$)', finance.totals.receivable / 100, money(finance.totals.receivable)],
      ['Em aberto a pagar (R$)', finance.totals.payable / 100, money(finance.totals.payable)],
      ['Resultado operacional estimado (R$)', estimates.length ? sum(estimates, 'operating_estimate_cents') / 100 : null,
        money(estimates.length ? sum(estimates, 'operating_estimate_cents') : null)],
      ['Custo de ingrediente registrado (R$)', actual.length ? sum(actual, 'actual_ingredient_cents') / 100 : null,
        money(actual.length ? sum(actual, 'actual_ingredient_cents') : null)],
    ] : [];
    const breakdown = (title, rows, label = (key) => key) => card(title, table(
      ['Grupo', 'Pedidos confirmados', 'Valor orçado'], rows.map((r) => [label(r.key), r.count, money(r.total)]),
    ));
    const compareUrl = '#/relatorios?' + new URLSearchParams({ periodo:preset, de:from, ate:to, comparar:'1' });
    const comparisonView = compareFrom
      ? comparison?.received && sales.received
        ? table(['Indicador', 'Atual', 'Anterior', 'Variação'], [
          ['Pedidos recebidos', sales.received, comparison.received, pctFmt((sales.received - comparison.received) / comparison.received)],
          ['Valor confirmado', money(sales.total), money(comparison.total),
            pctFmt(comparison.total > 0 ? (sales.total - comparison.total) / comparison.total : null)],
        ])
        : empty('Sem dados suficientes para comparar os períodos.')
      : `<a class="btn" href="${esc(compareUrl)}">Comparar com período anterior</a>`;
    const capacityTotal = sum(capacity, 'capacity_units');
    const used = sum(capacity, 'used_units');
    main.innerHTML = head('Relatórios', api.mode === 'demo' ? 'Dados fictícios da demonstração.' : '') + filters +
      (error ? `<p class="state error" role="alert">${esc(error)}</p>` : `<div class="grid two">
      ${card('Resumo do período', `<p>${format(from)} a ${format(to)} · Horário de Brasília</p>
        ${table(['Indicador', 'Resultado'], metrics.map(([label, value, display]) => [label, display ?? value]))}
        <button class="btn" id="report-export" type="button">Baixar resumo CSV</button>
        ${!finance.cash.has_opening ? '<p class="hint">Saldo inicial ainda não registrado.</p>' : ''}
        <p class="hint">Vendas agrupadas pela data de entrada e pelo estado atual do pedido.
        Conversão divide pedidos confirmados com orçamento por pedidos orçados.
        Caixa usa datas de lançamento e contas em aberto usam a posição ao fim do período.
        Reembolsos brutos incluem os lançamentos posteriormente estornados.
        Estimativa inclui ${estimates.length} de ${finance.profit.length} registros de custo histórico no período.</p>`)}
      ${card('Produtos por volume', table(['Produto', 'Unidades confirmadas'], sales.products.map((p) => [p.name, p.quantity]))
        + '<p class="hint">O valor do pedido não é rateado entre produtos, entrega ou personalizações.</p>')}
      ${breakdown('Vendas por dia', sales.byDay, format)}
      ${breakdown('Vendas por semana', sales.byWeek, format)}
      ${breakdown('Vendas por mês', sales.byMonth)}
      ${breakdown('Entrega e retirada', sales.byFulfillment, (key) => ({ entrega: 'Entrega', retirada: 'Retirada' })[key] ?? key)}
      ${breakdown('Origem do registro', sales.bySource, (key) => ({ site: 'Site', painel: 'Painel' })[key] ?? key)}
      ${card('Comparação de períodos', (compareFrom ? `<p>Base anterior de ${format(compareFrom[0])} a ${format(compareFrom[1])}</p>` : '') + comparisonView)}
      ${card('Capacidade no período', capacity.length ? `<p aria-label="Unidades usadas na agenda">${used} de ${capacityTotal} unidades ocupadas · ${pctFmt(rate(used, capacityTotal))}</p>`
        + table(['Data da agenda', 'Ocupadas', 'Disponíveis'], capacity.map((day) => [format(day.day), day.used_units, day.capacity_units - day.used_units]))
        : empty('Nenhuma capacidade cadastrada para as datas.'))}
      ${card('Despesas por categoria', table(['Categoria', 'Saídas líquidas'], finance.expenses.map((r) => [r.name, money(r.net_cents)])))}
      ${card('Projeção por vencimento', table(['Data', 'A receber', 'A pagar'],
        finance.daily.filter((r) => r.projected_in || r.projected_out).map((r) => [format(r.day), money(r.projected_in), money(r.projected_out)])))}
      </div>`);
    const form = main.querySelector('#report-filters');
    const toggleDates = () => {
      form.elements.de.disabled = form.elements.ate.disabled = form.elements.periodo.value !== 'personalizado';
    };
    toggleDates();
    form.elements.periodo.onchange = toggleDates;
    form.onsubmit = (event) => {
      event.preventDefault();
      location.hash = '#/relatorios?' + new URLSearchParams(new FormData(form));
    };
    if (!error) main.querySelector('#report-export').onclick = () => downloadCsv(
      `maison-rose-resumo-${from}-${to}`,
      [['Início', 'Fim', 'Indicador', 'Resultado'], ...metrics.map(([label, value]) => [from, to, label, value])],
    );
  };
}
