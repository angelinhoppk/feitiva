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
