-- Rosé Nail Studio - SAMPLE service menu v2 (identity-v2 section 3). Apply after seed.sql. Idempotent; every row is_sample = true.
-- Archives the older generic sample services (they stay for the sample appointments that reference them) and installs the
-- Mãos / Pés / Alongamentos / Nail art ladder with illustrative prices and durations.

insert into rn_service_categories (id, name, sort) values
  (md5('rn-seed:menu:cat:1')::uuid, 'Mãos', 1), (md5('rn-seed:menu:cat:2')::uuid, 'Pés', 2), (md5('rn-seed:menu:cat:3')::uuid, 'Alongamentos', 3)
on conflict (name) do update set sort = excluded.sort;
update rn_service_categories set sort = 4 where name = 'Nail art';

update rn_services set archived_at = coalesce(archived_at, now())
 where is_sample and id not in (select md5('rn-seed:menu:svc:' || n)::uuid from generate_series(1, 16) n)
   and id in (select md5('rn-seed:svc:' || n)::uuid from generate_series(1, 12) n);

drop table if exists pg_temp.rn_menu;
create temp table rn_menu as select * from (values
  -- (n, category, name, includes, minutes, buffer_after, cents, from?, professionals)
  (1,  'Mãos', 'Esmaltação express', 'Lixar e esmaltar, sem cutilagem.', 30, 5, 3500, false, '{1,2,3}'::int[]),
  (2,  'Mãos', 'Manicure clássica', 'Lixamento, cutilagem e esmaltação.', 45, 5, 5000, false, '{1,2,3}'),
  (3,  'Mãos', 'Manicure completa', 'Clássica com esfoliação e hidratação das mãos.', 60, 5, 7500, false, '{1,2,3}'),
  (4,  'Mãos', 'Esmaltação em gel', 'Preparo, cutilagem e gel com cabine LED.', 75, 5, 11000, false, '{1,2,3}'),
  (5,  'Mãos', 'Blindagem', 'Banho de gel sobre a unha natural e esmaltação em gel.', 90, 5, 14000, true, '{1,2,3}'),
  (6,  'Pés', 'Pedicure express', 'Lixar e esmaltar.', 30, 5, 4000, false, '{1,2,3}'),
  (7,  'Pés', 'Pedicure clássica', 'Lixamento, cutilagem e esmaltação.', 50, 10, 6000, false, '{1,2,3}'),
  (8,  'Pés', 'Spa dos pés', 'Clássica com escalda-pés, esfoliação e hidratação.', 75, 10, 9500, false, '{1,2,3}'),
  (9,  'Pés', 'Esmaltação em gel nos pés', 'Preparo e gel.', 70, 10, 10000, false, '{1,2,3}'),
  (10, 'Alongamentos', 'Alongamento em fibra de vidro', 'Aplicação, formato e esmaltação em gel. Valor final combinado no atendimento.', 150, 10, 22000, true, '{1,2}'),
  (11, 'Alongamentos', 'Alongamento em gel (molde F1)', 'Aplicação, formato e esmaltação em gel. Valor final combinado no atendimento.', 120, 10, 19000, true, '{1}'),
  (12, 'Alongamentos', 'Manutenção (até 21 dias)', 'Reposição, nivelamento e esmaltação. Valor final combinado no atendimento.', 90, 10, 14000, true, '{1,2}'),
  (13, 'Alongamentos', 'Remoção de gel ou alongamento', 'Remoção segura e hidratação.', 40, 5, 5000, false, '{1,2,3}'),
  (14, 'Nail art', 'Francesinha', 'Ponta clássica ou colorida.', 20, 0, 2500, false, '{2,3}'),
  (15, 'Nail art', 'Nail art simples (até 2 unhas)', 'Traços, pontos e meia-lua.', 15, 0, 2000, false, '{2,3}'),
  (16, 'Nail art', 'Nail art completa (10 unhas)', 'Desenho combinado na hora. Valor final combinado no atendimento.', 45, 0, 7000, true, '{2,3}')
) t(n, cat, name, includes, dur, ba, cents, from_price, pros);

insert into rn_services (id, category_id, name, description, duration_min, buffer_before_min, buffer_after_min, price_cents, price_is_from, sort, is_sample)
select md5('rn-seed:menu:svc:' || n)::uuid, (select id from rn_service_categories where name = cat), name, includes, dur, 0, ba, cents, from_price, 100 + n, true from rn_menu
on conflict (id) do update set category_id = excluded.category_id, name = excluded.name, description = excluded.description, duration_min = excluded.duration_min,
  buffer_after_min = excluded.buffer_after_min, price_cents = excluded.price_cents, price_is_from = excluded.price_is_from, sort = excluded.sort,
  archived_at = null, is_sample = true;

delete from rn_professional_services where service_id in (select md5('rn-seed:menu:svc:' || n)::uuid from rn_menu);
insert into rn_professional_services (professional_id, service_id)
select md5('rn-seed:pro:' || p)::uuid, md5('rn-seed:menu:svc:' || n)::uuid from rn_menu, unnest(pros) p;

drop table if exists pg_temp.rn_menu;
