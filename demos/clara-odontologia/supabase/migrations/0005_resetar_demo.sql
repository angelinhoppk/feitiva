-- Dados 100% fictícios da demo, sempre relativos ao "hoje" de São Paulo. CPFs gerados (dígitos válidos), sem pessoas reais.
-- Apaga e recria os dados de clara.* (não toca em usuarios_painel nem feriados). Rode antes de cada apresentação:
--   select clara.resetar_demo();
create function clara.resetar_demo(p_hoje date default (now() at time zone 'America/Sao_Paulo')::date)
returns void
language plpgsql security definer set search_path = clara, pg_temp as $$
declare
  -- dias úteis (sem domingo nem feriado): v_fut[1] = próximo depois de hoje; v_pas[1] = último antes de hoje
  v_fut date[] := array(select d::date from generate_series(p_hoje + 1, p_hoje + 60, interval '1 day') d
                        where extract(dow from d) <> 0 and d::date not in (select dia from feriados) order by d);
  v_pas date[] := array(select d::date from generate_series(p_hoje - 1, p_hoje - 90, interval '-1 day') d
                        where extract(dow from d) <> 0 and d::date not in (select dia from feriados) order by d desc);
  v_hoje_util boolean := extract(dow from p_hoje) <> 0 and p_hoje not in (select dia from feriados);
  -- nada no futuro: se p_hoje é hoje, o limite é agora; senão, o fim de p_hoje
  v_limite timestamptz := case when p_hoje = (now() at time zone 'America/Sao_Paulo')::date then now()
                               else ((p_hoje + 1)::timestamp at time zone 'America/Sao_Paulo') - interval '1 second' end;
  v_joao uuid;
