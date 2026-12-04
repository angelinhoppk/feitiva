# FEI-002 · Auditoria de liberação

As verificações desta entrega cobrem o código alterado, o esquema inicializado com dados sintéticos e fluxos selecionados em navegador. A cobertura acumulada ainda é insuficiente para encerrar a auditoria integral.

| Severidade | Componente e situação | Impacto | Resolução | Bloqueia produção |
|---|---|---|---|---|
| Crítica | Nenhum achado crítico confirmado no recorte verificado. A validação de Auth, PostgREST e exposição efetiva por papel está aberta. | A exposição efetiva da futura instância continua indeterminada. | Executar a matriz anônimo, autenticado comum e administrador em stack descartável antes de avaliar a liberação. | Sim, pela validação em aberto |
| Alta | O acompanhamento limita os parâmetros na RPC. A frequência segue sem controle em todos os caminhos públicos. | Possível abuso e perda de capacidade de atendimento. | Validar controles em toda a superfície pública, incluindo acesso direto à RPC. | Sim |
| Alta | O catálogo conectado usa identificadores estáveis. Publicação e disponibilidade ainda carecem de teste contra PostgREST real. | A configuração efetiva pode divergir dos resultados em SQL e no navegador simulado. | Executar a jornada completa na instância isolada. | Sim, para loja integrada |
| Alta | PostgreSQL nativo verificou upgrade sintético, concorrência selecionada e restauração a frio. | Há risco residual de simultaneidade e recuperação na infraestrutura a configurar. | Ensaiar restauração da configuração-alvo e concorrência de fechamento e baixa. | Sim |
| Média | Pedido manual tem rotação com autorização, hash e exibição única verificados em SQL e demonstração. | A operação depende de integração Auth e PostgREST real. | Validar a jornada conectada e a proteção de frequência. | Sim, pela integração pendente |
| Média | Reuso manual exige seleção e correspondência de identidade. Pedidos públicos e históricos seguem sem conciliação. | Histórico e saldos por cliente podem ficar fragmentados. | Completar CRM e resolução de duplicidades com trilha. | Sim, para o CRM solicitado |
| Média | O resumo e a comparação de vendas agora são agregados no servidor. A visão financeira ainda retorna detalhes e o painel inicial usa a consulta operacional existente. | O custo de consulta financeira e operacional pode crescer com o volume. | Completar a agregação financeira e a paginação operacional. | Depende do volume |
| Baixa | Revisão de leitor de tela, contrastes e desempenho incompleta. | Falhas de uso ou carregamento ainda podem passar despercebidas. | Completar a revisão assistiva e medir Lighthouse em perfil representativo. | Reavaliar após a revisão |

Foram corrigidas a restauração indevida da sessão após logout concorrente e a retenção de uma sessão provisória quando a validação administrativa falha. A consulta usada pela interface de pedidos passou a selecionar os campos usados na operação, omitindo hashes e a chave de idempotência da resposta normal ao painel. O logout limpa a tela mesmo quando o serviço não confirma a revogação.

## Privacidade

O CSV gerencial desta entrega usa indicadores agregados. O detalhe administrativo contém contato e endereço para atendimento e entrega. Restrinja acessos a quem opera esses fluxos e revise as exportações existentes antes do uso com clientes reais. Defina com os responsáveis jurídicos e de operação finalidade, prazos de retenção, canal de correção, tratamento de solicitações de eliminação e regras para preservar registros financeiros obrigatórios. A anonimização futura precisa preservar as associações financeiras e ter autorização e trilha de auditoria.
