# FEI-002-C — Site × RPC, acompanhamento seguro e sessão do painel

CLAUDE-02 · branch `feat/fei-002-maison-erp` · PR draft #2 · sem merge/deploy · nenhum banco existente tocado · nenhum endpoint real aberto.

## Mudanças
- **`supabase/migrations/20261130000400_tracking_secret.sql`**: `request_order` passa a exigir `trackingSecret`, gerado pelo navegador com `crypto` antes do 1º envio (`^[A-Za-z0-9_-]{22,128}$`). O banco guarda só `sha256(segredo)` e `sha256(payload)`. Ao repetir a mesma `idempotencyKey`:
  - com conteúdo e segredo idênticos, devolve o mesmo código;
  - com qualquer diferença, recusa.

  A resposta não traz segredo nem token. `order_status_public(code, token text)` compara pelo hash.
- **Site público** (`index.html`): ganhou só 1 linha, que inclui `js/pedido.js`. A configuração fica em `site-config.js` e está vazia, então nada muda: o fluxo continua pelo WhatsApp. Configurado, o site:
  - lê `public_catalog` e atualiza os preços;
  - adiciona os campos de telefone e endereço;
  - envia por `request_order`;
  - mantém o link para o WhatsApp como alternativa;
  - manda bolos fora do catálogo (ex.: personalizado) pelo WhatsApp.

  Chave e segredo ficam só em memória e são reaproveitados no reenvio do mesmo pedido. Se o pedido mudar, gera-se uma chave nova.
- **Painel** (`admin/data/supabase.js`, `admin/app.js`):
  - renova o token antes de expirar e também quando recebe 401 (uma única renovação por vez);
  - se a renovação falhar, volta ao login com a mensagem "a última alteração não foi salva";
  - erros HTTP com corpo não-JSON (HTML 502) viram uma mensagem legível.

## Testes executados
| Suite | Resultado |
|---|---|
| `npm test` (calculadora + adaptador com fetch simulado: renovação, refresh recusado, renovação antecipada, 502 em HTML, login inválido) | 19/19 |
| `supabase/tests/run.sh` (Postgres 16 local; inclui `50_tracking_secret.sql`: resposta perdida, segredo ausente/fraco, mesma chave com outro conteúdo ou segredo; e concorrência 6: mesma chave com 6 conteúdos em paralelo) | 152 ✓ |
| `tests/site/pedido.e2e.mjs` (Chrome headless, API simulada por interceptação: sem config = WhatsApp; resposta perdida → reenvio com mesma chave e segredo; 502 HTML; pedido alterado → nova chave; segredo fora de URL, console e storage; 390 px) | 15/15 |
| `tests/admin/e2e.mjs` (regressão) | 50/50 |

## Pendências
- **Integração real:** a integração com Supabase real (Auth, PostgREST, CORS) não foi testada, porque não existe ambiente dev isolado.
- **Antes de produção:** o rate-limit de borda é obrigatório; o `site-config.js` deve continuar vazio até lá.
- **Exibição do segredo:** a chave de acompanhamento aparece na tela, mas ainda não existe página de acompanhamento.
- **Fora do escopo desta tarefa:** parâmetros de custo, pedidos manuais, estoque e financeiro.
