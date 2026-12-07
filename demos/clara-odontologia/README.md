# Clara Odontologia (demo)

Site público + painel da clínica (agenda, pacientes, ficha/odontograma, orçamento e pagamentos). React + Vite + TypeScript, Supabase (schema `clara`) e uma Edge Function (`solicitar-agendamento`).

**Todos os dados são 100% fictícios** (pessoas, CPFs, telefones e e-mails inventados).

## Comandos

```bash
npm install
npm test        # vitest (inclui os testes de banco em PGlite)
npm run dev
npm run build   # gera dist/
```

## Variáveis de ambiente

Front (`.env.local`, fora do git):

| Variável | Uso |
|---|---|
| `VITE_SUPABASE_URL` | URL do projeto Supabase |
| `VITE_SUPABASE_ANON_KEY` | chave pública (anon) |
| `VITE_FUNCTIONS_URL` | URL base das Edge Functions |
| `VITE_TURNSTILE_SITE_KEY` | site key do Cloudflare Turnstile |
| `VITE_WHATSAPP_CLINICA` | WhatsApp da clínica (só dígitos, com 55) |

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
