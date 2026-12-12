# Feitiva — Wireframes da home (fase 05)

> 2026-12-12 · Ordem do masterplan §05. D = desktop 1440, M = mobile 390. A coluna "Responde" diz a dúvida do visitante que a seção resolve. O protótipo navegável do header e do hero está em `redesign/index.html`.

## Header
```
D  FEITIVA.   Projetos  Soluções  Demonstrações  Estúdio        [Solicitar orçamento ↗]
M  FEITIVA.                                         [Orçamento]  [≡]
   (ao rolar no M: barra inferior fixa e discreta → "Solicitar orçamento ↗")
```
Sem numeração. Transparente no topo e translúcido ao rolar. O menu mobile ocupa a tela inteira, fecha com ESC e prende o foco do teclado.

## 1. Hero · Responde: o que fazem?
```
D  ┌──────────── 5 col ────────────┐ ┌──────────── 7 col ─────────────────┐
   │ ESTÚDIO DIGITAL · SITES E…    │ │  [celular]  ── linha âmbar ──▶ [painel] │
   │ Seu negócio,                  │ │  serviço → horário → enviado    novo item│
   │ conectado.                    │ │                                 CONFIRMADO│
   │ subtítulo                     │ │  ⏸  ↺   Barbearia · Restaurante · Clínica…│
   │ [Solicitar orçamento ↗] [Testar demonstração →]                       │
   └───────────────────────────────┘ └────────────────────────────────────┘
M  texto em cima → demo empilhada (celular grande, painel recortado embaixo)
   → seletor de segmento rolável na horizontal
```
O primeiro quadro é estático e já bonito antes do JS. A animação tem 12 s, pausa fora da tela e respeita a preferência de reduzir movimento.

## 2. Problemas · Responde: serve pra mim?
```
D  Quanto da sua rotina ainda depende de mensagens?
   ┌ lista de 4 dores (1 col) ┐  ┌ "antes → depois" da dor escolhida (2 col) ┐
M  dores em abas horizontais → painel "antes/depois" embaixo
```

## 3. Projeto real · Responde: já fizeram de verdade?
Fundo grafite. Neuropsicologia com painel grande e celular sobreposto, lista de funções em mono, [Testar o painel] e [Quero algo semelhante]. *Depende da autorização da cliente (decisão pendente). Até lá, usar só a demo com dados fictícios e não citar nome.*

## 4. Demonstrações (Playground) · Responde: posso experimentar?
Grade de 3 × 2 no D e rolagem horizontal no M. Cada demo tem um selo fixo de "Demonstração · dados fictícios" e os botões [Abrir lado cliente] [Abrir painel]. Começa com as demos que já existem: barbearia, hamburgueria, odontologia, manicure, neuropsicologia e Kōri.

## 5. Portfólio · Responde: qual o nível?
Só 3 projetos na home, cada um com a sua direção de arte, e o link "Ver todos os projetos →".

## 6. Soluções e investimento · Responde: o que contratar? Cabe no orçamento?
3 colunas (Websites · Sistemas · Soluções integradas) com uma matriz de "incluído / opcional / sob escopo". Embaixo vêm os planos de `precos.md` (aguardando confirmação) e o estimador (fase 11).

## 7. Depoimentos · Responde: posso confiar?
*Só com depoimento autorizado. Enquanto não houver, a seção fica oculta.* Sem placeholder e sem texto inventado.

## 8. Estúdio · Responde: quem são?
Texto do masterplan §11, canais de contato e (opcional) foto real.

## 9. Processo · Responde: como funciona?
São 5 etapas ligadas por uma linha de progresso. No D a linha é horizontal e o entregável aparece ao rolar; no M ela é vertical. Também dá para escolher a etapa clicando.

## 10. FAQ · Responde: quais os riscos e as condições?
Acordeão com `<details>`, perguntas reais (prazo, revisões, propriedade dos arquivos, cancelamento, hospedagem).

## 11. Orçamento · Responde: como começo?
Formulário integrado (fase 12) à esquerda e alternativa de WhatsApp à direita. No M, o formulário vem primeiro e o WhatsApp vira um link abaixo.

## 12. Rodapé
Fundo grafite. "Vamos criar algo juntos?", 4 colunas e a assinatura FEITIVA em tamanho grande.
