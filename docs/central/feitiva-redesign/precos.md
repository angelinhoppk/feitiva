# Feitiva — Tabela de preços (proposta)

> 2026-12-12 · Status: **proposta**, ainda não publicada. O site atual não mostra preços; esta tabela vale a partir da fase 11. Já aparece no protótipo `/redesign/`.

## Regra
- Preço = **2× o custo** (lucro de 100%). Teto: **3× o custo** (lucro de 200%). Nunca abaixo do custo.
- Perfil: microempreendedor começando. Ficar perto de 2× para ser acessível, sem trabalhar de graça.

## Premissas (ajuste se a realidade for outra)
| Item | Valor usado |
|---|---|
| Custo da hora de trabalho | R$ 30/h |
| Domínio `.com.br` | R$ 40/ano (≈ R$ 3,40/mês) |
| Hospedagem por cliente (plano da Hostinger dividido entre os sites) | ≈ R$ 4/mês |
| Ferramentas e imprevistos por projeto | R$ 10 |

Fora da conta: o DAS do MEI e outros custos fixos do negócio (não são por cliente) e a taxa de cartão (com Pix não há taxa).

## Criação (pagamento único)
Preços definidos pelo Angelo em 2026-12-12: **R$ 397 / R$ 697 / R$ 999**, sempre em número cheio, sem vírgula nem centavos.

| Plano | O que é | Horas | Custo | **Preço** | Múltiplo do custo |
|---|---|---|---|---|---|
| Lançamento | Landing page de 1 página | 6 h | R$ 230 | **R$ 397** | 1,7× |
| Essential | Site de até 5 páginas | 12 h | R$ 410 | **R$ 697** | 1,7× |
| Complete | Site + agendamento/pedidos com painel simples | 22 h | R$ 710 | **R$ 999** | 1,4× |
| Sistemas | Painel/sistema sob medida | varia | horas × R$ 30 + gastos | **sob consulta** (aplicar 2×) | 2× |

Proposta anterior (regra de 2×): R$ 497 / 890 / 1.490.

**Atenção à regra de 2×:** com as horas estimadas, os três ficam abaixo de 2×. Nenhum dá prejuízo (todos acima do custo), mas o Complete fica em 1,4×. Para ele voltar perto de 2× sem subir o preço, o projeto precisa caber em **cerca de 15 h** (custo ≈ R$ 500). Isso é possível reaproveitando as bases prontas das demonstrações (cardápio com sacola `portfolio/assets/pedido.js`, agenda da barbearia). Se um Complete passar de 15 h, cobrar o excedente como hora extra (R$ 60/h) ou mudar para "Sistemas sob consulta".

### Como mostrar o preço (regra visual)
- Número cheio e grande: `397`, nunca `397,00` nem `1.490`.
- "R$" pequeno e alto, ao lado do número, para o olho ler primeiro o número.
- Mensalidade embaixo, em letra menor, com "+" na frente (`+ R$ 49/mês`).
- Terminar em 7 ou 9 (397, 697, 999): ficam abaixo da "casa" seguinte (400, 700, 1.000).

## Mensalidade (hospedagem, domínio, suporte e pequenas alterações)
| Plano | Suporte/mês | Custo/mês | 2× | **Preço** | Múltiplo |
|---|---|---|---|---|---|
| Lançamento | 0,5 h | R$ 22 | R$ 44 | **R$ 49** | 2,2× |
| Essential | 1 h | R$ 37 | R$ 74 | **R$ 79** | 2,1× |
| Complete | 1,5 h | R$ 52 | R$ 104 | **R$ 109** | 2,1× |

Proporção mensalidade ÷ criação: 49/397 = 12% · 79/697 = 11% · 109/999 = 11%. Fica equilibrado entre os planos; **as mensalidades não ficaram desproporcionais** com a baixa da criação e foram mantidas.

Mudanças em relação ao masterplan:
- **Lançamento: R$ 59 → R$ 49**, porque R$ 49 já cobre o dobro do custo e fica mais acessível.
- **Complete: R$ 99 → R$ 109**, porque R$ 99 ficaria abaixo do dobro do custo (1,9×).

## Limites que acompanham o preço (para o custo não estourar)
- Suporte incluído = as horas da tabela. O que passar disso é cobrado a R$ 60/h (2× o custo da hora).
- Revisões incluídas: 2 rodadas no Lançamento e no Essential, 3 no Complete.
- Textos e fotos são enviados pelo cliente. Se precisar produzir conteúdo, é cobrado à parte.

## Quando revisar
- Se um plano levar mais horas que o previsto em 2 projetos seguidos, refazer a conta com as horas reais.
- Quando a hora de trabalho subir (mais experiência ou mais demanda), atualizar a tabela inteira.
