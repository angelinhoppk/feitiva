// node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { convert, calcPrice, simulateDiscount, breakEven, recipeCost, unitCost, roundMoney, PricingError } from '../lib/pricing.js';

test('obrigatório: custo 100, taxa 5%, margem 25% → preço 142,86', () => {
  const r = calcPrice({ ingredientCost: 100, pctFees: 0.05, margin: 0.25 });
  assert.equal(r.price, 142.86);
  assert.equal(r.totalCost, 100);
  // margem e markup são coisas diferentes
  assert.ok(Math.abs(r.marginOnRevenue - 0.25) < 0.0001);
  assert.ok(Math.abs(r.markupOnCost - 0.4286) < 0.0001);
});

test('obrigatório: rejeita taxa + margem ≥ 100%', () => {
  assert.throws(() => calcPrice({ ingredientCost: 100, pctFees: 0.3, margin: 0.7 }), PricingError);
  assert.throws(() => calcPrice({ ingredientCost: 100, pctFees: 0.5, margin: 0.6 }), PricingError);
});

test('obrigatório: converte 1 kg em 1000 g (e só dentro da dimensão)', () => {
  assert.equal(convert(1, 'kg', 'g'), 1000);
  assert.equal(convert(1.5, 'l', 'ml'), 1500);
  assert.equal(convert(250, 'g', 'kg'), 0.25);
  assert.throws(() => convert(1, 'kg', 'ml'), PricingError);
  assert.throws(() => convert(1, 'un', 'g'), PricingError);
});

test('obrigatório: simula aumento de preço e desconto sem alterar a entrada', () => {
  const catalog = Object.freeze({ price: 142.86, totalCost: 100, pctFees: 0.05 });
  const up = simulateDiscount({ ...catalog, price: catalog.price * 1.1, discount: 0 });
  const off = simulateDiscount({ ...catalog, discount: 0.1 });
  assert.equal(up.finalPrice, 157.15);
  assert.equal(off.finalPrice, 128.57);
  assert.ok(off.marginOnRevenue < 0.25 && off.marginOnRevenue > 0);
  assert.deepEqual(catalog, { price: 142.86, totalCost: 100, pctFees: 0.05 });
});

test('valores negativos e inválidos são recusados', () => {
  assert.throws(() => calcPrice({ ingredientCost: -1 }), PricingError);
  assert.throws(() => calcPrice({ ingredientCost: 'x' }), PricingError);
  assert.throws(() => convert(-5, 'g', 'kg'), PricingError);
  assert.throws(() => calcPrice({ ingredientCost: 10, overheadMonthly: 500, unitsMonthly: 0 }), PricingError);
});

test('custo completo: ingredientes + embalagem + mão de obra + rateio + taxa fixa', () => {
  const r = calcPrice({ ingredientCost: 40, packagingCost: 6, laborHours: 1.5, laborHourCost: 20, overheadMonthly: 1500, unitsMonthly: 100, fixedFees: 2, pctFees: 0.05, margin: 0.3 });
  // 40 + 6 + 30 + 15 + 2 = 93 → 93 / 0.65 = 143.0769 → 143.08
  assert.equal(r.totalCost, 93);
  assert.equal(r.variableCost, 78);
  assert.equal(r.price, 143.08);
  assert.deepEqual(r.breakdown, { ingredients: 40, packaging: 6, labor: 30, overhead: 15, fixedFees: 2 });
});

test('ficha técnica: perda aplicada uma única vez, sobre o total', () => {
  // 500 g de farinha a R$ 0,01/g + 2 un de ovo a R$ 1 = 7; perda 10% → 7/0.9 = 7.777…; rende 1
  const c = recipeCost({ items: [{ qty: 0.5, unit: 'kg', purchaseUnit: 'kg', costPerBaseUnit: 0.01 }, { qty: 2, unit: 'un', purchaseUnit: 'un', costPerBaseUnit: 1 }], yieldUnits: 1, lossPct: 0.1 });
  assert.ok(Math.abs(c - 7 / 0.9) < 1e-9);
  assert.throws(() => recipeCost({ items: [], yieldUnits: 0 }), PricingError);
  assert.throws(() => recipeCost({ items: [], yieldUnits: 1, lossPct: 1 }), PricingError);
});

