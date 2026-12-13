# Clara Odontologia (demo)

Site público + painel da clínica (agenda, pacientes, ficha/odontograma, orçamento e pagamentos). React + Vite + TypeScript, Supabase (schema `clara`) e uma Edge Function (`solicitar-agendamento`).

**Todos os dados são 100% fictícios** (pessoas, CPFs, telefones e e-mails inventados). A clínica, a dentista e o endereço também são fictícios; o site não mostra registro profissional, convênios, depoimentos nem contatos.

## Comandos

```bash
npm install
npm test        # vitest (inclui os testes de banco em PGlite)
npm run dev
npm run build   # gera dist/
```

## Formulário: simulação por padrão

Desde 2026-12-12 o formulário do site é uma **simulação** quando `VITE_ENVIO_REAL` não é `true`:
- não pede CPF;
- avisa antes dos campos que nada é enviado;
- oferece "Preencher com dados fictícios";
- mostra o pedido simulado na tela, sem nenhuma requisição.

O caminho real (Edge Function `solicitar-agendamento`, com CPF, consentimento e Turnstile) continua igual e coberto pelos testes de `FormAgendamento.test.tsx`; o backend não mudou.

## Teste local sem a base real

```bash
VITE_SUPABASE_URL=http://127.0.0.1:54399 VITE_SUPABASE_ANON_KEY=chave-falsa-local VITE_DEMO_ABERTA=true npx vite build --outDir dist-local
node tests/local/navegador.mjs   # Chrome headless, 320/390/768/1024/1440, rede externa bloqueada
```

`tests/local/mock-supabase.mjs` é um Supabase **falso**:
- tem dados sintéticos em memória;
- simula PostgREST e as RPCs do painel;
- também serve o `dist-local`.

Nenhuma requisição vai à base real. Os créditos e a origem das fotos estão em `CREDITOS-FOTOS.md`.

## Variáveis de ambiente

Front (`.env.local`, fora do git):

| Variável | Uso |
|---|---|
| `VITE_SUPABASE_URL` | URL do projeto Supabase |
| `VITE_SUPABASE_ANON_KEY` | chave pública (anon) |
| `VITE_FUNCTIONS_URL` | URL base das Edge Functions |
| `VITE_TURNSTILE_SITE_KEY` | site key do Cloudflare Turnstile |
| `VITE_WHATSAPP_CLINICA` | (sem uso desde 2026-12-12: o site de demonstração não mostra WhatsApp fictício) |
| `VITE_DEMO_ABERTA` | `true` abre o painel sem login (demo de vendas, dados fictícios) |
| `VITE_ENVIO_REAL` | `true` liga o envio real do formulário (Edge Function, CPF, Turnstile). **Sem ela o formulário só simula**: não pede CPF, não carrega o Turnstile e não envia nada |

Secrets da Edge Function (`supabase secrets set ...`): `CLARA_TURNSTILE_SECRET` e `CLARA_IP_SALT` (com prefixo porque os secrets valem para o projeto inteiro, que é dividido com outras demos). Sem qualquer um deles a função responde 500 e não grava nada. `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` são fornecidas automaticamente pelo Supabase às Edge Functions.

Nunca commite chaves ou senhas.

## Supabase (projeto existente)

1. Em *Settings → API → Exposed schemas*, adicione `clara`.
2. Rode, em ordem, `supabase/migrations/0001_schema.sql` a `0005_resetar_demo.sql`.
3. Rode `supabase/seed.sql` (dados fictícios relativos ao dia de hoje; não cria login).
4. Faça o deploy da função sem exigir JWT (o formulário público não tem login): `supabase functions deploy solicitar-agendamento --no-verify-jwt` (o `supabase/config.toml` já marca `verify_jwt = false`) e configure os secrets acima.
5. Crie o usuário do painel em *Authentication → Users* e registre o id dele:
   ```sql
   insert into clara.usuarios_painel (user_id) values ('<id do usuário criado>');
   ```

## Antes de cada apresentação

Os dados são montados em volta do dia de hoje (São Paulo). Rode `select clara.resetar_demo();` antes de cada apresentação: apaga e recria os dados fictícios (mantém o login do painel e os feriados).

## Checklist de publicação

- [ ] Depois do deploy, registre uma vez qual cabeçalho de IP a função recebe (`cf-connecting-ip` / `x-forwarded-for`) e confirme que o `limite_ip` conta por visitante (não por proxy).
- [ ] Antes de entregar as credenciais da demo: confirme que o RLS das outras demos do projeto depende das tabelas de membros delas (um login da Clara não pode ler as outras) e que *Authentication → Allow new signups* está desligado.
- [ ] Abra no navegador cada URL de foto do Unsplash em `src/site/fotos.ts`.

## Publicação (Hostinger, SPA)

Faça `npm run build` e envie o conteúdo de `dist/` para a pasta do domínio. O `public/.htaccess` já vai para `dist/` e redireciona as rotas para o `index.html`.
