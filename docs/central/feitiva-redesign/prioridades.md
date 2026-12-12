# Feitiva — Prioridades (pedido do Angelo, 2026-12-12)

Ordem de execução. Mesmas regras: nada publicado, sem merge, sem apagar, sem gastar.

| # | Item | Status | Onde |
|---|---|---|---|
| 1 | **Barbearia** refeita (estava "ridícula") | ✅ feito | `portfolio/barbearia/` |
| 2 | **Bolo / confeitaria** arrumado | ✅ feito: demo nova Maison Rosé, bolos por encomenda com tamanho P/M/G e data de retirada | `portfolio/confeitaria/` |
| 3 | **Mais hamburguerias e restaurantes** no portfólio | ✅ feito: Brasa Smash (hamburgueria), Cantina Nonna Lia (restaurante com reserva de mesa), Tempero de Casa (marmitaria) | `portfolio/smash/`, `portfolio/cantina/`, `portfolio/marmitaria/` |
| 4 | **Preços menores**: 397 / 697 / 999, número cheio, sem vírgula, com tamanho de letra que valorize o número | ✅ feito no protótipo | `redesign/index.html`, `precos.md` |

## Notas
- **Bolo:** o código do site antigo da Maison Rosé (subdomínio) não está em nenhum repositório acessível, então foi feita uma demo nova neste repositório.
- **Base compartilhada:** as quatro demos novas usam o mesmo motor de cardápio + sacola + WhatsApp (`portfolio/assets/pedido.js` e `pedido.css`). Cada loja só muda os dados (`window.LOJA`) e o visual. Isso baixa as horas de um projeto Complete (ver `precos.md`).
- Todas as demos: marca fictícia, faixa "Demonstração da Feitiva", `noindex`, sem fotos de terceiros (arte em CSS), pedidos vão para o WhatsApp da Feitiva.
- **Mensalidades** mantidas (R$ 49 / 79 / 109): ficam entre 11% e 12% do preço de criação, proporção equilibrada.
