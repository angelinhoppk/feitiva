# Feitiva — Design system (fase 04)

> 2026-12-12 · Fonte de verdade em código: `redesign/assets/tokens.css`.

## Decisão: fontes gratuitas
Escolhida a opção **sem custo**, conforme a orientação de não gastar sem aprovação: **Manrope** (títulos), **Instrument Serif** (editorial), **Inter** (texto) e **IBM Plex Mono** (técnico). Todas com licença SIL OFL 1.1 (cópias em `redesign/assets/fonts/LICENSE-*.txt`), hospedadas no próprio site em WOFF2 com subconjunto latino (cobre acentos do português). Total: 236 KB, carregados sob demanda por peso. As comerciais (Neue Montreal, Editorial New, Suisse) ficam como possível troca futura: os tokens `--f-*` permitem trocar a fonte em um só lugar.

## Cor
| Token | HEX | Uso | Contraste |
|---|---|---|---|
| `--porcelain` | #F3F2EE | fundo principal | — |
| `--ivory` | #FAF9F6 | superfícies elevadas | — |
| `--carbon` | #1B1C1E | títulos, botões | 15,2:1 em Porcelain |
| `--graphite` / `--ink` | #292A2D / #101113 | seções escuras / fundo das demos | — |
| `--amber` | #E0891F | ação e conexão (5% da tela) | 7,0:1 em Ink · **2,4:1 em Porcelain** |
| `--amber-deep` | #A85A0B | texto âmbar sobre claro | 4,5:1 em Porcelain |
| `--stone` | #76746F | secundário (≥ 18 px) | 4,2:1 em Porcelain |
| `--stone-ink` | #5F5D58 | secundário em texto pequeno | 5,9:1 em Porcelain |
| `--stone-dark` | #A3A19B | secundário em fundo Ink | 7,3:1 |
| `--border` | #DCDAD4 | divisórias de 1 px | — |

Regras:
- **Âmbar só marca o que conecta ou pede ação.** Não serve para decorar.
- Botão âmbar leva texto Carbon (6,3:1), nunca branco (2,7:1).
- O âmbar puro nunca é usado como texto sobre fundo claro.

## Tipografia
| Papel | Fonte | Tamanho (390 → 1440) | Peso / entrelinha |
|---|---|---|---|
| Especial | Instrument Serif | 48 → 128 | 400 / 0,95 |
| H1 | Manrope | 42 → 100 | 600 / 1,0, tracking −0,03em |
| H2 | Manrope ou Instrument Serif | 36 → 72 | 600 / 1,05 |
| H3 | Manrope | 25 → 40 | 600 / 1,15 |
| Texto | Inter | 16 → 20 | 400 / 1,55 |
| Secundário | Inter | 15 → 16 | 400 / 1,5 |
| Legenda e dados | IBM Plex Mono | 13 | 400–500, caixa alta com tracking 0,08em |
| Botão | Inter | 16 | 500 |

Os tamanhos são fluidos, com `clamp()` nos tokens `--t-*`.

## Grade e espaço
- Grade de 12 colunas no desktop, 8 no tablet e 4 no mobile. A margem lateral é `--gutter` (20 → 48 px) e a largura máxima é de 1440 px.
- Escala de espaço `--s1…--s11` (4 → 160 px). Entre seções, o espaço vertical é `--s9` no mobile e `--s11` no desktop.
- Bordas retas (`--radius: 2px`). Cards só quando houver interação, e o padrão é linha de 1 px em vez de caixa.

## Movimento
Durações e curvas nos tokens `--d-*` e `--ease*` (masterplan §16). Com `prefers-reduced-motion`, todas vão a 0 e as animações em sequência mostram direto o estado final.

## Componentes base (a construir na fase 08)
Botão primário (Carbon), botão de ação (âmbar), link com seta, etiqueta mono de status (`PENDENTE`, `CONFIRMADO`), divisória, cabeçalho de seção (número mono + título), selo "Demonstração · dados fictícios".
