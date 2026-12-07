-- Único caminho do site público para criar pedidos (chamado pela Edge Function com service_role).
create function clara.criar_pedido(
  p_nome text, p_cpf text, p_email text, p_telefone text, p_tratamento text,
  p_dia date, p_periodo text, p_chave uuid, p_ip_hash text, p_consentimento jsonb,
  p_agora timestamptz default now()
) returns jsonb
language plpgsql security definer set search_path = clara, pg_temp as $$
declare
  v_cpf text := regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g');
  v_tel text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
  v_paciente uuid;
  v_pedido uuid;
  v_soma int;
  v_dv int;
begin
  select id into v_pedido from pedidos where chave_idempotencia = p_chave;
  if found then
    return jsonb_build_object('ok', true, 'pedido_id', v_pedido);
  end if;

  -- validação (mesmas regras de src/lib/validacao.ts; tratamentos = TRATAMENTOS de FormAgendamento.tsx)
  if length(v_tel) in (12, 13) and v_tel like '55%' then
    v_tel := substr(v_tel, 3);
  end if;
  if coalesce(btrim(p_nome), '') = '' or length(p_nome) > 120 or length(p_email) > 254
     or coalesce(p_tratamento, '') not in ('Avaliação', 'Limpeza', 'Clareamento', 'Implante', 'Alinhadores', 'Canal')
     or pg_column_size(p_consentimento) > 2000
     or coalesce(p_periodo, '') not in ('manha', 'tarde', 'noite')
     or coalesce(p_email, '') !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     or v_tel !~ '^[1-9][0-9]9?[0-9]{8}$'
     or v_cpf !~ '^[0-9]{11}$' or v_cpf ~ '^(.)\1{10}$'
     or p_dia is null or p_chave is null
     or coalesce(btrim(p_consentimento->>'versao'), '') = '' then
    return jsonb_build_object('ok', false, 'motivo', 'dados_invalidos');
  end if;
  foreach v_dv in array array[9, 10] loop
    v_soma := 0;
    for i in 1..v_dv loop
      v_soma := v_soma + substr(v_cpf, i, 1)::int * (v_dv + 2 - i);
    end loop;
    if (v_soma * 10) % 11 % 10 <> substr(v_cpf, v_dv + 1, 1)::int then
      return jsonb_build_object('ok', false, 'motivo', 'dados_invalidos');
    end if;
  end loop;
  v_tel := '55' || v_tel;

  if p_dia < (p_agora at time zone 'America/Sao_Paulo')::date
     or extract(dow from p_dia) = 0
     or exists (select 1 from feriados where dia = p_dia) then
    return jsonb_build_object('ok', false, 'motivo', 'dia_bloqueado');
  end if;

  if exists (select 1 from pedidos pe join pacientes pa on pa.id = pe.paciente_id
             where pa.cpf = v_cpf and pe.status = 'aberto') then
    return jsonb_build_object('ok', false, 'motivo', 'pedido_aberto');
  end if;
  -- serializa pedidos do mesmo telefone/ip para os limites não serem furados em paralelo
  perform pg_advisory_xact_lock(hashtext('tel:' || v_tel));
  perform pg_advisory_xact_lock(hashtext('ip:' || coalesce(p_ip_hash, '')));
  if (select count(*) from pedidos pe join pacientes pa on pa.id = pe.paciente_id
      where pa.telefone = v_tel and pe.criado_em > now() - interval '1 hour') >= 3 then
    return jsonb_build_object('ok', false, 'motivo', 'limite_telefone');
  end if;
  if (select count(*) from pedidos
      where ip_hash = p_ip_hash and criado_em > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('ok', false, 'motivo', 'limite_ip');
  end if;

  insert into pacientes (nome, cpf, email, telefone, origem)
  values (btrim(p_nome), v_cpf, p_email, v_tel, 'Site')
  on conflict (cpf) do update set email = coalesce(pacientes.email, excluded.email),
    telefone = coalesce(pacientes.telefone, excluded.telefone)
  returning id into v_paciente;

  begin
    insert into pedidos (paciente_id, tratamento, dia, periodo, chave_idempotencia, ip_hash)
    values (v_paciente, p_tratamento, p_dia, p_periodo, p_chave, p_ip_hash)
    returning id into v_pedido;
  exception when unique_violation then
    -- corrida: mesma chave ou outro pedido aberto criado em paralelo
    select id into v_pedido from pedidos where chave_idempotencia = p_chave;
    if found then
      return jsonb_build_object('ok', true, 'pedido_id', v_pedido);
    end if;
    return jsonb_build_object('ok', false, 'motivo', 'pedido_aberto');
  end;

  insert into consentimentos (paciente_id, versao, escolhas)
  values (v_paciente, p_consentimento->>'versao', p_consentimento);

  return jsonb_build_object('ok', true, 'pedido_id', v_pedido);
end $$;

revoke execute on function clara.criar_pedido(text, text, text, text, text, date, text, uuid, text, jsonb, timestamptz)
  from public, anon, authenticated;
grant execute on function clara.criar_pedido(text, text, text, text, text, date, text, uuid, text, jsonb, timestamptz)
  to service_role;
