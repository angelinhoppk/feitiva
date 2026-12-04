# FEI-002-I · Painel e relatórios

O painel demonstra pedidos recebidos hoje, fila de orçamento, ocupação da agenda, entregas, atrasos, estoque com alertas e posição financeira. Relatórios permitem selecionar hoje, ontem, semana atual, mês atual, mês anterior, ano atual e período personalizado. A semana começa na segunda e os limites usam São Paulo.

Vendas são uma análise por entrada do pedido e estado atual. Pedidos cancelados permanecem na população e saem do valor confirmado. O ticket médio usa vendas com orçamento. Conversão usa confirmados com orçamento divididos pelo número de pedidos com orçamento. A origem indica onde o pedido foi registrado. O ranking de produtos usa quantidade e identificador do produto com nome histórico.

Caixa, obrigações e custos vêm da visão financeira existente. O resultado usa somente estimativas históricas disponíveis. Reembolsos brutos incluem os que tiveram estorno posterior. O CSV exporta o resumo filtrado, sem dados de contato, e reaproveita a proteção contra fórmulas. O adaptador Supabase limita o recorte de entrada a 1.000 pedidos, contando também os dias UTC adjacentes usados para acertar as datas locais.

O relatório não rateia o valor orçado entre itens. Pendências da fase incluem CRM e resolução de duplicidades, margem e histórico por produto, comparação entre períodos, agregações gerenciais avançadas de produção e estoque, gráficos, impressão e agregação no servidor. O painel usa a listagem operacional existente, que pode ser truncada pelo PostgREST. A visão financeira retorna o detalhamento do intervalo, além das agregações.

Verificação local com 32 testes JavaScript aprovados. Chromium em modo demonstração verificou filtro Hoje, download do CSV e ausência de erros JavaScript de página no roteiro. Painel, relatórios, vitrine e acompanhamento ficaram sem overflow de página nas cinco larguras solicitadas. SQL, concorrência e Supabase hospedado não foram verificados nesta fase. Nenhuma migração foi adicionada.
