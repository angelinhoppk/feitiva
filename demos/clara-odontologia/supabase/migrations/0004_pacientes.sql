-- Busca de pacientes (painel). security invoker: o RLS de clara.* vale.
create extension if not exists unaccent with schema extensions;

create function clara.buscar_pacientes(termo text)
returns setof clara.pacientes
language sql security invoker stable set search_path = clara, public, extensions, pg_temp as $$
  select * from clara.pacientes p
  where unaccent(lower(p.nome)) ilike unaccent(lower('%' || termo || '%'))
     or (regexp_replace(termo, '\D', '', 'g') <> ''
         and (p.cpf like '%' || regexp_replace(termo, '\D', '', 'g') || '%'
              or regexp_replace(coalesce(p.telefone, ''), '\D', '', 'g') like '%' || regexp_replace(termo, '\D', '', 'g') || '%'))
  order by p.nome
  limit 50
$$;

revoke execute on function clara.buscar_pacientes(text) from public, anon;
grant execute on function clara.buscar_pacientes(text) to authenticated;
