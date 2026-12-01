# FEI-002-F — Encomendas manuais

- Em **Encomendas → Nova encomenda**, o painel registra cliente, contato, produtos, quantidades, opções, personalização, entrega ou retirada, data, observações e orçamento. Produtos não publicados podem ser usados pelo painel.
- A RPC `admin_create_order` exige privilégio administrativo, valida os dados e grava pedido, itens e histórico em uma transação. O reenvio do mesmo conteúdo devolve o pedido existente. A criação registra a solicitação e chama o fluxo de orçamento existente. A confirmação continua reservando capacidade e o cancelamento libera a reserva.
- A migração também exige `pct_fees + default_margin < 1` no banco. Valores já gravados que violem a regra precisam ser corrigidos antes da migração.
- Verificação local com 23/23 testes em `npm test`, cinco suítes SQL executadas em PostgreSQL embarcado (PGlite) e fluxo de entrega com dois itens em Chrome a 390 px. A suíte de concorrência entre conexões e a integração com Supabase hospedado ficam pendentes.
