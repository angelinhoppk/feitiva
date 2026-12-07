-- Ações da agenda (painel). security invoker: o RLS de clara.* vale, só usuários do painel enxergam.
create function clara.confirmar_pedido(p_pedido uuid, p_inicio timestamptz, p_fim timestamptz)
returns jsonb
language plpgsql security invoker set search_path = clara, pg_temp as $$
declare
  v_pedido pedidos;
  v_paciente pacientes;
  v_consulta uuid;
begin
  select * into v_pedido from pedidos where id = p_pedido for update;
  if not found then
    return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado');
  end if;
  if v_pedido.status = 'confirmado' then
    return jsonb_build_object('ok', false, 'motivo', 'ja_confirmado');
  end if;
  if v_pedido.status <> 'aberto' then
    return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado');
  end if;
  select * into v_paciente from pacientes where id = v_pedido.paciente_id;

  begin
    insert into consultas (paciente_id, pedido_id, procedimento, inicio, fim, status, whatsapp_enviado_em)
    values (v_pedido.paciente_id, v_pedido.id, v_pedido.tratamento, p_inicio, p_fim, 'confirmado', now())
    returning id into v_consulta;
  exception when exclusion_violation then
    return jsonb_build_object('ok', false, 'motivo', 'conflito');
  end;
  update pedidos set status = 'confirmado' where id = v_pedido.id;

  return jsonb_build_object('ok', true, 'consulta_id', v_consulta,
    'telefone', v_paciente.telefone, 'nome', v_paciente.nome);
end $$;

create function clara.remarcar_consulta(p_consulta uuid, p_inicio timestamptz, p_fim timestamptz)
returns jsonb
language plpgsql security invoker set search_path = clara, pg_temp as $$
declare
  v_antiga consultas;
  v_nova uuid;
begin
  select * into v_antiga from consultas where id = p_consulta for update;
  if not found then
    return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado');
  end if;
  if v_antiga.status = 'finalizado' then
    return jsonb_build_object('ok', false, 'motivo', 'invalido');
  end if;

  begin
    -- faltou continua faltou (conta nos relatórios)
    update consultas set status = 'cancelado' where id = v_antiga.id and status not in ('cancelado', 'faltou');
    insert into consultas (paciente_id, pedido_id, procedimento, dente, inicio, fim, status, remarcada_de)
    values (v_antiga.paciente_id, v_antiga.pedido_id, v_antiga.procedimento, v_antiga.dente, p_inicio, p_fim, 'agendado', v_antiga.id)
    returning id into v_nova;
  exception when exclusion_violation then
    return jsonb_build_object('ok', false, 'motivo', 'conflito');
  end;

  return jsonb_build_object('ok', true, 'consulta_id', v_nova);
end $$;

revoke execute on function clara.confirmar_pedido(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function clara.confirmar_pedido(uuid, timestamptz, timestamptz) to authenticated;
revoke execute on function clara.remarcar_consulta(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function clara.remarcar_consulta(uuid, timestamptz, timestamptz) to authenticated;
