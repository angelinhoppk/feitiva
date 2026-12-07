-- SÓ PARA A DEMO DE VENDAS (dados fictícios). Abre o painel da Clara sem login:
-- anon passa a ler/escrever as tabelas de dados do schema clara e a usar as ações do painel.
-- Não rode isso num projeto com dados reais de pacientes.
-- usuarios_painel continua fechado; criar_pedido e resetar_demo continuam só para service_role.
grant select, insert, update, delete on
  clara.pacientes, clara.pedidos, clara.consultas, clara.dentes,
  clara.orcamento_itens, clara.pagamentos, clara.consentimentos to anon;
grant select on clara.feriados to anon;

do $$
declare t text;
begin
  foreach t in array array['pacientes','pedidos','consultas','dentes','orcamento_itens','pagamentos','consentimentos'] loop
    execute format('create policy demo_aberta on clara.%I for all to anon using (true) with check (true)', t);
  end loop;
end $$;
create policy demo_aberta on clara.feriados for select to anon using (true);

grant execute on function clara.confirmar_pedido(uuid, timestamptz, timestamptz) to anon;
grant execute on function clara.remarcar_consulta(uuid, timestamptz, timestamptz) to anon;
grant execute on function clara.buscar_pacientes(text) to anon;
