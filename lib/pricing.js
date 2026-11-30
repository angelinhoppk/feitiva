// Maison Rosé — calculadora de custo e preço (módulo puro, sem DOM e sem rede).
// A mesma fórmula existe no banco (public.calc_price), que é quem grava simulações.
// Dinheiro: cálculo em número decimal e arredondamento ao centavo (meio para cima) só no fim.

/** Unidades aceitas. Converter só dentro da mesma dimensão. */
export const UNITS = {
  g: { dim: 'massa', toBase: 1 },
  kg: { dim: 'massa', toBase: 1000 },
  ml: { dim: 'volume', toBase: 1 },
  l: { dim: 'volume', toBase: 1000 },
  un: { dim: 'unidade', toBase: 1 },
};

export class PricingError extends Error {}

const fail = (msg) => { throw new PricingError(msg); };
const num = (v, name) => {
  const n = Number(v);
  if (!Number.isFinite(n)) fail(`${name}: valor inválido`);
  if (n < 0) fail(`${name}: não pode ser negativo`);
  return n;
};

/** Converte quantidade entre unidades da mesma dimensão (ex.: 1 kg → 1000 g). */
export function convert(qty, from, to) {
  const a = UNITS[from], b = UNITS[to];
  if (!a || !b) fail(`unidade desconhecida: ${!a ? from : to}`);
  if (a.dim !== b.dim) fail(`não dá para converter ${from} (${a.dim}) em ${to} (${b.dim})`);
  return (num(qty, 'quantidade') * a.toBase) / b.toBase;
}

/** Arredonda ao centavo, meio para cima, evitando erro de ponto flutuante (1.005 → 1.01). */
export function roundMoney(v) {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

/** Custo por unidade-base (g, ml ou un) a partir de uma compra: 2 kg por R$ 30 → R$ 0,015/g. */
export function unitCost({ purchaseQty, purchaseUnit, purchaseCost }) {
  const base = convert(purchaseQty, purchaseUnit, Object.keys(UNITS).find((k) => UNITS[k].dim === UNITS[purchaseUnit].dim && UNITS[k].toBase === 1));
  if (base === 0) fail('quantidade comprada precisa ser maior que zero');
  return num(purchaseCost, 'custo da compra') / base;
}

/**
 * Custo dos ingredientes por unidade produzida.
 * As quantidades da ficha técnica são LÍQUIDAS (o que fica no produto). A perda (lossPct, 0–<1)
 * é aplicada uma única vez, no total da receita: bruto = líquido / (1 - perda). Não há perda por item,
 * para não contar duas vezes.
 */
export function recipeCost({ items, yieldUnits, lossPct = 0 }) {
  const y = num(yieldUnits, 'rendimento');
  if (y === 0) fail('rendimento precisa ser maior que zero');
  const loss = num(lossPct, 'perda');
  if (loss >= 1) fail('perda precisa ser menor que 100%');
  let net = 0;
  for (const it of items) {
    const base = Object.keys(UNITS).find((k) => UNITS[k].dim === UNITS[it.unit]?.dim && UNITS[k].toBase === 1);
    if (!base) fail(`unidade desconhecida: ${it.unit}`);
    net += convert(it.qty, it.unit, base) * num(it.costPerBaseUnit, 'custo do ingrediente');
  }
  return net / (1 - loss) / y;
}

/**
 * Preço para uma margem sobre a receita:
 *   preço = custo total / (1 - taxas percentuais - margem)
 * custo total por unidade = ingredientes + embalagem + mão de obra + rateio de despesas + taxas fixas.
 * Margem (sobre o preço) ≠ markup (sobre o custo); os dois são devolvidos.
 */
export function calcPrice(input) {
  const ingredients = num(input.ingredientCost ?? 0, 'custo dos ingredientes');
  const packaging = num(input.packagingCost ?? 0, 'embalagem');
  const laborHours = num(input.laborHours ?? 0, 'horas de trabalho');
  const laborRate = num(input.laborHourCost ?? 0, 'custo da hora');
  const overheadMonthly = num(input.overheadMonthly ?? 0, 'despesas do mês');
  const unitsMonthly = num(input.unitsMonthly ?? 0, 'produção do mês');
  const fixedFees = num(input.fixedFees ?? 0, 'taxas fixas');
  const pctFees = num(input.pctFees ?? 0, 'taxas percentuais');
  const margin = num(input.margin ?? 0, 'margem');
  if (overheadMonthly > 0 && unitsMonthly === 0) fail('produção do mês precisa ser maior que zero para ratear despesas');

  const labor = laborHours * laborRate;
  const overhead = unitsMonthly > 0 ? overheadMonthly / unitsMonthly : 0;
  const variable = ingredients + packaging + labor + fixedFees;
  const totalCost = variable + overhead;
  const denom = 1 - pctFees - margin;
  if (!(denom > 0)) fail('taxas + margem precisam somar menos de 100%');

  const price = roundMoney(totalCost / denom);
  const fees = price * pctFees;
  const profit = price - totalCost - fees;
  return {
    breakdown: {
      ingredients: roundMoney(ingredients), packaging: roundMoney(packaging), labor: roundMoney(labor),
      overhead: roundMoney(overhead), fixedFees: roundMoney(fixedFees),
    },
    totalCost: roundMoney(totalCost),
    variableCost: roundMoney(variable),
    price,
    pctFeesValue: roundMoney(fees),
    profit: roundMoney(profit),
    marginOnRevenue: price > 0 ? profit / price : 0, // margem real após arredondar
    markupOnCost: totalCost > 0 ? price / totalCost - 1 : 0,
  };
}

/** O que acontece com um preço e um desconto (0–<1), sem alterar o catálogo. */
export function simulateDiscount({ price, discount, totalCost, pctFees }) {
  const p = num(price, 'preço'), d = num(discount, 'desconto'), c = num(totalCost, 'custo'), t = num(pctFees ?? 0, 'taxas');
  if (d >= 1) fail('desconto precisa ser menor que 100%');
  const finalPrice = roundMoney(p * (1 - d));
  const profit = finalPrice - c - finalPrice * t;
  return { finalPrice, profit: roundMoney(profit), marginOnRevenue: finalPrice > 0 ? profit / finalPrice : 0 };
}

/** Quantas unidades por mês cobrem as despesas fixas (ponto de equilíbrio). */
export function breakEven({ price, variableCost, pctFees, overheadMonthly }) {
  const p = num(price, 'preço'), v = num(variableCost, 'custo variável'), t = num(pctFees ?? 0, 'taxas'), o = num(overheadMonthly, 'despesas do mês');
  const contribution = p * (1 - t) - v;
  if (!(contribution > 0)) return { units: null, contribution: roundMoney(contribution), reason: 'preço não cobre o custo variável' };
  return { units: Math.ceil(o / contribution), contribution: roundMoney(contribution) };
}
