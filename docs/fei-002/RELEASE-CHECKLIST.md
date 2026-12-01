# FEI-002 · Checklist de liberação

- [x] Regressão JavaScript executada.
- [x] Migrações e sete suítes SQL em banco novo PGlite.
- [x] Filtros de relatório, exportação e navegação móvel verificados em Chromium.
- [ ] Upgrade representativo e restauração em banco descartável.
- [ ] Concorrência entre conexões da revisão final.
- [ ] Auth, PostgREST e RLS por papel na configuração efetiva.
- [ ] Catálogo, publicação, opções e capacidade no fluxo integrado.
- [ ] Rastreio manual, limites contra abuso e validação em todos os caminhos públicos.
- [ ] CRM, relatórios avançados e demais requisitos I–L pendentes.
- [ ] Revisão assistiva, desempenho e testes completos dos dez cenários solicitados.
- [ ] Aprovação comercial e jurídica do aviso de privacidade e da retenção.
- [ ] Instância, marca, contato, catálogo, fichas, estoque inicial, fornecedores, custos, capacidade, saldo e perfis administrativos da confeitaria.
- [ ] Hosting, domínio, credenciais, proteção de borda, backup operativo e onboarding autorizados.

**Liberação bloqueada.** Próximo passo técnico é subir uma instância Supabase local em loopback, aplicar as migrações usando dados sintéticos e rodar a matriz Auth, PostgREST e RLS por papel. Em paralelo, prepare PostgreSQL nativo descartável para concorrência, upgrade e restauração.
