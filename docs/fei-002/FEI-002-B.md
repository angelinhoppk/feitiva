# FEI-002-B — Maison Rosé: correções P0 + painel administrativo

Agente: CLAUDE-02 · Branch: `feat/fei-002-maison-erp` · PR draft #2 (base `maison-rose`) · Sem merge, sem deploy, nenhum banco existente tocado.

Ordem seguida: primeiro P0 (commit `53d3e0a`), depois a interface (P1).

## P0 — correções de segurança e integridade (`supabase/migrations/20261130000300_integrity_p0.sql`)

### P0-1 · Admin não contorna as RPCs
- Revogados `INSERT/UPDATE/DELETE` diretos de `authenticated` em produtos, fichas, simulações, capacidade, clientes, encomendas, itens, eventos e parâmetros. Depois, só os grants mínimos foram devolvidos, por coluna:
  - produtos: texto, foto, ordem e capacidade (sem preço, sem `published`, sem DELETE);
  - capacidade: só o total do dia (`used_units` só muda por RPC; a constraint impede total < usado);
  - encomendas: só `notes`;
  - opções e ingredientes: CRUD com triggers.
- Mudanças sensíveis só por RPC `security definer` que confere admin no servidor:
  - `publish_price(sim, expected_price_cents)`: exige confirmar o valor exibido e grava `price_publications` com o preço anterior;
  - `set_product_published`;
  - `create_recipe_version`;
  - `admin_quote_order`;
  - `admin_set_order_status`.
- Histórico append-only por trigger, que vale até para o dono do banco e para funções `security definer`: `price_simulations`, `order_events`, `price_publications`, `recipes` e `recipe_items`. Ficha técnica nunca é editada: cada mudança cria uma versão nova, e simulações antigas continuam apontando para a versão que usaram.
- FKs com `on delete cascade` trocadas por `restrict`, para nada apagar histórico em cascata.
- Teste: 21 tentativas de bypass feitas como admin autenticado real (`admin_users` + `auth.uid()`), cada uma recusada. Os casos de CRUD legítimo continuam funcionando.

### P0-2 · Unidades e números
- Trigger em `recipe_items`: a unidade da ficha precisa ser da mesma dimensão da unidade de compra do ingrediente.
- Trigger em `ingredients`: um ingrediente já usado em ficha não pode trocar de dimensão (kg ↔ g pode; kg → L não).
- `recipe_cost_snapshot` também confere as dimensões e não arredonda no meio do cálculo.
- O JS (`recipeCost`) passou a exigir `purchaseUnit` e confere a dimensão da mesma forma.
- `json_num` (SQL) e `num` (JS) seguem as mesmas regras:
  - aceitam só número JSON;
  - recusam texto, vazio, `"NaN"`, `"Infinity"`, negativos e valores acima de 1e9;
  - tratam `null` como 0.
- Taxa ≥ 100% é recusada também em desconto, ponto de equilíbrio e simulação. Custo zero não divide por zero.
- Paridade: `tests/parity-cases.mjs` calcula 8 casos no JS (incluindo bordas de arredondamento e frações longas), e o SQL confere preço, custos, lucro, desconto e equilíbrio centavo a centavo.

### P0-3 · Pedidos públicos
- **O pedido do site não reserva capacidade.** A reserva acontece na confirmação, com um `UPDATE` condicionado atômico, e só depois que existe orçamento. O cancelamento devolve a vaga uma única vez (`capacity_reserved`). Assim, pedidos falsos não esgotam a agenda.
- Controles contra abuso:
  - o limite por telefone (3/dia) e o limite global de pedidos em aberto (200/dia) são serializados com advisory lock, então funcionam sob concorrência;
  - o telefone é normalizado (remove `+55`, a máscara e exige DDD válido);
  - payload máximo de 8 KB;
  - `idempotencyKey` obrigatória: um reenvio devolve o mesmo pedido, sem repetir o token.
- Validação de campos nulos, tipos errados, JSON que não é objeto, quantidade em texto ou fracionada, opções duplicadas ou malformadas e mais de uma opção do mesmo grupo (tamanho/recheio/cobertura).
- O item guarda um snapshot de nome, opções, adicional e capacidade.
- Orçamento explícito: `admin_quote_order` leva o pedido a `orcado`. Não é possível confirmar sem orçamento.
- `order_settings.demo_mode` (padrão `true`) marca pedidos e clientes como `is_demo`. Em produção é preciso desligar isso conscientemente.
- O token de acompanhamento é devolvido uma única vez. O banco guarda só o SHA-256, e nenhum evento contém o token.
- **Não há proteção completa:** falta rate-limit de borda (captcha/WAF/limite por IP no gateway).

