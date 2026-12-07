create extension if not exists btree_gist with schema extensions;
create schema clara;

create table clara.usuarios_painel (
  user_id uuid primary key references auth.users
);

create table clara.pacientes (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  cpf char(11) unique not null,
  email text,
  telefone text,
  nascimento date,
  responsavel text,
  alergias text not null default 'nao_informado' check (alergias in ('sim','nao','nao_informado')),
  alergias_detalhe text,
  origem text,
  criado_em timestamptz not null default now()
);

create table clara.pedidos (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references clara.pacientes,
  tratamento text not null,
  dia date not null,
  periodo text not null check (periodo in ('manha','tarde','noite')),
  status text not null default 'aberto' check (status in ('aberto','confirmado','recusado')),
  chave_idempotencia uuid unique not null,
  ip_hash text,
  criado_em timestamptz not null default now()
);
create unique index pedidos_um_aberto_por_paciente on clara.pedidos (paciente_id) where status = 'aberto';

create table clara.consultas (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references clara.pacientes,
  pedido_id uuid references clara.pedidos,
  procedimento text not null,
  dente smallint,
  inicio timestamptz not null,
  fim timestamptz not null,
  status text not null default 'agendado' check (status in ('agendado','confirmado','aguardando','atendimento','finalizado','faltou','cancelado')),
  whatsapp_enviado_em timestamptz,
  remarcada_de uuid references clara.consultas,
  exclude using gist (tstzrange(inicio, fim) with &&) where (status not in ('cancelado','faltou'))
);

create table clara.dentes (
  paciente_id uuid not null references clara.pacientes,
  numero smallint not null check (numero / 10 between 1 and 4 and numero % 10 between 1 and 8),
  estado text not null check (estado in ('existente','planejado','realizado','ausente')),
  nota text,
  primary key (paciente_id, numero)
);

create table clara.orcamento_itens (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references clara.pacientes,
  descricao text not null,
  dente smallint,
  valor_centavos int not null,
  situacao text not null default 'pendente' check (situacao in ('aprovado','recusado','realizado','pendente'))
);

create table clara.pagamentos (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references clara.pacientes,
  valor_centavos int not null,
  forma text not null check (forma in ('pix','cartao','dinheiro')),
  pago_em timestamptz not null default now()
);

create table clara.consentimentos (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid references clara.pacientes,
  versao text not null,
  escolhas jsonb not null,
  criado_em timestamptz not null default now()
);

create table clara.feriados (
  dia date primary key,
  nome text not null
);
insert into clara.feriados (dia, nome) values
  ('2026-01-01', 'Confraternização Universal'),
  ('2026-02-16', 'Carnaval'),
  ('2026-02-17', 'Carnaval'),
  ('2026-04-03', 'Sexta-feira Santa'),
  ('2026-04-21', 'Tiradentes'),
  ('2026-05-01', 'Dia do Trabalho'),
  ('2026-06-04', 'Corpus Christi'),
  ('2026-09-07', 'Independência do Brasil'),
  ('2026-10-12', 'Nossa Senhora Aparecida'),
  ('2026-11-02', 'Finados'),
  ('2026-11-15', 'Proclamação da República'),
  ('2026-11-20', 'Consciência Negra'),
  ('2026-12-25', 'Natal'),
  ('2027-01-01', 'Confraternização Universal'),
  ('2027-02-08', 'Carnaval'),
  ('2027-02-09', 'Carnaval'),
  ('2027-03-26', 'Sexta-feira Santa'),
  ('2027-04-21', 'Tiradentes'),
  ('2027-05-01', 'Dia do Trabalho'),
  ('2027-05-27', 'Corpus Christi'),
  ('2027-09-07', 'Independência do Brasil'),
  ('2027-10-12', 'Nossa Senhora Aparecida'),
  ('2027-11-02', 'Finados'),
  ('2027-11-15', 'Proclamação da República'),
  ('2027-11-20', 'Consciência Negra'),
  ('2027-12-25', 'Natal');

-- Acesso: anon nada; authenticated só se estiver em usuarios_painel.
grant usage on schema clara to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema clara to authenticated;
grant all on all tables in schema clara to service_role;

alter table clara.usuarios_painel enable row level security;
create policy proprio_registro on clara.usuarios_painel
  for select to authenticated using (user_id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['pacientes','pedidos','consultas','dentes','orcamento_itens','pagamentos','consentimentos','feriados'] loop
    execute format('alter table clara.%I enable row level security', t);
    execute format(
      'create policy painel on clara.%I for all to authenticated
         using (auth.uid() in (select user_id from clara.usuarios_painel))
         with check (auth.uid() in (select user_id from clara.usuarios_painel))', t);
  end loop;
end $$;
