# Clara Odontologia (demo Feitiva) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Site do paciente + painel de um dentista (agenda, ficha com odontograma, orçamento, financeiro simples) da clínica fictícia Clara Odontologia, com proteção contra agendamento duplicado/spam e cookies/LGPD completos.

**Architecture:** SPA React (rotas `/` site e `/painel/*`) sobre o projeto Supabase existente "angelinhoppk's Project" (o mesmo da demo Navalha), com tudo no schema `clara`, nunca no `public`. O site nunca fala direto com tabelas: ele chama a Edge Function `solicitar-agendamento`, que valida o Turnstile e repassa para a RPC `criar_pedido`, onde ficam os limites, a idempotência e a criação do paciente. O painel usa Supabase Auth (1 usuário) e RLS.

**Tech Stack:** React 18 (supabase-js com `db: { schema: 'clara' }`), + Vite + TypeScript, React Router, Supabase (Postgres 15, Auth, Edge Functions/Deno), Vitest + Testing Library, pgTAP (`supabase test db`), Cloudflare Turnstile.

**Spec:** `docs/2026-12-06-demo-clinica-odonto-design.md` + layout aprovado no canvas "Clara Odontologia — layout site e painel" (https://claude.ai/artifact/82tuKQKCDUDR419uTSXBMN).

## Global Constraints

- Cores exatas: fundo #F6F7F4, cartão #FFFFFF, texto #1B1C1E, secundário #52605D, borda #D6DEDA, ação #155B54, ativo #E3F1ED; status Agendado #285B84, Confirmado #246547, Aguardando #805500, Em atendimento #634A86, Cancelado #58615F; vermelho #A52D35 só para alerta/conflito; âmbar #E0891F só na marca Feitiva.
- Fontes: Fraunces (títulos do site), Inter (todo o resto).
- Status sempre com texto, nunca só cor. Odontograma: símbolo + cor (■ existente, ○ planejado, ✓ realizado, × ausente), numeração FDI.
- Fuso fixo `America/Sao_Paulo`; datas `dd/mm/aaaa` com dia da semana; moeda `R$ 1.240,00`.
- Dados 100% fictícios. Nenhum dado real em seed, vídeo ou demo.
- Fotos: Unsplash (guardar autor e link em `src/site/fotos.ts`).
- E-mail: qualquer provedor (não restringir a Gmail).
- Supabase: NÃO criar projeto novo (plano grátis). Usar "angelinhoppk's Project", schema `clara` exposto na API; não alterar nada da Navalha.
- O Auth é compartilhado com a Navalha: as RLS do schema `clara` liberam acesso só para os ids em `clara.usuarios_painel`, nunca para qualquer `authenticated`.
- Publicação: subdomínio `clara.feitiva.com.br` na Hostinger. Nada vai para produção sem autorização do Angelo.

## Review Focus

1. **Duplo clique / rede lenta no "Enviar pedido":** deve gerar um pedido só (Task 4 `idempotencia_mesma_chave_retorna_mesmo_pedido`; Task 6 `botao_trava_apos_clique`).
2. **CPF já com pedido em aberto, digitado com ou sem pontuação:** o segundo pedido é recusado com uma mensagem clara (Task 4 `cpf_formatado_diferente_conta_como_mesmo`).
3. **Duas abas confirmando o mesmo horário:** só uma confirma; a outra mostra o conflito em vermelho (Task 3 `exclusao_impede_sobreposicao`; Task 8 `confirmar_conflito_mostra_alerta`).
4. **Pedido feito às 23h50 de um sábado para "amanhã":** domingo é bloqueado; a data é calculada em SP, não em UTC (Task 2 `virada_utc_nao_muda_dia`).
5. **Visitante que recusa os cookies:** nenhum script de estatística ou marketing carrega, nem depois de navegar (Task 5 `recusa_nao_injeta_scripts`).

---

## File Structure

```
supabase/migrations/0001_schema.sql        tabelas, restrições, RLS
supabase/migrations/0002_criar_pedido.sql  RPC criar_pedido
supabase/functions/solicitar-agendamento/index.ts
supabase/tests/*.sql                        pgTAP
supabase/seed.sql                           dados fictícios
src/lib/validacao.ts   CPF, telefone, e-mail
src/lib/datas.ts       fuso, dias bloqueados, formatação
src/lib/consentimento.ts  estado dos cookies + carregador de scripts
src/lib/whatsapp.ts    montar link wa.me
src/site/*             Home, FormAgendamento, BannerCookies, Politicas
src/painel/*           Layout, Inicio, Agenda, Ficha, Odontograma, Orcamento, Financeiro, Relatorios
```

---

### Task 1: Projeto + validação de dados

**Files:** Create `package.json`, `vite.config.ts`, `src/lib/validacao.ts`, `src/lib/validacao.test.ts`

**Interfaces — Produces:**
- `limparCpf(s: string): string` (só dígitos)
- `cpfValido(s: string): boolean`
- `normalizarTelefone(s: string): string | null` → `"5511981234567"`, ou `null` se inválido
- `emailValido(s: string): boolean`

- [ ] **Step 1:** Criar o projeto (`npm create vite@latest . -- --template react-ts`), adicionar `vitest`, `@testing-library/react`, `jsdom`, `react-router-dom`, `@supabase/supabase-js`. Commit.
- [ ] **Step 2: Testes que falham**
```ts
expect(cpfValido('529.982.247-25')).toBe(true)
expect(cpfValido('52998224725')).toBe(true)
expect(cpfValido('111.111.111-11')).toBe(false)
expect(cpfValido('529.982.247-24')).toBe(false)
expect(limparCpf('529.982.247-25')).toBe('52998224725')
expect(normalizarTelefone('(11) 98123-4567')).toBe('5511981234567')
expect(normalizarTelefone('+55 11 98123 4567')).toBe('5511981234567')
expect(normalizarTelefone('1234')).toBeNull()
expect(emailValido('ana@outlook.com')).toBe(true)
expect(emailValido('ana@')).toBe(false)
```
- [ ] **Step 3:** `npx vitest run src/lib/validacao.test.ts` → FAIL.
- [ ] **Step 4:** Implementar (CPF: os 2 dígitos verificadores; rejeitar os 11 dígitos iguais).
- [ ] **Step 5:** Rodar → PASS. Commit `feat: validação de CPF, telefone e e-mail`.

### Task 2: Datas e regras de dia

**Files:** Create `src/lib/datas.ts`, `src/lib/datas.test.ts`

**Interfaces — Produces:**
- `hojeSP(agora?: Date): string` → `'2026-12-06'`
- `diaBloqueado(iso: string, agora?: Date): false | 'passado' | 'domingo' | 'feriado'`
- `formatarData(iso: string): string` → `'seg, 07/12/2026'`
- `formatarMoeda(centavos: number): string` → `'R$ 1.240,00'`
- `FERIADOS: Record<string, string>` (nacionais 2026–2027 + `'2026-12-25': 'Natal'`)

- [ ] **Step 1: Testes**
```ts
const agora = new Date('2026-12-06T02:50:00Z') // sáb 05/12 23:50 em SP
expect(hojeSP(agora)).toBe('2026-12-05')                         // virada_utc_nao_muda_dia
expect(diaBloqueado('2026-12-06', agora)).toBe('domingo')
expect(diaBloqueado('2026-12-04', agora)).toBe('passado')
expect(diaBloqueado('2026-12-25', agora)).toBe('feriado')
expect(diaBloqueado('2026-12-07', agora)).toBe(false)
expect(formatarData('2026-12-07')).toBe('seg, 07/12/2026')
expect(formatarMoeda(124000)).toBe('R$ 1.240,00')
```
- [ ] **Step 2:** Rodar → FAIL. **Step 3:** Implementar com `Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' })`. **Step 4:** PASS. **Step 5:** Commit.

### Task 3: Banco (schema, conflito de horário, RLS)

**Files:** Create `supabase/migrations/0001_schema.sql`, `supabase/tests/schema.test.sql`

**Interfaces — Produces (tabelas):**
- `pacientes(id uuid pk, nome text, cpf char(11) unique not null, email text, telefone text, nascimento date, responsavel text, alergias text check in ('sim','nao','nao_informado') default 'nao_informado', alergias_detalhe text, origem text, criado_em timestamptz)`
- `pedidos(id uuid pk, paciente_id fk, tratamento text, dia date, periodo text check in ('manha','tarde','noite'), status text check in ('aberto','confirmado','recusado') default 'aberto', chave_idempotencia uuid unique not null, ip_hash text, criado_em timestamptz)` + índice único parcial `(paciente_id) where status='aberto'`
- `consultas(id uuid pk, paciente_id fk, pedido_id fk null, procedimento text, dente smallint null, inicio timestamptz, fim timestamptz, status text check in ('agendado','confirmado','aguardando','atendimento','finalizado','faltou','cancelado'), whatsapp_enviado_em timestamptz null, remarcada_de uuid null references consultas)`; `EXCLUDE USING gist (tstzrange(inicio, fim) WITH &&) WHERE (status NOT IN ('cancelado','faltou'))` (extensão `btree_gist`)
- `dentes(paciente_id, numero smallint check FDI 11–48, estado text check in ('existente','planejado','realizado','ausente'), nota text, pk(paciente_id, numero))`
- `orcamento_itens(id, paciente_id, descricao, dente null, valor_centavos int, situacao text check in ('aprovado','recusado','realizado','pendente'))`
- `pagamentos(id, paciente_id, valor_centavos int, forma text check in ('pix','cartao','dinheiro'), pago_em timestamptz)`
- `consentimentos(id, paciente_id null, versao text, escolhas jsonb, criado_em)`
- Tudo em `create schema clara`. `clara.usuarios_painel(user_id uuid pk references auth.users)`. RLS ligado em todas; política: tudo permitido só se `auth.uid() in (select user_id from clara.usuarios_painel)`; `anon` sem nenhuma.

- [ ] **Step 1: Testes pgTAP**
  - `exclusao_impede_sobreposicao`: inserir 09:00–10:00 e 09:30–10:30, ambas `agendado` → a segunda dá `throws_ok` com SQLSTATE `23P01`.
  - Uma consulta `cancelado` no mesmo horário → `lives_ok`.
  - `anon_nao_le_pacientes`: `set role anon; select count(*) from pacientes` → 0 linhas / permission denied.
  - `outro_login_nao_le_clara`: usuário autenticado que NÃO está em `clara.usuarios_painel` (ex.: o da Navalha) → 0 linhas em `clara.pacientes`.
  - Dois pedidos `aberto` do mesmo paciente → o segundo dá `throws_ok 23505`.
- [ ] **Step 2:** `supabase test db` → FAIL. **Step 3:** Escrever a migração. **Step 4:** PASS. **Step 5:** Commit.

### Task 4: RPC `criar_pedido` + Edge Function (anti-spam)

**Files:** Create `supabase/migrations/0002_criar_pedido.sql`, `supabase/functions/solicitar-agendamento/index.ts`, `supabase/tests/criar_pedido.test.sql`, `supabase/functions/solicitar-agendamento/index.test.ts`

**Interfaces:**
- Consumes: tabelas da Task 3.
- Produces: `criar_pedido(p_nome text, p_cpf text, p_email text, p_telefone text, p_tratamento text, p_dia date, p_periodo text, p_chave uuid, p_ip_hash text, p_consentimento jsonb) returns jsonb` → `{ok:true, pedido_id}` ou `{ok:false, motivo:'pedido_aberto'|'limite_telefone'|'limite_ip'|'dia_bloqueado'|'dados_invalidos'}`. Roda como `security definer`, e só o `service_role` pode executar.
- Produces: `POST /functions/v1/solicitar-agendamento` com o body `{nome, cpf, email, telefone, tratamento, dia, periodo, chave, consentimento, turnstileToken, site_url /*isca*/}` → repassa o JSON da RPC; HTTP 400 em `captcha_invalido` ou quando a isca vem preenchida (resposta falsa `{ok:true}` para robô).

Regras na RPC: CPF limpo + validado em SQL; o paciente é feito por upsert no CPF; 1 pedido aberto por paciente; no máximo 3 pedidos/hora por telefone; no máximo 10/hora por `ip_hash`; dia não pode ser passado, domingo ou feriado (tabela `feriados`); a mesma `p_chave` devolve o mesmo `pedido_id` sem criar outro.

- [ ] **Step 1: Testes pgTAP**
  - `idempotencia_mesma_chave_retorna_mesmo_pedido`: duas chamadas com a mesma chave → o mesmo `pedido_id`, `count(*)=1`.
  - `cpf_formatado_diferente_conta_como_mesmo`: `'529.982.247-25'` e depois `'52998224725'` com outra chave → a segunda retorna `motivo='pedido_aberto'`.
  - 4º pedido na mesma hora com o mesmo telefone e CPFs diferentes → `limite_telefone`.
  - Dia `'2026-12-06'` (domingo) → `dia_bloqueado`.
  - Chamada como `anon` → permission denied.
- [ ] **Step 2: Teste Deno** (fetch do Turnstile mockado): token inválido → 400; isca preenchida → 200 `{ok:true}` e a RPC não é chamada; IP enviado como hash SHA-256 com salt (`IP_SALT`), nunca em claro.
- [ ] **Step 3:** Rodar → FAIL. **Step 4:** Implementar. **Step 5:** PASS. Commit.

### Task 5: Cookies e consentimento

**Files:** Create `src/lib/consentimento.ts`, `src/lib/consentimento.test.ts`, `src/site/BannerCookies.tsx`, `src/site/BannerCookies.test.tsx`

**Interfaces — Produces:**
- `type Escolhas = { necessarios: true; estatistica: boolean; marketing: boolean }`
- `VERSAO_COOKIES = '2026-12-06'`
- `lerConsentimento(): { versao: string; escolhas: Escolhas; em: string } | null` (localStorage `clara_consent`, com try/catch)
- `salvarConsentimento(e: Escolhas): void` (salva + `registrarScripts`)
- `registrarScript(categoria: 'estatistica'|'marketing', src: string): void` (só injeta se estiver permitido; fica na fila até o aceite)
- `abrirPreferencias(): void` (evento que o rodapé dispara)
- `<BannerCookies />`: botões **Aceitar todos**, **Recusar**, **Personalizar** (toggles por categoria, Necessários travado em ligado). Some quando já existe consentimento da versão atual e reaparece se a versão mudar.

- [ ] **Step 1: Testes**
  - `recusa_nao_injeta_scripts`: `registrarScript('estatistica','https://x/a.js')`; clicar em Recusar → `document.querySelectorAll('script[src="https://x/a.js"]').length === 0`, também depois de um novo `registrarScript`.
  - Aceitar todos → o script é injetado 1 vez (chamar duas vezes não duplica).
  - Versão antiga salva → o banner aparece.
  - Personalizar → ligar só Estatística → `lerConsentimento().escolhas` = `{necessarios:true, estatistica:true, marketing:false}`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** PASS. **Step 5:** Commit.

### Task 6: Site do paciente

**Files:** Create `src/site/Home.tsx`, `src/site/FormAgendamento.tsx`, `src/site/FormAgendamento.test.tsx`, `src/site/Politicas.tsx` (rotas `/privacidade` e `/cookies`), `src/site/fotos.ts`

**Interfaces:**
- Consumes: Task 1 (validação), Task 2 (`diaBloqueado`), Task 4 (endpoint), Task 5 (`<BannerCookies/>`, `abrirPreferencias`).
- `FormAgendamento` campos: Tratamento, Nome, CPF (máscara), E-mail, WhatsApp, Dia, Período, a caixa "Concordo com o uso dos meus dados para agendar (ver Política de Privacidade)" e a isca `site_url` escondida (`aria-hidden`, `tabIndex=-1`), mais o widget do Turnstile.

- [ ] **Step 1: Testes** (fetch mockado)
  - `botao_trava_apos_clique`: clicar duas vezes em "Enviar pedido de avaliação" → `fetch` chamado 1 vez; o botão fica `disabled` com o texto "Enviando…".
  - Retry depois de um erro de rede reusa a mesma `chave` (uuid gerado uma vez por formulário).
  - CPF inválido → a mensagem "CPF inválido" aparece no campo e não há fetch.
  - Sem marcar o consentimento → o botão fica desabilitado.
  - Domingo escolhido → "Não atendemos aos domingos".
  - Resposta `pedido_aberto` → "Você já tem um pedido aguardando confirmação. Vamos te chamar no WhatsApp."
  - Sucesso → "Pedido enviado! A clínica confirma o horário pelo WhatsApp."
- [ ] **Step 2:** FAIL. **Step 3:** Implementar o formulário e montar a Home igual ao artboard `Main` do canvas (fotos Unsplash nos lugares marcados; rodapé com os links "Política de Privacidade", "Cookies" e "Preferências de cookies"). **Step 4:** PASS. **Step 5:** Commit.

### Task 7: Painel: login, layout e Início

**Files:** Create `src/painel/Layout.tsx`, `src/painel/Login.tsx`, `src/painel/Inicio.tsx`, `src/painel/Inicio.test.tsx`, `src/lib/supabase.ts`

**Interfaces — Produces:** `<RotaProtegida>` (sem sessão → `/painel/login`); `useSalvamento(): { estado: 'ocioso'|'salvando'|'salvo'|'falhou', executar<T>(fn: () => Promise<T>): Promise<T> }`.

- [ ] **Step 1: Testes:** sem sessão → redireciona para o login; o Início mostra os 4 números (consultas hoje, pedidos do site, recebido hoje, retornos pendentes) a partir de dados mockados; `useSalvamento` passa por `salvando` → `falhou` quando a promise rejeita.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar igual ao artboard `Painel-Inicio`. **Step 4:** PASS. **Step 5:** Commit.

### Task 8: Agenda do mês + ações

**Files:** Create `src/painel/Agenda.tsx`, `src/painel/agendaAcoes.ts`, `src/lib/whatsapp.ts`, `src/painel/agendaAcoes.test.ts`, `src/painel/Agenda.test.tsx`

**Interfaces — Produces:**
- `gradeDoMes(ano: number, mes: number): { iso: string; doMes: boolean }[]` (sempre 35 ou 42 células, começando na segunda)
- `linkWhatsApp(telefone: string, texto: string): string` → `https://wa.me/5511...?text=...`
- `confirmarPedido(pedidoId: string, inicio: string, fim: string): Promise<{ ok: true; whatsapp: string } | { ok: false; motivo: 'conflito' | 'ja_confirmado' }>`: insere a consulta e marca o pedido como confirmado na mesma transação (RPC `confirmar_pedido`, a ser adicionada na migração `0003`); se `whatsapp_enviado_em` já estiver preenchido, retorna `ja_confirmado`.
- `remarcar(consultaId: string, novoInicio: string, novoFim: string): Promise<…>`: cria a nova consulta com `remarcada_de` e marca a antiga como `cancelado`.

- [ ] **Step 1: Testes**
  - `gradeDoMes(2026, 12)[1].iso === '2026-12-01'` e `[0].iso === '2026-11-30'`.
  - `confirmar_conflito_mostra_alerta`: a RPC responde `conflito` → aparece o alerta em #A52D35 "Já existe consulta nesse horário".
  - Confirmar duas vezes → a segunda responde `ja_confirmado` e o WhatsApp não abre de novo.
  - Remarcar → a consulta antiga fica `cancelado` e a nova tem `remarcada_de` = id antigo.
  - Clicar num dia → a lista lateral mostra as consultas daquele dia ordenadas por hora.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar (+ `0003_confirmar_pedido.sql` com o teste pgTAP da transação). **Step 4:** PASS. **Step 5:** Commit.

### Task 9: Ficha, odontograma e orçamento

**Files:** Create `src/painel/Ficha.tsx`, `src/painel/Odontograma.tsx`, `src/painel/Orcamento.tsx`, `src/painel/odontograma.test.tsx`, `src/painel/Pacientes.tsx` (lista + busca)

**Interfaces — Produces:** `DENTES_SUPERIOR = [18..11, 21..28]`, `DENTES_INFERIOR = [48..41, 31..38]`; `buscarPacientes(termo: string)` (ignora acento, pontuação de CPF e formato de telefone; usa `unaccent` no SQL); `idadeEm(nascimento: string, dataIso: string): number`.

- [ ] **Step 1: Testes:** 32 botões com `aria-label` "Dente 36, planejado"; clicar no 36 mostra o painel lateral do dente; "Marcar como realizado" muda o símbolo para ✓; alergia `sim` mostra o selo vermelho no cabeçalho e `nao_informado` mostra "Alergias: não informado" (nunca "sem alergias"); `buscarPacientes('joao')` encontra "João"; `idadeEm('1992-03-12','2026-12-07') === 34`; a soma do orçamento considera só os itens `aprovado` e `realizado`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar igual ao artboard `Painel-Ficha`. **Step 4:** PASS. **Step 5:** Commit.

### Task 10: Financeiro simples + relatórios

**Files:** Create `src/painel/Financeiro.tsx`, `src/painel/Relatorios.tsx`, `src/painel/financeiro.ts`, `src/painel/financeiro.test.ts`

**Interfaces — Produces:** `saldoPaciente(itens, pagamentos): { total: number; pago: number; devendo: number }` (centavos); `relatorioMes(consultas, pedidos, itens)`: `{ faltas, orcamentosAprovados, orcamentosApresentados, semRetorno: Paciente[], porOrigem: Record<string, number> }`.

- [ ] **Step 1: Testes:** pagamento dividido (Pix R$ 500 + cartão R$ 400) → `pago === 90000`; `semRetorno` traz os pacientes, não só a contagem; "zero" e "sem dado" aparecem diferentes na tela.
- [ ] **Step 2–5:** FAIL → implementar → PASS → commit.

### Task 11: Dados fictícios e publicação

**Files:** Create `supabase/seed.sql`, `README.md` (como rodar; o login da demo fica só no `.env.local`, fora do git)

- [ ] **Step 1:** Seed coerente com o canvas (Dra. Clara Ribeiro; pacientes João Pedro Lima, Beatriz Souza, Helena Martins com responsável Camila…; dezembro/2026 com as cargas da agenda; orçamento do João: 4 de 5 itens, pago R$ 900 de R$ 2.150).
- [ ] **Step 2:** `supabase db reset && npm run test && npm run build` → tudo verde.
- [ ] **Step 3:** Pedir autorização ao Angelo antes de publicar; depois subir o `dist/` em `clara.feitiva.com.br` (Hostinger) com `.htaccess` de SPA e as variáveis `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_TURNSTILE_SITE_KEY`.
- [ ] **Step 4:** Smoke test em produção: enviar um pedido, confirmar no painel, recusar cookies e verificar na aba Rede que nenhum script de estatística carregou.

### Task 12: Vitrine com 3 opções

**Files:** Create `src/vitrine/Vitrine.tsx` (rota `/planos`)

- [ ] **Step 1:** Teste: renderiza os 3 cards **Landing**, **Institucional** e **Site com painel** (este último com a mensalidade em destaque), cada um com o link da demo (`/landing`, `/`, `/painel` com o login de demo); preços como `[PREÇO]` até o Angelo definir.
- [ ] **Step 2–5:** FAIL → implementar (a `/landing` reaproveita o hero + formulário da Home) → PASS → commit.
