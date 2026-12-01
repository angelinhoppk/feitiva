# FEI-002 · Checklist de liberação

- [x] Regressão JavaScript executada.
- [x] Migrações e sete suítes SQL em banco novo PGlite.
- [x] Filtros de relatório, exportação e navegação móvel verificados em Chromium.
- [x] Inicialização, upgrade sintético da fase H e restauração física em banco nativo descartável.
- [x] Concorrência nativa de pedido, última vaga, recebimento, pagamento e reembolso com duas conexões.
- [ ] Concorrência de fechamento e consumo e ensaio de restauração no ambiente-alvo.
- [ ] Auth, PostgREST e RLS por papel na configuração efetiva.
- [x] Catálogo dinâmico por identificador e opções no pedido em navegador com RPC simulada.
- [x] Seleção de datas com disponibilidade de produto e opções verificada em SQL e navegador simulado.
- [x] Resumo de vendas agregado em banco e acesso por administrador verificados em SQL.
- [ ] Catálogo, publicação, opções e capacidade na jornada com PostgREST real.
- [x] Rotação manual de chave, hash e invalidação confirmados em SQL.
- [x] Limites por cliente dentro das RPCs públicas (R3, SQL). [ ] Rate-limit de borda e validação conectada.
- [ ] CRM, relatórios avançados e demais requisitos I–L pendentes.
- [ ] Revisão assistiva, desempenho e testes completos dos dez cenários solicitados.
- [ ] Aprovação comercial e jurídica do aviso de privacidade e da retenção.
- [ ] Instância, marca, contato, catálogo, fichas, estoque inicial, fornecedores, custos, capacidade, saldo e perfis administrativos da confeitaria.
- [ ] Hosting, domínio, credenciais, proteção de borda, backup operativo e onboarding autorizados.

**Liberação bloqueada.** Disponibilize a CLI Supabase e um runtime compatível com Docker. Execute o roteiro local em loopback conforme [o diagnóstico e as instruções da R2](FEI-002-R2.md).
