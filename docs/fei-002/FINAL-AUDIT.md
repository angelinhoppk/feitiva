# FEI-002 · Auditoria de liberação

As verificações desta entrega cobrem o código alterado, o esquema inicializado com dados sintéticos e fluxos selecionados em navegador. A cobertura acumulada ainda é insuficiente para encerrar a auditoria integral.

| Severidade | Componente e situação | Impacto | Resolução | Bloqueia produção |
|---|---|---|---|---|
| Crítica | Nenhum achado crítico confirmado no recorte verificado. A validação de Auth, PostgREST e exposição efetiva por papel está aberta. | A exposição efetiva da futura instância continua indeterminada. | Executar a matriz anônimo, autenticado comum e administrador em stack descartável antes de avaliar a liberação. | Sim, pela validação em aberto |
| Alta | Limites de requisições ainda não comprovados em todos os caminhos para pedidos e acompanhamento. | Possível abuso e perda de capacidade de atendimento. | Aplicar controles em toda a superfície pública, confirmar que caminhos diretos obedecem aos mesmos limites e validar em integração isolada. | Sim |
| Alta | Catálogo mantém cartões estáticos e sincronização por nome. | Mudanças administrativas podem divergir do que a vitrine exibe. | Renderizar catálogo publicado por identificador estável e validar publicação, opções e datas de ponta a ponta. | Sim, para loja integrada |
| Alta | Não houve upgrade representativo, restauração ensaiada ou execução nativa da atual suíte de concorrência. | Incerteza sobre operações simultâneas e recuperação. | Executar em PostgreSQL descartável, seguido de restauração em ambiente separado. | Sim |
| Média | Pedido manual sem chave de acompanhamento recuperável ou rotacionável. | Atendimento manual para informar o estado do pedido. | Criar RPC com autorização administrativa, rotação, hash e exibição única. | Sim, para o escopo comercial solicitado |
| Média | Criação de cliente a cada pedido em fluxos existentes, sem resolução de duplicidades. | Histórico e saldos por cliente podem ficar fragmentados. | Introduzir correspondência normalizada com confirmação explícita e histórico auditável de decisões. | Sim, para o CRM solicitado |
| Média | Relatórios limitam pedidos no navegador e reutilizam a visão financeira detalhada. | Alto volume pode exigir períodos menores e aumentar o custo de consulta. | Adicionar agregações no servidor e paginação adequada às telas operacionais. | Depende do volume |
| Baixa | Revisão de leitor de tela, contrastes e desempenho incompleta. | Falhas de uso ou carregamento ainda podem passar despercebidas. | Completar a revisão assistiva e medir Lighthouse em perfil representativo. | Reavaliar após a revisão |

Foram corrigidas a restauração indevida da sessão após logout concorrente e a retenção de uma sessão provisória quando a validação administrativa falha. A consulta usada pela interface de pedidos passou a selecionar os campos usados na operação, omitindo hashes e a chave de idempotência da resposta normal ao painel. O logout limpa a tela mesmo quando o serviço não confirma a revogação.

## Privacidade

O CSV gerencial desta entrega usa indicadores agregados. O detalhe administrativo contém contato e endereço para atendimento e entrega. Restrinja acessos a quem opera esses fluxos e revise as exportações existentes antes do uso com clientes reais. Defina com os responsáveis jurídicos e de operação finalidade, prazos de retenção, canal de correção, tratamento de solicitações de eliminação e regras para preservar registros financeiros obrigatórios. A anonimização futura precisa preservar as associações financeiras e ter autorização e trilha de auditoria.