## P1 — Painel administrativo (`admin/`)

- HTML/CSS/JS sem build, com a identidade do site: Cormorant Garamond + Jost, marfim, creme, rosa e bordô.
- Telas:
  - **Visão geral:** indicadores derivados das encomendas e da agenda;
  - **Encomendas:** filtros por estado, orçamento, confirmação com reserva, produção, cancelamento com aviso;
  - **Agenda e capacidade:** 28 dias, edição por dia;
  - **Calculadora:** composição do custo, margem real × markup, margem no preço atual, desconto, equilíbrio, histórico, publicação com confirmação de preço antigo → novo;
  - **Fichas técnicas:** versões e nova versão; o seletor de unidade só oferece unidades compatíveis;
  - **Ingredientes:** CRUD, custo por kg/L/un;
  - **Catálogo:** edição de texto e mostrar/ocultar, sem mexer no preço.
- Todas as telas têm estados de carregando, erro (com "tentar de novo") e vazio. As ações dão retorno em aviso `aria-live`.
- Formulários são validados no navegador, mas o banco continua sendo a autoridade.
- Dados vêm de um **adaptador**:
  - `admin/config.js` vazio → **modo demonstração** (`data/demo.js`): faixa fixa "Modo demonstração · dados fictícios, só nesta aba. Nada é salvo nem enviado", dados em memória, sem localStorage, regras espelhando o banco;
  - `admin/config.js` com URL + chave anon → `data/supabase.js` (Auth + PostgREST + RPCs). Sem segredos no front.
- Responsivo: menu lateral vira gaveta abaixo de 860 px, com `aria-expanded`, Esc fecha e devolve o foco, e o menu fechado fica fora do foco. Respeita `prefers-reduced-motion`.

## Testes executados (reais, nesta sessão)

| Suite | Comando | Resultado |
|---|---|---|
| Calculadora JS | `npm test` | 14/14 |
| Banco (Postgres 16 descartável) | `sudo -u postgres bash supabase/tests/run.sh` | 139 ✓: 133 checagens de regras/RLS/P0, 1 de paridade (8 casos) e 5 cenários de concorrência |
| Painel (Chrome headless, modo demo) | `python3 -m http.server 8766` + `node tests/admin/e2e.mjs` | 50/50, estável em 3 execuções seguidas |

Cenários de concorrência, todos com processos `psql` paralelos:
1. 8 pedidos públicos simultâneos não ocupam a agenda.
2. 8 confirmações para 1 vaga: só 1 confirma.
3. 4 cancelamentos simultâneos devolvem a vaga uma única vez.
4. 8 pedidos do mesmo telefone: só 3 são aceitos.
5. 6 envios com a mesma chave geram 1 encomenda.

O E2E do painel cobre login demo, indicadores, orçamento (inclusive valor inválido), confirmação, aviso de cancelamento, capacidade, calculadora (rejeição de taxa + margem = 100%, desconto), guardar, cancelar e publicar preço (o catálogo só muda após confirmar), unidades da ficha, nova versão, ingrediente, ausência de overflow em 390/768/1440, menu móvel e teclado, console sem erros e localStorage vazio.

Capturas: `docs/fei-002/fei-002-b/*.png`. Log do E2E: `e2e.txt`.

## Limitações declaradas
- **O adaptador Supabase do painel não foi executado contra um Supabase real.** Não há ambiente dev isolado, e os projetos existentes não podem ser tocados. As RPCs e grants que ele usa foram testados no Postgres; as chamadas HTTP, a Auth e o PostgREST não.
- O shim local imita `auth.uid()`, os papéis e o schema `extensions`. Não testa JWT, PostgREST nem o comportamento do gateway.
- Não há rate-limit de borda. Os limites atuais são no banco.
- O site público continua inalterado (fluxo pelo WhatsApp). A integração com `public_catalog` e `request_order` fica para a próxima fase.
- Na demo, os preços sugeridos pelas fichas fictícias ficam acima dos preços do site. São números de exemplo, não de custo real.
- O painel ainda não cria encomendas manuais (`source = painel`) nem tem tela de parâmetros de custo (os grants existem).
- Lighthouse não foi executado.

## Próximos passos sugeridos
1. Subir um Supabase dev descartável (gratuito ou `supabase start`), aplicar `migrations/` + `seed.sql`, criar o primeiro admin por SQL e rodar o painel com `config.js` preenchido.
2. Integrar o site público: `public_catalog()` e `request_order()` com `idempotencyKey` e exibição do código de acompanhamento.
3. Rate-limit de borda e captcha antes de qualquer produção.
4. Tela de parâmetros de custo e encomenda manual no painel.
