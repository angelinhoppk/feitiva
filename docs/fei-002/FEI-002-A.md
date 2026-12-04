# FEI-002-A — Maison Rosé: base do sistema integrado (parcial)

Agente: CLAUDE-02 · Branch: `feat/fei-002-maison-erp` (a partir de `maison-rose` @ 5754b79) · Sem deploy, sem merge.

## O que foi entregue (testado)

| Item | Onde | Status |
|---|---|---|
| Calculadora de preço (JS puro) | `lib/pricing.js` | ✅ 10 testes `node --test` |
| Modelo de dados versionado | `supabase/migrations/20261130000100_core.sql` | ✅ aplica em Postgres 16 limpo |
| RLS deny-by-default + regras no servidor | `supabase/migrations/20261130000200_functions_rls.sql` | ✅ 45 checagens SQL + teste de concorrência |
| Seed fictício (`is_demo` default) | `supabase/seed.sql` | ✅ |
| Testes reproduzíveis | `supabase/tests/run.sh` | ✅ |
| Painel admin (UI) | — | ⏳ pendente |
| Site público lendo o catálogo / RPC | — | ⏳ pendente (site continua igual, fluxo WhatsApp) |

O site público (`index.html`, imagens, identidade) **não foi alterado**.

## Arquitetura

```
Site público (index.html estático)          Painel admin (pendente)
   │  anon key                                  │  login Supabase Auth
   ▼                                            ▼
PostgREST/RPC ──► public_catalog()          tabelas via RLS (is_admin())
              ──► request_order(jsonb)      simulate_price / save_price_simulation
              ──► order_status_public()     publish_price / admin_set_order_status
                         │
                    Postgres (Supabase)
```

- **anon** não lê nenhuma tabela. Só executa 3 funções `security definer`: catálogo publicado, pedido validado, acompanhamento por código+token (sem dados pessoais).
- **Admin** = usuário autenticado presente em `admin_users`, checado no servidor (`is_admin()`). Ninguém se promove pelo cliente; o primeiro admin é inserido via SQL/service_role.
- **Segredos:** nenhum no repositório. O front só usará URL + anon key (públicas por desenho).
- **localStorage:** não usado para dados de negócio.

### Calculadora
- `preço = custo total / (1 − taxas % − margem sobre receita)`; denominador ≤ 0 é recusado; negativos recusados; arredondamento ao centavo só no fim.
- Custo total = ingredientes (líquidos, perda aplicada **uma vez** sobre o total ÷ rendimento) + embalagem + horas × custo/hora + rateio (despesas do mês ÷ produção do mês) + taxas fixas.
- Conversão só dentro da mesma dimensão (g/kg, ml/L, un). `1 kg → 1000 g`; kg → ml é erro.
- Retorna margem sobre receita **e** markup sobre custo, separados.
- Simulação de desconto e ponto de equilíbrio; simular/guardar **não** mexe no catálogo.
- `save_price_simulation` grava snapshot de custos + versão da ficha técnica. `publish_price(sim)` é a **única** forma de mudar o preço publicado (ação explícita do admin).
- A mesma fórmula existe em JS (`lib/pricing.js`, para a UI) e em SQL (`calc_price`, fonte da verdade); os testes conferem os mesmos números nos dois (142,86 e 143,08).

### Encomendas e agenda
- Estados: `solicitado → orcado → confirmado → em_producao → pronto → entregue`, com `cancelado` a partir de qualquer estado não final. Transições fora da tabela são recusadas; toda mudança vai para `order_events`.
- Capacidade por dia em `capacity_days` (unidades de produção). Reserva com **um único UPDATE condicionado** (`used + n <= capacity`), atômico. Teste: 8 pedidos simultâneos para 1 vaga → só 1 aceito.
- Cancelar devolve a capacidade.
- Pedido do site nasce `solicitado`: **não confirma preço nem pagamento**. Validações no servidor: nome, telefone com DDD, e-mail opcional, antecedência mínima (2 dias) e horizonte (60), retirada/entrega (entrega exige endereço), itens só de produtos publicados e opções do próprio produto, quantidade 1–5, limite de 3 pedidos/telefone/dia.

## Testes obrigatórios

| Caso | JS | SQL |
|---|---|---|
| custo 100, taxa 5%, margem 25% → 142,86 | ✅ | ✅ |
| taxa + margem ≥ 100% recusado | ✅ | ✅ |
| 1 kg → 1000 g | ✅ | ✅ |
| aumento e desconto simulados sem alterar catálogo | ✅ | ✅ |

## Como rodar

```bash
npm test                                 # calculadora (Node 20+)
sudo -u postgres bash supabase/tests/run.sh   # Postgres 16 descartável em /tmp (não toca em nenhum banco existente)
```

Para um Supabase de **desenvolvimento** (nunca o de cliente): `supabase db reset` aplica `migrations/` + `seed.sql`. Não aplicar `supabase/tests/00_local_auth_shim.sql` no Supabase — ele só imita `auth.uid()` e os papéis no Postgres puro.

## Limitações declaradas
- Não havia ambiente Supabase isolado seguro: os dois projetos da conta são de outros fins (um é de cliente) e **não foram tocados**. Docker sem acesso a imagens, então sem `supabase start`. Testado em Postgres 16 puro com shim de auth.
- O shim cobre `auth.uid()` e papéis; não testa JWT, PostgREST nem o Auth real.
- `public_code` + `tracking_token` protegem o acompanhamento; o limite por telefone é simples (não substitui captcha/rate-limit de borda).
- Sem integração automática de WhatsApp nem pagamento (não prometido).

## Pendências (próximo agente)
1. **Painel admin** (responsivo, mesma identidade): login, indicadores a partir dos dados, CRUD de produtos/opções/ingredientes/fichas, calculadora com histórico e botão "Publicar preço", lista de encomendas por estado e agenda por capacidade; estados vazio/carregando/erro; selo "dados demonstrativos".
2. **Site público:** `config.js` com URL/anon key vazias mantém o fluxo atual; configurado, lê `public_catalog()` e envia por `request_order()`, mostrando o código do pedido.
3. Testar num Supabase dev descartável (`supabase start` ou projeto novo gratuito) com Auth real.
4. Edição de capacidade por dia no painel e regra de bloqueio de datas.
