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

## Painel (T11-T13) e execução local sem Supabase remoto

- Telas (`/painel/`, rotas por hash em `/painel/app/#/...`): Visão geral, Agenda (dia/semana/lista mobile, filtros, detalhe com ações rápidas, novo agendamento com conflito, remarcar, bloquear), Clientes, Serviços, Profissionais e horários, Galeria e conteúdo, Financeiro, Relatórios.
- Papéis: a dona vê tudo; a equipe vê Visão geral, Agenda e Clientes (só os próprios) e Serviços somente leitura. O menu esconde o resto, mas quem impede de verdade é o banco (RLS + RPCs com `42501`); a interface trata `42501` com mensagem amigável.
- Status "Chegou" (`arrived`, migration `0006_rn_arrived.sql`): pendente/confirmado -> chegou (a partir de 2 h antes) -> concluído, cancelado ou confirmado (desfaz check-in errado). Nunca vai para "não compareceu". Continua ocupando o horário da profissional.
- Desfazer (toast de 8 s): disponível ao marcar chegada e, para a dona, após concluir/faltou/cancelar um atendimento que estava confirmado; volta para "confirmado".
- Stack local (`scripts/local-stack.mjs`): Postgres local (migrations + seed) + PostgREST real (binário do GitHub, `POSTGREST_BIN`, padrão `/opt/pgrst/postgrest`) + shim mínimo de auth e storage na porta 54321. O PostgREST valida JWT HS256 assinado com um segredo local descartável (claims `role` + `sub`), então a RLS roda de verdade. Usuários locais: `owner@exemplo.test` / `equipe@exemplo.test` (senhas de teste no script, só locais). O shim de storage não aplica as policies do Supabase: só confere dono via `rn_is_owner()`, tipo e 5 MB.
- E2E do painel: `npm run e2e:painel` (usa o Chrome do sistema; defina `CHROME_PATH` se necessário). Screenshots em `test-results/screenshots/painel-*`.

## Site público, agendamento e e2e (T8-T10)
Páginas: início, serviços, galeria (lightbox por teclado + créditos das fotos), estúdio e contato (WhatsApp com mensagem pronta), dúvidas e políticas
(placeholders `[A DEFINIR PELA DONA]`), privacidade, `agendar/` (serviço + adicionais, profissional ou "Qualquer profissional", data/horário, dados, revisão,
confirmação) e `agendamento/#t=TOKEN` (ver, remarcar, cancelar; o token fica no fragmento da URL). Identidade v2: `src/styles/tokens.css`, `base.css`, `public.css`;
fontes Fraunces + Instrument Sans autohospedadas em `public/fonts` (licença OFL ao lado). Fotos: `public/img/pNN-{480,800,1200}.webp` (ImageMagick a partir de
/home/claude/imgdl), créditos em `src/lib/photos.ts` e na página da galeria.
- `supabase/seed_menu.sql` (depois de `seed.sql`): cardápio de exemplo Mãos/Pés/Alongamentos/Nail art; arquiva os serviços genéricos antigos.
- Adicionais (spray secante etc.) são só preço, em `src/lib/menu.ts`: a RPC reserva um serviço; os adicionais vão na observação do agendamento e não mudam o tempo reservado.
- SEO: título, descrição, canonical, OG por página; tudo `noindex` até `VITE_INDEXABLE=true` (origem do canonical: `VITE_SITE_ORIGIN`, padrão https://feitiva.com.br); `robots.txt` e `sitemap.xml` para `/apps/rose-nail-studio/`; `agendamento/` e `painel/` sempre noindex. Sem JSON-LD (dados não verificados).

### E2E público (PostgREST real, RLS real)
1. Postgres local em 127.0.0.1:5432 (postgres/postgres). 2. Binário do PostgREST (github.com/PostgREST/PostgREST/releases, testado com v12.2.3, linux-static-x64) em
`POSTGREST_BIN` (padrão `/home/claude/tools/rnrest/rnrest`). 3. Chrome: Playwright baixa o Chromium de cdn.playwright.dev (pode estar bloqueado); usa-se `CHROME_BIN` ou `/usr/bin/google-chrome`.
```bash
npm run e2e:public     # recria o banco rn_e2e (shim + migrations + seeds), builda para dist-e2e-public, sobe PostgREST (:3001, prefixo /rest/v1) e o app (:4174)
```
Segredos locais descartáveis (JWT HS256 de teste) em `scripts/e2e-env.mjs`; nada disso vai para o bundle além da anon key local. Capturas em `test-results/screenshots/`.
