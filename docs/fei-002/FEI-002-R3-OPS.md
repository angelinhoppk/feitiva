# FEI-002-R3 · Operação: borda, CAPTCHA, Auth e ambiente de testes

Nada aqui foi ativado, publicado ou contratado. Os padrões continuam seguros e desligados, e cada passo exige uma ação humana autorizada.

## 1. CAPTCHA e gateway de pedidos (gratuitos)

Peças preparadas:
- **Banco:** `abuse_private.settings.require_gateway`, padrão `false`. Com o valor `true`, `request_order` só aceita chamadas com assinatura HMAC (`ts|ip|idempotencyKey`, validade de 60 s) gerada pela Edge Function. A RPC chamada diretamente é recusada, e o limite por cliente passa a usar o IP assinado. Teste: `supabase/tests/95_r3_gateway.sql`.
- **Edge Function** `supabase/functions/order-gateway`:
  - valida a origem e o tamanho da requisição;
  - verifica o Cloudflare Turnstile;
  - assina e repassa para a RPC;
  - testada em `tests/order-gateway.test.mjs`.
- **Site:** preencher `ORDER_GATEWAY_URL` e `TURNSTILE_SITE_KEY` em `site-config.js` exibe o widget e envia o pedido pelo gateway. Teste: `tests/site/pedido.e2e.mjs`, com Turnstile simulado.

Ativação, sempre com autorização:
1. No Cloudflare Turnstile (plano gratuito), criar um widget para o domínio do site. Guardar a chave pública e o segredo.
2. Gerar um segredo aleatório para o gateway: `openssl rand -hex 32`.
3. Registrar esse segredo no projeto Supabase, via SQL Editor, e ativar o gateway:
   ```sql
   insert into abuse_private.gateway_secret(secret) values ('<segredo>');
   update abuse_private.settings set require_gateway = true;
   ```
4. Publicar a função e configurar as variáveis (Edge Functions estão incluídas no plano gratuito, dentro da cota):
   ```
   supabase functions deploy order-gateway --no-verify-jwt
   supabase secrets set TURNSTILE_SECRET=... ORDER_GATEWAY_SECRET=<segredo> ALLOWED_ORIGIN=https://<site>
   ```
5. Preencher `ORDER_GATEWAY_URL` e `TURNSTILE_SITE_KEY` em `site-config.js`.

**Limite na borda:** se o site ficar atrás do Cloudflare (plano gratuito), criar uma regra de rate limiting para `/functions/v1/order-gateway` e `/rest/v1/rpc/*`. No banco os limites já valem por IP (`abuse_private.settings`).

**Cabeçalho de IP:** sem gateway, o banco usa o primeiro valor de `x-forwarded-for`. Rode `supabase/tests/run-connected.sh` (ou o CI) e confirme o valor no projeto real. Se o primeiro valor puder ser forjado pelo cliente, ajuste:
```sql
update abuse_private.settings set ip_position = 'last';
```
Com o gateway ativo, essa questão deixa de existir.

## 2. Supabase Auth

`supabase/config.toml` define:
- cadastro público e login anônimo desligados;
- senha com no mínimo 12 caracteres e todas as classes;
- rotação do refresh token;
- rate limit de Auth;
- TOTP habilitado.

Para aplicar num projeto hospedado, depois de revisar: `supabase link` e `supabase config push`.

**MFA:**
1. Cada administrador ativa em Painel → Segurança da conta (QR code e código).
2. Depois que **todos** tiverem ativado, exigir pelo banco:
   ```sql
   update abuse_private.settings set require_admin_mfa = true;
   ```
   A partir daí, `is_admin()` só aceita sessões `aal2` (teste `96_r3_admin_mfa.sql`).

**Primeiro administrador:** criar o usuário em Auth → Users. Depois:
```sql
insert into public.admin_users values ('<uuid>');
```

## 3. Ambiente isolado de testes (alternativa ao Docker local)

**Avaliação:**

| Opção | Custo | Docker | Escolha |
|---|---|---|---|
| GitHub Actions (repositório público, runner efêmero) | gratuito | sim | **adotada** |
| Codespaces / Gitpod | cota gratuita limitada, exige conta | sim | possível, interativa |
| Projeto Supabase gratuito de desenvolvimento | gratuito, mas cria recurso externo persistente | não precisa | só com autorização |

**Workflow** `.github/workflows/fei-002-r3.yml`:
- dispara em push nesta branch ou manualmente;
- permissão só de leitura e nenhum segredo;
- o job `offline` roda JS, as suítes SQL no PostgreSQL 16 e os testes de navegador;
- o job `connected` roda `supabase/tests/run-connected.sh`: uma stack local descartável com `config.toml`, Auth, PostgREST e RLS reais, cadastro fechado e limite por cliente via PostgREST.

Os resultados ficam na aba Actions do repositório e estão resumidos no relatório R3.
