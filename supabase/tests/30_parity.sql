-- Paridade JS × SQL: :cases vem de `node tests/parity-cases.mjs` (resultado do lib/pricing.js).
\set ON_ERROR_STOP on
do $$
declare c jsonb; r jsonb; d jsonb; be int; n int := 0; f numeric;
begin
  for c in select * from jsonb_array_elements(current_setting('mr.cases')::jsonb) loop
    r := public.calc_price(c->'input');
    f := public.json_num(c->'input', 'pctFees');
    d := public.discount_result((r->>'price')::numeric, 0.15, (r->>'totalCost')::numeric, f);
    be := public.break_even_units((r->>'price')::numeric, (r->>'variableCost')::numeric, f, public.json_num(c->'input', 'overheadMonthly'));
    if (r->>'price')::numeric <> (c->>'price')::numeric or (r->>'totalCost')::numeric <> (c->>'totalCost')::numeric
       or (r->>'variableCost')::numeric <> (c->>'variableCost')::numeric or (r->>'profit')::numeric <> (c->>'profit')::numeric
       or (d->>'price')::numeric <> (c->>'discounted')::numeric or (d->>'profit')::numeric <> (c->>'discountedProfit')::numeric
       or be is distinct from (c->>'breakEven')::int then
      raise exception 'FALHOU paridade: % → SQL % / desc % / eq %', c, r, d, be;
    end if;
    n := n + 1;
  end loop;
  raise notice 'ok - paridade JS × SQL em % casos (preço, custos, lucro, desconto, equilíbrio)', n;
end $$;
