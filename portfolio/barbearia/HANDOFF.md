# Barbearia Navalha — handoff

Demo de portfólio da Feitiva: agendamento de barbearia com confirmação pelo WhatsApp e painel do barbeiro.

- Site do cliente: `portfolio/barbearia/` · Painel: `portfolio/barbearia/painel/`
- Banco: Supabase `angelinhoppk's Project` (`dwuhofdspdkkeygmceie`), objetos com prefixo `bb_`
- Migrations: `supabase/migrations/` · Dados da demo: `supabase/seed_demo.sql` · Testes: `supabase/tests/acceptance.sh`

## Primeiro agendamento, do site ao confirmado
1. Abra o site, escolha serviço, profissional (ou "Qualquer profissional"), dia e horário.
2. Informe nome e WhatsApp e toque em "Pedir este horário". O banco cria um pedido `pending_whatsapp` válido por 15 min e devolve o código (ex.: `NV-7K4Q`).
3. A tela de status mostra o botão "Confirmar pelo WhatsApp" (mensagem só com o código, para o número da barbearia).
4. No painel, entre como visitante, escolha um papel (Dono ou um barbeiro), vá em "Pedidos pelo WhatsApp" e toque em "Recebi no WhatsApp, confirmar".
5. Recarregue a página de status: "Agendamento confirmado".

## Integridade
- **Constraint:** `bb_bookings_no_overlap` — `EXCLUDE USING gist (barber_id WITH =, during WITH &&) WHERE status IN ('pending_whatsapp','confirmed')`, com `during` em `tstzrange` meio-aberto `[início, fim)`. Encostar (11:00–11:45 e 11:45–12:30) é permitido; sobrepor, não. Barbeiros diferentes não se bloqueiam.
- **Transações:** toda escrita que ocupa ou libera tempo de um barbeiro (pedido público, agendamento manual, mudança de horário, folga, bloqueio, remarcação) trava a linha do barbeiro em `bb_staff` com `FOR UPDATE` e só depois revalida tudo. Remarcação entre dois barbeiros trava em ordem de id. Confirmação trava a linha do agendamento e decide com `clock_timestamp()`.
- **Expiração:** não depende de tarefa em segundo plano. Cada pedido novo expira, na mesma transação, os holds vencidos daquele barbeiro antes de tentar gravar. `bb_expire_all()` existe só para arrumar o painel.
- **Idempotência:** o navegador gera a chave (`uuid`) e o token de status por tentativa. O servidor serializa por chave (`pg_advisory_xact_lock`), guarda o hash do pedido e devolve o mesmo agendamento para a mesma chave e mesmo conteúdo; mesma chave com conteúdo diferente devolve `idempotency_mismatch`. Como o token é do navegador, um retry depois de resposta perdida recupera o link de status sem o servidor reenviar segredo.
- **Snapshots:** nome do serviço, barbeiro, preço (centavos), duração e intervalo ficam gravados no agendamento. Preço/duração diferentes do que o cliente viu devolvem `terms_changed` sem criar pedido.
- **Mudança de horário com agendamentos existentes:** a primeira chamada devolve `preview` com os afetados e não salva; a segunda, com os ids reconhecidos, salva e marca os confirmados com `needs_attention`. Holds afetados continuam até o prazo.
- **Permissões:** tabelas sem escrita direta para ninguém; leitura só para equipe via RLS (barbeiro vê o próprio, dono vê a loja). Funções de equipe checam `auth.uid()`; anon só executa catálogo, horários, pedido e status por token.

## Testes (Postgres 16 local, conexões independentes e simultâneas)
`PGHOST=/tmp/pgbb PGPORT=5499 supabase/tests/acceptance.sh` → **58 passaram, 0 falharam** (rodado 3 vezes; a disputa "mudança de horário × pedido" saiu nas duas ordens e ficou consistente nas duas).
Cobre todos os cenários da seção 9 do briefing, inclusive pedidos simultâneos sobrepostos com inícios diferentes, pedido × agendamento manual, mesma chave 3× em paralelo, resposta perdida, expiração com limpeza desligada, confirmação atrasada, remarcação para horário ocupado e tentativa de editar outro barbeiro.

## WhatsApp
- **Disponível:** modo com confirmação pela equipe (sem credenciais).
- **Automático (opcional):** `bb_whatsapp_inbound` (só `service_role`) já trata remetente errado, destino errado, código desconhecido, expirado, duplicado e atrasado — testado com fixtures. Falta a Edge Function que valida a assinatura do webhook da Meta e as credenciais do WhatsApp Business: **não verificado ao vivo**.

## Pendências
- Publicar os arquivos no site (pasta `portfolio/barbearia/` na `main` ou subdomínio).
- Entrar como visitante usa login anônimo do Supabase; se estiver desligado no projeto, o painel oferece e-mail e senha (pode pedir confirmação por e-mail).
- O painel usa o fuso fixo -03:00 (São Paulo sem horário de verão desde 2019); o banco usa o fuso configurado da loja.
