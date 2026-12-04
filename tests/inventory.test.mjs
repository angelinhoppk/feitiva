import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoAdapter } from '../admin/data/demo.js';

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const offset = (day, n) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
const key = () => crypto.randomUUID();

test('compra, recebimentos, conversão, custo médio e correção no adaptador de demonstração', async () => {
  const api = createDemoAdapter(), date = today();
  await assert.rejects(api.inventoryOverview(), /sessão/i);
  await api.signIn();
  const run = (command, payload, request = key()) => api.inventoryCommand(command, payload, request);
  const ingredient = (await api.listIngredients()).find((i) => i.purchase_unit === 'kg');
  const { id: supplierId } = await run('supplier', { name: 'Fornecedor fictício', active: true, leadDays: 2, ingredients: [ingredient.id] });
  const item = { ingredientId: ingredient.id, quantity: 2, unit: 'kg', unitCents: 1000 };
  const purchase = { supplierId, date, freightCents: 101, expensesCents: 0, discountCents: 0, items: [item] };
  await assert.rejects(run('purchase', { ...purchase, items: [{ ...item, unit: 'l' }] }), /incompatível/);
  const { id } = await run('purchase', purchase);
  assert.equal((await api.inventoryOverview()).batches.length, 0);
  await run('order_purchase', { id });
  const [draft] = await api.listPurchases();
  const lot = { itemId: draft.items[0].id, quantity: 500, unit: 'g', batchCode: 'A', expires: offset(date, 10) };
  const receipt = { id, date, items: [lot] }, retry = key();
  assert.deepEqual(await run('receive', receipt, retry), await run('receive', receipt, retry));
  assert.equal((await api.listPurchases())[0].status, 'partial');
  await assert.rejects(run('receive', { ...receipt, items: [{ ...lot, quantity: 1500 }] }, retry), /já usada/);
  await run('receive', { ...receipt, items: [{ ...lot, batchCode: 'B', quantity: 1500 }] });
  const data = await api.inventoryOverview();
  const stock = data.stock.find((i) => i.id === ingredient.id);
  assert.equal(stock.physical, 2000);
  assert.equal(stock.valuation_cents, 2101);
  assert.equal(stock.valuation_cents / stock.physical, 1.0505);
  assert.equal((await api.listPurchases())[0].status, 'received');
  await run('remove', { batchId: data.batches[0].id, quantity: 10, unit: 'g', kind: 'waste', reason: 'Teste' });
  const [move] = await api.listInventoryMovements(null,ingredient.id);
  await run('reverse', { movementId: move.id, reason: 'Correção de teste' });
  assert.equal((await api.inventoryOverview()).stock.find((i) => i.id === ingredient.id).valuation_cents, 2101);
});

test('reserva FEFO em demonstração exige estoque válido e cancelamento não desfaz consumo', async () => {
  const api = createDemoAdapter(), date = today();
  await api.signIn();
  const run = (command, payload) => api.inventoryCommand(command, payload, key());
  await run('enable_orders', {});
  const product = (await api.listProducts()).find((p) => p.slug === 'framboesa-real');
  const [recipe] = await api.listRecipes(product.id);
  const [entry] = (await api.listCapacity(offset(date, 20), offset(date, 30))).filter((c) => c.capacity_units > 0);
  const order = async () => {
    const { code } = await api.createOrder({ idempotencyKey: key(), name: 'Cliente fictício', phone: '11955550101',
      date: entry.day, fulfillment: 'retirada', quotedTotalCents: 10000, items: [{ productId: product.id, qty: 1 }] });
    return (await api.listOrders()).find((o) => o.public_code === code);
  };
  const first = await order();
  await assert.rejects(api.setOrderStatus(first.id,'confirmado'), /insuficiente/);
  assert.equal((await api.listCapacity(entry.day,entry.day))[0].used_units,entry.used_units);
  for (const line of recipe.items) {
    const p = { ingredientId: line.ingredient_id, quantity: 10000, unit: line.unit, totalCents: 10000, reason: 'Saldo de teste' };
    await run('intake', { ...p, date: offset(date,-2), expires: offset(date,-1), batchCode: 'Vencido' });
    await run('intake', { ...p, date, expires: offset(date,40), batchCode: 'Primeiro' });
    await run('intake', { ...p, date, expires: offset(date,50), batchCode: 'Segunda opção' });
  }
  await api.setOrderStatus(first.id,'confirmado');
  assert.ok((await api.inventoryOverview()).batches.filter((b) => b.reserved_qty > 0).every((b) => b.batch_code === 'Primeiro'));
  await api.setOrderStatus(first.id,'cancelado');
  assert.ok((await api.inventoryOverview()).batches.every((b) => b.reserved_qty === 0));
  const second = await order();
  await api.setOrderStatus(second.id,'confirmado');
  await api.setOrderStatus(second.id,'em_producao');
  const before = await api.inventoryOverview();
  await api.setOrderStatus(second.id,'cancelado');
  assert.deepEqual((await api.inventoryOverview()).batches,before.batches);
  assert.ok(before.movements.some((m) => m.kind === 'consume' && m.reference_id === second.id && m.physical_delta < 0));
});