begin
  delete from consentimentos where true;
  delete from pagamentos where true;
  delete from orcamento_itens where true;
  delete from dentes where true;
  delete from consultas where true;
  delete from pedidos where true;
  delete from pacientes where true;

  insert into pacientes (nome, cpf, email, telefone, nascimento, responsavel, alergias, alergias_detalhe, origem) values
    ('João Pedro Lima',   '26284480172', 'joao.lima@exemplo.com.br',      '5511900000001', '1992-03-12', null,             'sim',           'penicilina', 'Indicação'),
    ('Beatriz Souza',     '36666243404', 'beatriz.souza@exemplo.com.br',  '5511900000002', '1988-07-21', null,             'nao',           null,         'Instagram'),
    ('Helena Martins',    '46048006772', 'camila.martins@exemplo.com.br', '5511900000003', '2018-05-20', 'Camila Martins', 'nao',           null,         'Indicação'),
    ('Rafael Costa',      '56420869013', 'rafael.costa@exemplo.com.br',   '5511900000004', '1995-11-02', null,             'nao',           null,         'Google'),
    ('Mariana Alves',     '66802622327', 'mariana.alves@exemplo.com.br',  '5511900000005', '1990-01-30', null,             'nao_informado', null,         'Site'),
    ('Lucas Ferreira',    '76284485697', 'lucas.ferreira@exemplo.com.br', '5511900000006', '1983-09-14', null,             'nao',           null,         'Google'),
    ('Gabriela Pires',    '86666248929', 'gabriela.pires@exemplo.com.br', '5511900000007', '1999-04-08', null,             'nao',           null,         'Instagram'),
    ('Thiago Barros',     '96048001240', 'thiago.barros@exemplo.com.br',  '5511900000008', '1986-12-25', null,             'nao_informado', null,         'Site'),
    ('Carlos Eduardo',    '16420864526', 'carlos.eduardo@exemplo.com.br', '5511900000009', '1972-06-17', null,             'nao',           null,         'Indicação'),
    ('Patrícia Gomes',    '26802627868', 'patricia.gomes@exemplo.com.br', '5511900000010', '1991-02-03', null,             'nao',           null,         'Instagram'),
    ('Fernanda Dias',     '36284480180', 'fernanda.dias@exemplo.com.br',  '5511900000011', '1979-08-29', null,             'nao',           null,         'Google'),
    ('Ana Paula Rocha',   '46666243412', 'ana.rocha@exemplo.com.br',      '5511900000012', null,         null,             'nao_informado', null,         'Site'),
    ('Diego Nunes',       '56048006780', 'diego.nunes@exemplo.com.br',    '5511900000013', null,         null,             'nao_informado', null,         'Site'),
    ('Sofia Mendes',      '66420869021', 'sofia.mendes@exemplo.com.br',   '5511900000014', null,         null,             'nao_informado', null,         'Site');
  select id into v_joao from pacientes where nome = 'João Pedro Lima';

  -- Pedidos do site abertos nos 3 próximos dias úteis (com o consentimento de cada um)
  insert into pedidos (paciente_id, tratamento, dia, periodo, chave_idempotencia, criado_em)
  select p.id, v.tratamento, v.dia, v.periodo, gen_random_uuid(),
         least(((p_hoje + v.quando) at time zone 'America/Sao_Paulo'), v_limite)
  from (values
    ('Ana Paula Rocha', 'Avaliação',   v_fut[1], 'manha', interval '-3 hours -48 minutes'),
    ('Diego Nunes',     'Clareamento', v_fut[2], 'tarde', interval '-2 hours -20 minutes'),
    ('Sofia Mendes',    'Alinhadores', v_fut[3], 'noite', interval '7 hours 5 minutes')
  ) v(nome, tratamento, dia, periodo, quando)
  join pacientes p on p.nome = v.nome;

  insert into consentimentos (paciente_id, versao, escolhas, criado_em)
  select paciente_id, 'form-2026-12-06',
         '{"versao":"form-2026-12-06","texto":"Concordo com o uso dos meus dados para agendar (ver Política de Privacidade)"}'::jsonb, criado_em
  from pedidos;

  -- Histórico (finalizadas), longe da carga dos últimos dias
  insert into consultas (paciente_id, procedimento, dente, inicio, fim, status)
  select p.id, v.proc, v.dente, (v.dia + v.hora) at time zone 'America/Sao_Paulo',
         (v.dia + v.hora + interval '1 hour') at time zone 'America/Sao_Paulo', 'finalizado'
  from (values
    ('João Pedro Lima', 'Restauração',      46,        v_pas[45], time '09:00'),
    ('João Pedro Lima', 'Restauração',      24,        v_pas[25], time '09:00'),
    ('João Pedro Lima', 'Canal · sessão 1', 36,        v_pas[12], time '09:00'),
    ('Mariana Alves',   'Limpeza',          null::int, v_pas[35], time '15:00'),
    ('Carlos Eduardo',  'Implante',         null,      v_pas[28], time '10:00'),
    ('Patrícia Gomes',  'Alinhadores',      null,      v_pas[22], time '16:00'),
    ('Fernanda Dias',   'Limpeza',          null,      v_pas[40], time '11:00')
  ) v(nome, proc, dente, dia, hora)
  join pacientes p on p.nome = v.nome;

  -- Hoje (se a clínica abre): a lista do desenho
  if v_hoje_util then
    insert into consultas (paciente_id, procedimento, dente, inicio, fim, status)
    select p.id, v.proc, v.dente, (p_hoje + v.ini) at time zone 'America/Sao_Paulo',
           (p_hoje + v.fim) at time zone 'America/Sao_Paulo', v.status
    from (values
      ('Mariana Alves',   'Limpeza',                       null::int, time '08:30', time '09:00', 'cancelado'),
      ('João Pedro Lima', 'Canal · sessão 2',              36,        time '09:00', time '10:00', 'atendimento'),
      ('Beatriz Souza',   'Avaliação · primeira consulta', null,      time '10:00', time '11:00', 'aguardando'),
      ('Rafael Costa',    'Clareamento · sessão 1',        null,      time '11:00', time '12:00', 'confirmado'),
      ('Helena Martins',  'Prevenção',                     null,      time '14:00', time '15:00', 'confirmado'),
      ('Lucas Ferreira',  'Implante · avaliação',          null,      time '15:30', time '16:30', 'agendado'),
      ('Gabriela Pires',  'Alinhadores · manutenção',      null,      time '16:30', time '17:30', 'agendado'),
      ('Thiago Barros',   'Restauração',                   14,        time '18:00', time '19:00', 'agendado')
    ) v(nome, proc, dente, ini, fim, status)
    join pacientes p on p.nome = v.nome;
  end if;

  -- Restauração do dente 14 do João (8º dia útil à frente)
  insert into consultas (paciente_id, procedimento, dente, inicio, fim, status)
  values (v_joao, 'Restauração', 14, (v_fut[8] + time '09:00') at time zone 'America/Sao_Paulo',
          (v_fut[8] + time '10:00') at time zone 'America/Sao_Paulo', 'agendado');

  -- Carga da agenda: 5 dias úteis para trás (finalizadas) e 20 para frente (sem o dia do João).
  -- No futuro só pacientes 0..6, para Carlos, Patrícia e Fernanda aparecerem como retorno pendente.
  with dias(d, futuro) as (
    select d, false from unnest(v_pas[1:5]) d
    union all select d, true from unnest(v_fut[1:20]) d where d <> v_fut[8]),
  slots(n, ini, fim) as (values
    (1, time '08:30', time '09:00'), (2, time '09:00', time '10:00'), (3, time '10:00', time '11:00'),
    (4, time '11:00', time '12:00'), (5, time '14:00', time '15:00'), (6, time '15:30', time '16:30'),
    (7, time '16:30', time '17:30'), (8, time '18:00', time '19:00')),
  pool(i, nome, proc) as (values
    (0, 'Mariana Alves', 'Limpeza'), (1, 'Beatriz Souza', 'Avaliação'), (2, 'Rafael Costa', 'Clareamento'),
    (3, 'Helena Martins', 'Prevenção'), (4, 'Lucas Ferreira', 'Implante · avaliação'),
    (5, 'Gabriela Pires', 'Alinhadores · manutenção'), (6, 'Thiago Barros', 'Restauração'),
    (7, 'Carlos Eduardo', 'Revisão do implante'), (8, 'Patrícia Gomes', 'Manutenção dos alinhadores'),
    (9, 'Fernanda Dias', 'Limpeza'))
  insert into consultas (paciente_id, procedimento, inicio, fim, status)
  select p.id, pool.proc, (dias.d + s.ini) at time zone 'America/Sao_Paulo', (dias.d + s.fim) at time zone 'America/Sao_Paulo',
    case when not dias.futuro then 'finalizado'
         when dias.d - p_hoje <= 7 and (dias.d - p_hoje + s.n) % 5 < 3 then 'confirmado'
         when (dias.d - p_hoje + s.n) % 5 = 0 then 'confirmado'
         else 'agendado' end
  from dias
  join slots s on s.n <= 2 + ((dias.d - p_hoje + 100) * 5) % 7
  join pool on pool.i = ((dias.d - p_hoje + 100) * 3 + s.n) % (case when dias.futuro then 7 else 10 end)
  join pacientes p on p.nome = pool.nome;

  -- Dentes do João (Ficha)
  insert into dentes (paciente_id, numero, estado, nota) values
    (v_joao, 16, 'existente', 'Restauração antiga, anterior ao primeiro atendimento.'),
    (v_joao, 26, 'existente', 'Restauração antiga, anterior ao primeiro atendimento.'),
    (v_joao, 36, 'planejado', 'Tratamento de canal · sessão 2 de 3. Depois: coroa (no orçamento, aprovada).'),
    (v_joao, 14, 'planejado', 'Restauração em resina, face oclusal. Agendada para ' || to_char(v_fut[8], 'DD/MM') || '.'),
    (v_joao, 46, 'realizado', 'Restauração concluída em ' || to_char(v_pas[45], 'MM/YYYY') || ' pela Dra. Clara.'),
    (v_joao, 24, 'realizado', 'Restauração concluída em ' || to_char(v_pas[25], 'MM/YYYY') || '.'),
    (v_joao, 38, 'ausente',   'Dente extraído antes do primeiro atendimento.'),
    (v_joao, 48, 'ausente',   'Dente extraído antes do primeiro atendimento.');

  -- Orçamento do João: aprovado + realizado = R$ 2.150,00
  insert into orcamento_itens (paciente_id, descricao, dente, valor_centavos, situacao) values
    (v_joao, 'Canal',       36,   80000, 'aprovado'),
    (v_joao, 'Coroa',       36,   90000, 'aprovado'),
    (v_joao, 'Restauração', 14,   25000, 'aprovado'),
    (v_joao, 'Restauração', 46,   20000, 'realizado'),
    (v_joao, 'Clareamento', null, 60000, 'recusado');

  -- Pagamentos: João pagou R$ 900; demais, os últimos dias e (se a clínica abre) o movimento de hoje (R$ 1.240)
  insert into pagamentos (paciente_id, valor_centavos, forma, pago_em)
  select p.id, v.valor, v.forma, least((v.dia + v.hora) at time zone 'America/Sao_Paulo', v_limite)
  from (values
    ('João Pedro Lima', 50000, 'pix',      v_pas[45], time '10:00'),
    ('João Pedro Lima', 40000, 'cartao',   v_pas[12], time '10:00'),
    ('Carlos Eduardo',  35000, 'pix',      v_pas[5],  time '11:30'),
    ('Lucas Ferreira',  20000, 'pix',      v_pas[4],  time '16:00'),
    ('Patrícia Gomes',  28000, 'cartao',   v_pas[3],  time '17:00'),
    ('Gabriela Pires',  32000, 'cartao',   v_pas[3],  time '17:40'),
    ('Fernanda Dias',   15000, 'dinheiro', v_pas[2],  time '12:15'),
    ('Thiago Barros',   18000, 'pix',      v_pas[2],  time '19:00'),
    ('Mariana Alves',   12000, 'dinheiro', v_pas[1],  time '15:30')
  ) v(nome, valor, forma, dia, hora)
  join pacientes p on p.nome = v.nome;

  if v_hoje_util then
    insert into pagamentos (paciente_id, valor_centavos, forma, pago_em)
    select p.id, v.valor, v.forma, least((p_hoje + v.hora) at time zone 'America/Sao_Paulo', v_limite)
    from (values
      ('Rafael Costa',   70000, 'pix',      time '08:20'),
      ('Helena Martins', 30000, 'cartao',   time '09:10'),
      ('Beatriz Souza',  24000, 'dinheiro', time '09:45')
    ) v(nome, valor, forma, hora)
    join pacientes p on p.nome = v.nome;
  end if;
end $$;

revoke execute on function clara.resetar_demo(date) from public, anon, authenticated;
grant execute on function clara.resetar_demo(date) to service_role;
