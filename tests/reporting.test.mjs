import test from 'node:test';
import assert from 'node:assert/strict';
import { businessDay, precedingRange, reportRange, salesMetrics } from '../admin/reporting.js';
import { catalogImage } from '../js/public-catalog.js';
import { createDemoAdapter } from '../admin/data/demo.js';

test('relatórios respeitam meia-noite em Brasília, ano bissexto e semana iniciada na segunda', () => {
  assert.equal(businessDay(new Date('2024-03-01T02:59:59Z')), '2024-02-29');
  assert.equal(businessDay(new Date('2024-03-01T03:00:00Z')), '2024-03-01');
  assert.deepEqual(reportRange('anterior', '2024-03-01'), ['2024-02-01', '2024-02-29']);
  assert.deepEqual(reportRange('semana', '2024-03-03'), ['2024-02-26', '2024-03-03']);
  assert.throws(() => reportRange('personalizado', '2024-03-01', '2024-02-30', '2024-03-01'));
  assert.throws(() => reportRange('personalizado', '2024-03-01', '2023-01-01', '2024-03-01'));
});

test('indicadores preservam centavos, tratam cancelamentos e deixam razões vazias sem denominador', () => {
  const base = { created_at:'2024-03-01T03:00:00Z', fulfillment:'entrega', source:'site', items:[] };
  const sales = salesMetrics([
    { ...base, status:'confirmado', quoted_total_cents:13001, items:[
      { product_id:'a', product_name:'Produto A', qty:2 }, { product_id:'b', product_name:null, qty:1 },
    ] },
    { ...base, status:'cancelado', quoted_total_cents:9900 },
    { ...base, status:'solicitado', quoted_total_cents:null },
  ]);
  assert.equal(sales.total, 13001);
  assert.equal(sales.average, 13001);
  assert.equal(sales.cancellation, 1 / 3);
  assert.equal(sales.conversion, 1 / 2);
  assert.deepEqual(sales.byDay, [{ key:'2024-03-01', count:1, total:13001 }]);
  assert.deepEqual(sales.products.map((p) => p.quantity), [2, 1]);
  assert.equal(salesMetrics([]).average, null);
  assert.equal(salesMetrics([]).conversion, null);
});

test('relatório de pedidos da demonstração exige sessão e omite dados de contato', async () => {
  const api = createDemoAdapter();
  await assert.rejects(api.listReportOrders('2024-03-01', '2024-03-01'));
  await api.signIn();
  const today = businessDay();
  const [from, to] = reportRange('personalizado', today, today.slice(0, 4) + '-01-01', today);
  const rows = await api.listReportOrders(from, to);
  assert.ok(rows.every((r) => !Object.hasOwn(r, 'customer') && !Object.hasOwn(r, 'address')));
});

test('comparação usa intervalo adjacente de mesma duração e clientes por identificador', () => {
  assert.deepEqual(precedingRange('2024-03-01', '2024-03-03'), ['2024-02-27', '2024-02-29']);
  const order = { created_at:'2024-03-01T03:00:00Z', fulfillment:'retirada', source:'site',
    status:'confirmado', quoted_total_cents:1000, items:[] };
  const sales = salesMetrics([
    { ...order, customer_id:'a' }, { ...order, customer_id:'a' },
    { ...order, customer_id:'b' }, { ...order, customer_id:'b', status:'cancelado' },
    order, order,
  ]);
  assert.equal(sales.repeatCustomers, 1);
});

test('imagens do catálogo aceitam caminhos locais de imagens suportadas', () => {
  assert.equal(catalogImage('img/catalogo/rose.webp'), 'img/catalogo/rose.webp');
  for (const input of ['https://example.invalid/rose.png', 'img/../rose.png', 'img/logo.svg', 'img/test.webp?q=1']) {
    assert.equal(catalogImage(input), null);
  }
});
