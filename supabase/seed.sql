-- Maison Rosé — dados DEMONSTRATIVOS (fictícios). Nenhum dado real de cliente.
-- Preços publicados = preços de referência que já estão no site público.

insert into public.products (slug, name, description, image_path, serves, capacity_units, published, published_price_cents, published_at, sort) values
  ('rose-de-framboesa', 'Rosé de Framboesa', 'Mousse de framboesa, chantilly e pão de ló de amêndoas. O bolo assinatura da casa.', 'img/hero-960.webp', '10 a 12 fatias', 2, true, 12990, now(), 0),
  ('framboesa-real', 'Framboesa Real', 'Massa de baunilha, creme de framboesa e frutas frescas.', 'img/framboesa-real-34.webp', '10 fatias', 1, true, 8990, now(), 1),
  ('red-velvet-da-casa', 'Red Velvet da Casa', 'Massa red velvet com cream cheese suave.', 'img/red-velvet-34.webp', '12 fatias', 1, true, 10990, now(), 2),
  ('rose-chantilly', 'Rosé Chantilly', 'Pão de ló leve, chantilly de rosas e morangos.', 'img/rose-chantilly-34.webp', '10 fatias', 1, true, 9990, now(), 3),
  ('morango-e-baunilha', 'Morango & Baunilha', 'Clássico de baunilha com morangos frescos.', 'img/morango-baunilha-34.webp', '10 fatias', 1, true, 9490, now(), 4),
  ('mirtilo-nevado', 'Mirtilo Nevado', 'Massa de limão siciliano, creme de mirtilo e merengue.', 'img/mirtilo-nevado-34.webp', '12 fatias', 1, true, 11990, now(), 5),
  ('bolo-teste-rascunho', 'Bolo em teste (rascunho)', 'Produto não publicado: não pode aparecer no site.', null, null, 1, false, null, null, 9);

insert into public.product_options (product_id, kind, label, extra_cents, capacity_extra, sort)
select p.id, o.kind, o.label, o.extra_cents, o.cap, o.sort
from public.products p
cross join (values ('tamanho', 'Tamanho padrão', 0, 0, 0), ('tamanho', 'Tamanho grande (+50%)', 4500, 1, 1), ('decoracao', 'Escrita no topo', 1000, 0, 2)) as o(kind, label, extra_cents, cap, sort)
where p.published;

insert into public.ingredients (name, purchase_qty, purchase_unit, purchase_cost_cents) values
  ('Farinha de trigo', 5, 'kg', 2990),
  ('Açúcar refinado', 5, 'kg', 2490),
  ('Ovos', 30, 'un', 2700),
  ('Manteiga sem sal', 500, 'g', 2290),
  ('Creme de leite fresco', 1, 'l', 2490),
  ('Framboesa congelada', 1, 'kg', 5990),
  ('Morango', 1, 'kg', 1990),
  ('Mirtilo', 500, 'g', 2490),
  ('Cream cheese', 1, 'kg', 4990),
  ('Farinha de amêndoas', 1, 'kg', 8990),
  ('Leite integral', 1, 'l', 549);

-- fichas técnicas v1 (quantidades líquidas por bolo; perda única por receita)
with r as (
  insert into public.recipes (product_id, version, yield_units, loss_pct, packaging_cents, labor_minutes, notes)
  select id, 1, 1, case slug when 'rose-de-framboesa' then 0.08 else 0.05 end,
         case slug when 'rose-de-framboesa' then 900 else 700 end,
         case slug when 'rose-de-framboesa' then 150 else 90 end,
         'Ficha demonstrativa'
  from public.products where published
  returning id, product_id
)
insert into public.recipe_items (recipe_id, ingredient_id, qty, unit)
select r.id, i.id, x.qty, x.unit
from r
join public.products p on p.id = r.product_id
join (values
  ('rose-de-framboesa', 'Farinha de amêndoas', 150, 'g'), ('rose-de-framboesa', 'Ovos', 6, 'un'), ('rose-de-framboesa', 'Açúcar refinado', 250, 'g'),
  ('rose-de-framboesa', 'Creme de leite fresco', 600, 'ml'), ('rose-de-framboesa', 'Framboesa congelada', 0.5, 'kg'),
  ('framboesa-real', 'Farinha de trigo', 300, 'g'), ('framboesa-real', 'Ovos', 5, 'un'), ('framboesa-real', 'Açúcar refinado', 250, 'g'),
  ('framboesa-real', 'Manteiga sem sal', 150, 'g'), ('framboesa-real', 'Framboesa congelada', 300, 'g'),
  ('red-velvet-da-casa', 'Farinha de trigo', 350, 'g'), ('red-velvet-da-casa', 'Ovos', 4, 'un'), ('red-velvet-da-casa', 'Açúcar refinado', 300, 'g'),
  ('red-velvet-da-casa', 'Cream cheese', 400, 'g'), ('red-velvet-da-casa', 'Leite integral', 250, 'ml'),
  ('rose-chantilly', 'Farinha de trigo', 250, 'g'), ('rose-chantilly', 'Ovos', 6, 'un'), ('rose-chantilly', 'Açúcar refinado', 250, 'g'),
  ('rose-chantilly', 'Creme de leite fresco', 500, 'ml'), ('rose-chantilly', 'Morango', 300, 'g'),
  ('morango-e-baunilha', 'Farinha de trigo', 300, 'g'), ('morango-e-baunilha', 'Ovos', 5, 'un'), ('morango-e-baunilha', 'Açúcar refinado', 250, 'g'),
  ('morango-e-baunilha', 'Creme de leite fresco', 400, 'ml'), ('morango-e-baunilha', 'Morango', 500, 'g'),
  ('mirtilo-nevado', 'Farinha de trigo', 300, 'g'), ('mirtilo-nevado', 'Ovos', 6, 'un'), ('mirtilo-nevado', 'Açúcar refinado', 350, 'g'),
  ('mirtilo-nevado', 'Manteiga sem sal', 150, 'g'), ('mirtilo-nevado', 'Mirtilo', 300, 'g')
) as x(slug, ingredient, qty, unit) on x.slug = p.slug
join public.ingredients i on i.name = x.ingredient;

-- capacidade: próximos 60 dias, 6 unidades por dia; segundas fechadas (0)
insert into public.capacity_days (day, capacity_units)
select d::date, case when extract(isodow from d) = 1 then 0 else 6 end
from generate_series(current_date, current_date + 60, interval '1 day') d
on conflict (day) do nothing;

-- fator de produção por opção (R3 · A-03): tamanho grande usa 1,5× a ficha; escrita no topo não muda a receita
update public.product_options set production_factor = 1.5 where label like 'Tamanho grande%';