test('custo por unidade-base a partir da compra', () => {
  assert.equal(unitCost({ purchaseQty: 2, purchaseUnit: 'kg', purchaseCost: 30 }), 0.015);
  assert.equal(unitCost({ purchaseQty: 1, purchaseUnit: 'l', purchaseCost: 8 }), 0.008);
  assert.equal(unitCost({ purchaseQty: 12, purchaseUnit: 'un', purchaseCost: 18 }), 1.5);
  assert.throws(() => unitCost({ purchaseQty: 0, purchaseUnit: 'kg', purchaseCost: 30 }), PricingError);
});

test('ponto de equilíbrio', () => {
  const be = breakEven({ price: 143.08, variableCost: 78, pctFees: 0.05, overheadMonthly: 1500 });
  // contribuição = 143.08*0.95 - 78 = 57.926 → ceil(1500/57.926) = 26
  assert.equal(be.units, 26);
  assert.equal(breakEven({ price: 50, variableCost: 60, pctFees: 0, overheadMonthly: 100 }).units, null);
});

test('arredondamento de dinheiro consistente', () => {
  assert.equal(roundMoney(1.005), 1.01);
  assert.equal(roundMoney(142.857142), 142.86);
  assert.equal(roundMoney(0.1 + 0.2), 0.3);
});

// ---- FEI-002-B (P0-2) ----
test('ficha: unidade da ficha precisa ser da mesma dimensão da compra', () => {
  assert.throws(() => recipeCost({ items: [{ qty: 100, unit: 'ml', purchaseUnit: 'kg', costPerBaseUnit: 0.006 }], yieldUnits: 1 }), /ficha em ml/);
  assert.throws(() => recipeCost({ items: [{ qty: 2, unit: 'un', purchaseUnit: 'g', costPerBaseUnit: 1 }], yieldUnits: 1 }), PricingError);
  assert.throws(() => recipeCost({ items: [{ qty: 2, unit: 'g', costPerBaseUnit: 1 }], yieldUnits: 1 }), /unidade desconhecida/);
});

test('NaN, Infinity, vazio, texto e limites são recusados', () => {
  for (const bad of [NaN, Infinity, -Infinity, '', '10', true, {}, 1e9 + 1]) {
    assert.throws(() => calcPrice({ ingredientCost: bad }), PricingError, String(bad));
  }
  assert.throws(() => convert(NaN, 'g', 'kg'), PricingError);
  assert.equal(calcPrice({ ingredientCost: null }).price, 0); // ausente/nulo = 0, igual ao banco
});

test('taxas >= 100% também nas simulações auxiliares', () => {
  assert.throws(() => calcPrice({ ingredientCost: 10, pctFees: 1 }), PricingError);
  assert.throws(() => simulateDiscount({ price: 100, discount: 0.1, totalCost: 50, pctFees: 1 }), PricingError);
  assert.throws(() => simulateDiscount({ price: 100, discount: 1, totalCost: 50, pctFees: 0 }), PricingError);
  assert.throws(() => breakEven({ price: 100, variableCost: 10, pctFees: 1.2, overheadMonthly: 100 }), PricingError);
});

test('custo zero e arredondamentos de borda', () => {
  const z = calcPrice({ pctFees: 0.05, margin: 0.25 });
  assert.equal(z.price, 0); assert.equal(z.marginOnRevenue, 0); assert.equal(z.markupOnCost, 0);
  assert.equal(calcPrice({ ingredientCost: 0.01, margin: 0.5 }).price, 0.02);
  assert.equal(calcPrice({ ingredientCost: 1.005 }).price, 1.01);
  assert.equal(simulateDiscount({ price: 0.05, discount: 0.5, totalCost: 0, pctFees: 0 }).finalPrice, 0.03);
});
