export function validateCostSettings({
  overhead_monthly_cents, labor_hour_cents, units_monthly, fixed_fee_cents, pct_fees, default_margin,
}) {
  const amounts = [overhead_monthly_cents, labor_hour_cents, fixed_fee_cents];
  if (!amounts.every((value) => Number.isInteger(value) && value >= 0 && value <= 2147483647)) {
    throw new Error('Informe valores em reais não negativos, com até duas casas decimais e no máximo R$ 21.474.836,47.');
  }
  if (!Number.isInteger(units_monthly) || units_monthly < 1 || units_monthly > 1e9) {
    throw new Error('Informe uma produção mensal inteira entre 1 e 1.000.000.000 unidades.');
  }
  if (![pct_fees, default_margin].every((value) => Number.isFinite(value) && value >= 0) || pct_fees + default_margin >= 1) {
    throw new Error('Informe taxas e margem não negativas que somem menos de 100%.');
  }
  return { overhead_monthly_cents, labor_hour_cents, units_monthly, fixed_fee_cents, pct_fees, default_margin };
}
