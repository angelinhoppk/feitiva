import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoAdapter } from '../admin/data/demo.js';
import { csvCell } from '../admin/finance.js';

const current = () => new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'});
const day = (date,n) => new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10);
const key = () => crypto.randomUUID();

test('contas não afetam o caixa até o pagamento; ajuste, reembolso e estorno são auditáveis', async () => {
  const api = createDemoAdapter(), today = current();
  await assert.rejects(api.financeOverview(today,today),/sessão/i);
  await api.signIn();
  const run = (op,payload,id=key()) => api.financeCommand(op,payload,id);
  const overview = () => api.financeOverview(today,today);
  const categoryId = (await overview()).categories.find((c) => c.name==='Contas e serviços').id;
  await run('opening',{ date:today,amountCents:10000,direction:'receivable',note:'Saldo de teste' });
  await run('expense',{ description:'Despesa parcelada',date:today,due:today,categoryId,amountCents:901,installments:2 });
  let report = await overview();
  assert.equal(report.totals.payable,901);
  assert.equal(report.cash.ending_balance,10000);
  const account = report.obligations[0];
  const payment = { obligationId:account.id,date:today,amountCents:200,method:'pix',note:'Parcial' }, retry = key();
  const { transactionId } = await run('payment',payment,retry);
  assert.deepEqual(await run('payment',payment,retry),{ transactionId });
  report = await overview();
  assert.equal(report.cash.ending_balance,9800);
  assert.equal(report.obligations.find((o) => o.id===account.id).status,'partial');
  await run('due',{ obligationId:account.id,date:today,due:day(today,10),note:'Prazo negociado' });
  await run('discount',{ obligationId:account.id,date:today,amountCents:50,note:'Desconto' });
  const refund = { transactionId,date:today,amountCents:100,method:'pix',note:'Devolução parcial' };
  const { transactionId: refunded } = await run('refund',refund);
  await assert.rejects(run('refund',{ ...refund,amountCents:101 }),/excede/);
  assert.equal((await overview()).cash.ending_balance,9900);
  await run('reversal',{ transactionId:refunded,date:today,note:'Lançamento incorreto' });
  assert.equal((await overview()).cash.ending_balance,9800);
  assert.equal((await api.financeHistory(account.id)).adjustments.length,2);
});

test('confirmação e compras geram contas únicas no demo e mantêm os custos históricos', async () => {
  const api = createDemoAdapter(), today = current();
  await api.signIn();
  const finance = () => api.financeOverview(today,today);
  const [product] = (await api.listProducts()).filter((p) => p.slug==='framboesa-real');
  const [capacity] = (await api.listCapacity(day(today,20),day(today,30))).filter((c) => c.capacity_units>0);
  const { code } = await api.createOrder({ idempotencyKey:key(),name:'Cliente fictício',phone:'11955550101',
    date:capacity.day,fulfillment:'retirada',quotedTotalCents:15000,items:[{ productId:product.id,qty:1 }] });
  const order = (await api.listOrders()).find((o) => o.public_code===code);
  assert.equal((await finance()).totals.receivable,0);
  await api.setOrderStatus(order.id,'confirmado');
  const profit = (await finance()).profit[0];
  assert.ok(profit.ingredients_cents>0);
  const [ingredient] = await api.listIngredients();
  await api.saveIngredient({ ...ingredient,purchase_cost_cents:ingredient.purchase_cost_cents+1000 });
  assert.deepEqual((await finance()).profit[0],profit);
  const inventory = (op,p,id=key()) => api.inventoryCommand(op,p,id);
  const { id:supplierId } = await inventory('supplier',{ name:'Fornecedor de teste',active:true,leadDays:1,ingredients:[] });
  const { id:purchase } = await inventory('purchase',{ supplierId,date:today,freightCents:0,expensesCents:0,discountCents:0,
    items:[{ ingredientId:ingredient.id,quantity:2,unit:ingredient.purchase_unit,unitCents:1000 }] });
  const retry = key();
  await inventory('order_purchase',{ id:purchase },retry);
  await inventory('order_purchase',{ id:purchase },retry);
  const [p] = await api.listPurchases();
  await inventory('receive',{ id:purchase,date:today,items:[{ itemId:p.items[0].id,quantity:1,unit:ingredient.purchase_unit,batchCode:'TESTE' }] });
  await inventory('cancel_purchase',{ id:purchase });
  assert.equal((await finance()).totals.payable,1000);
  assert.equal((await finance()).cash.ending_balance,0);
  await api.setOrderStatus(order.id,'cancelado');
  assert.equal((await finance()).totals.receivable,0);
});

test('fechar e reabrir um período é auditável; recorrências são únicas por mês', async () => {
  const api = createDemoAdapter(), today = current(), previous = day(today.slice(0,7)+'-01',-1).slice(0,7)+'-01';
  await api.signIn();
  const run = (op,payload) => api.financeCommand(op,payload,key());
  const overview = () => api.financeOverview(previous,today);
  const categoryId = (await overview()).categories.find((c) => c.name==='Contas e serviços').id;
  await run('opening',{ date:previous,amountCents:0,direction:'receivable',note:'Saldo inicial' });
  const close = { month:previous,direction:'receivable',reconciledCents:0,note:'Conciliação' };
  await assert.rejects(run('close',{ ...close,reconciledCents:1 }),/difere/);
  await run('close',close);
  const cash = { date:previous,amountCents:150,method:'pix',direction:'payable',categoryId,note:'Movimento de teste' };
  await assert.rejects(run('manual',cash),/fechado/);
  await run('reopen',{ month:previous,note:'Registrar correção' });
  await run('manual',cash);
  const month = today.slice(0,7)+'-01';
  const { id } = await run('recurring',{ description:'Conta recorrente',categoryId,amountCents:500,month,dueDay:30,active:true });
  assert.deepEqual(await run('generate',{id,month}),await run('generate',{id,month}));
  const report = await overview();
  assert.deepEqual(report.periods.map((e) => e.kind),['reopen','close']);
  assert.equal(report.periods[1].snapshot.reconciledCents,0);
  assert.equal(report.totals.payable,500);
});

test('CSV neutraliza fórmulas, protege aspas e conserva números confiáveis', () => {
  assert.equal(csvCell('  =1+1'),'"\'  =1+1"');
  assert.equal(csvCell('\t@SUM(A:A)'),'"\'\t@SUM(A:A)"');
  assert.equal(csvCell('Nome "A"; B'),'"Nome ""A""; B"');
  assert.equal(csvCell(-10.5),'"-10,5"');
});
