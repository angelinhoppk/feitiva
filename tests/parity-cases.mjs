// Gera casos com o resultado do JS para o teste de paridade no banco (supabase/tests/30_parity.sql).
import { calcPrice, simulateDiscount, breakEven } from '../lib/pricing.js';
const cases = [
  { ingredientCost: 100, pctFees: 0.05, margin: 0.25 },
  { ingredientCost: 40, packagingCost: 6, laborHours: 1.5, laborHourCost: 20, overheadMonthly: 1500, unitsMonthly: 100, fixedFees: 2, pctFees: 0.05, margin: 0.3 },
  { ingredientCost: 1.005 },
  { ingredientCost: 0.01, margin: 0.5 },
  { pctFees: 0.05, margin: 0.25 },
  { ingredientCost: 33.3333333, packagingCost: 7, laborHours: 2.5, laborHourCost: 25, overheadMonthly: 1500, unitsMonthly: 120, pctFees: 0.0499, margin: 0.35 },
  { ingredientCost: 12.345678, laborHours: 0.333333, laborHourCost: 31.5, overheadMonthly: 999.99, unitsMonthly: 7, fixedFees: 0.99, pctFees: 0.12, margin: 0.4 },
  { ingredientCost: 999999, pctFees: 0.01, margin: 0.01 },
];
const out = cases.map((input) => {
  const r = calcPrice(input);
  const d = simulateDiscount({ price: r.price, discount: 0.15, totalCost: r.totalCost, pctFees: input.pctFees ?? 0 });
  const be = breakEven({ price: r.price, variableCost: r.variableCost, pctFees: input.pctFees ?? 0, overheadMonthly: input.overheadMonthly ?? 0 });
  return { input, price: r.price, totalCost: r.totalCost, variableCost: r.variableCost, profit: r.profit,
           discounted: d.finalPrice, discountedProfit: d.profit, breakEven: be.units };
});
process.stdout.write(JSON.stringify(out));
