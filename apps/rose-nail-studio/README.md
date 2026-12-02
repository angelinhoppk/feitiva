# Rosé Nail Studio (conceito) - plataforma Feitiva

Projeto conceito: todo serviço, preço, horário, equipe e agendamento é **dado de exemplo** (`is_sample = true`).
Stack: Vite (multi-page) + TypeScript vanilla + `@supabase/supabase-js` + Supabase (Postgres, Auth, RLS, RPC SQL).
Todas as regras de agenda vivem no banco (exclusion constraint + RPCs `security definer`).

## Banco local para desenvolvimento e testes

Caminho usado nesta máquina: **Postgres 16 puro + shim de Supabase** (`tests/db/shim.sql`).
O Docker daemon não pôde ser usado de forma confiável no ambiente de build (sandbox sem daemon persistente /
imagens do Supabase CLI não puxáveis), então `supabase start` não foi executado. O shim emula `auth.users`,
`auth.uid()` (lê `request.jwt.claims`), os papéis `anon` / `authenticated` / `service_role`, o esqueleto
`storage.*` e os default privileges do Supabase; `tests/db/dummy_catalog.sql` cria tabelas de outros demos
(`appointments`, `professionals`, `nc_orders`...) para provar que não há colisão.
Diferença conhecida: local é PG 16 (o projeto remoto é PG 17); nada nas migrations depende de recursos 17.
PostgREST/supabase-js com JWT real não rodam localmente: a matriz de RLS usa `SET ROLE` + `request.jwt.claims`,
que é exatamente o que o PostgREST faz por requisição.

```bash
# Postgres local com usuário postgres/postgres em 127.0.0.1:5432 (ou defina TEST_DATABASE_URL)
npm install
npm test          # vitest: tests/unit + tests/db (recria o banco rn_test a cada execução)
npm run build
```

## Migrations (`supabase/migrations`)
`0001_rn_core` esquema | `0002_rn_rls` RLS e grants | `0003_rn_booking_rpc` disponibilidade/reserva/token |
`0004_rn_admin_rpc` RPCs do painel | `0005_rn_reports` relatórios. Todas re-executáveis.
`supabase/rollback.sql` remove somente objetos `rn_*` e o bucket `rn-gallery`.
`.env.example` lista só nomes de variáveis. A service role key nunca vai para o frontend nem para o git.

## Papéis e permissões (aplicados no banco: RLS + RPC `security definer`)
| | anon (site público) | staff | owner |
|---|---|---|---|
| Catálogo, horários, galeria visível | só via `rn_public_*` | leitura | tudo |
| Disponibilidade / reservar / gerir por link | RPC `rn_get_availability`, `rn_create_booking`, `rn_*_by_token` | - | - |
| Agenda e clientes | nada | só da própria profissional (notas do cliente editáveis) | tudo |
| Agendar, remarcar, status, bloquear horário | - | só na própria agenda (bloqueio apenas `block`) | tudo (+ forçar fora do horário, reabrir) |
| Serviços, equipe, horários, estúdio, galeria | - | só leitura | tudo (RPCs `rn_upsert_service`, `rn_set_work_rules`...) |
| Financeiro e relatórios | - | negado (42501 / 0 linhas) | `rn_record_payment`, `rn_void_payment`, `rn_report` |
Escrita direta em `rn_appointments` e `rn_payments` não é concedida a ninguém (só via RPC, que mantém as regras).

## Regras de agenda (resumo)
Livre = (regras de trabalho ∩ horário do estúdio + `extra_work`) − pausas − bloqueios/folgas/feriados − agendamentos pendentes/confirmados.
Horários na grade do relógio local (múltiplos de `slot_step_min`). Confirmar rechecha tudo no servidor; a exclusion constraint
`rn_no_overlap` e um advisory lock por profissional garantem que só um de dois pedidos simultâneos vença (o outro recebe `slot_taken`
com alternativas). "Qualquer profissional": quem tem menos minutos pendentes+confirmados no dia, depois menor `sort`, depois id.
Tentativa repetida com a mesma `idempotency_key` devolve o mesmo agendamento e o mesmo token (guardado 24 h em `rn_idempotency_results`).
Limite de abuso: 5 tentativas/hora por telefone (hash) e 30/hora por serviço+dia; IP real exige captcha/Cloudflare no lançamento (D7).

## Métricas de `rn_report` (datas locais, inclusivas)
agendamentos = início dentro do período; cancelamentos = `canceled`; faltas = `no_show`; mais agendados = sem cancelados;
valor orçado concluído = soma do preço orçado dos `completed`; recebido = pagamentos − estornos não anulados por `received_on`.
Linhas de exemplo só entram enquanto `rn_studio.is_sample = true` (modo demonstração).

## Dados de exemplo
`supabase/seed.sql` (idempotente, tudo `is_sample`, galeria oculta até haver imagens) e `scripts/seed-users.mjs` (cria
owner@exemplo.test / equipe@exemplo.test com senhas vindas do ambiente; precisa da service role, só local/aprovado).
