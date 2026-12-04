# FEI-002-E — Configurações de custos

- O painel permite editar despesas fixas mensais, custo da mão de obra por hora, produção mensal estimada, taxa fixa por unidade, taxas percentuais e margem padrão.
- O Supabase atualiza a linha existente de `cost_settings` com a sessão administrativa. No modo demonstração, as configurações ficam em memória até recarregar. A validação exige valores não negativos, produção inteira positiva e soma de taxas e margem abaixo de 100%.
- Os valores salvos alimentam novas simulações. O histórico mantém os dados originais e a publicação de preços continua sendo uma ação explícita na calculadora.
- Verificação local com 21/21 testes em `npm test`, incluindo o PATCH simulado e a preservação de histórico e preços. Chrome headless em 390 px verificou navegação, rejeição de produção zero, gravação e uso dos novos valores pelo painel de demonstração.
- Pendente validar a gravação em um ambiente Supabase isolado. Nenhuma migração foi necessária.
