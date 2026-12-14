# Clara Odontologia · revisão de 2026-12-12 (após a revisão do Codex de c2f9006)

Tudo foi feito localmente:
- **worktree:** `C:/Users/ninot/clara-auditoria`;
- **branch:** `fix/clara-2026-12-12`, criada a partir de `origin/demo/clara-odontologia` (`de8030d`).

A worktree da auditoria da Feitiva não mudou de branch. Não houve push, deploy, envio de dados nem mensagens.

## Versão conferida
- **Fonte:** `origin/demo/clara-odontologia`, `de8030d` ("abas da ficha funcionando…", 2026-12-07 16:08:16).
- **Build:** `origin/deploy/clara`, `f6a4179` ("build: abas da ficha", 2026-12-07 16:08:21).
- **Site no ar:** `https://clara.feitiva.com.br/` serve `assets/index-W-0q5ieB.js`, o mesmo arquivo de `f6a4179`. Conferido só com leitura (GET).

## Achados e correções

### Site público
1. **"Agendar" no cartão Implante mantinha "Avaliação" no formulário.** Os cinco cartões só tinham `href="#agendar"`.
   - **Agora:**
     - cada cartão (Limpeza, Clareamento, Implante, Alinhadores, Canal) escolhe o próprio tratamento;
     - rola até o formulário (sem animação com movimento reduzido);
     - leva o foco ao campo Tratamento.
   - **Nomes acessíveis:** "Agendar limpeza", "Agendar implante" etc. Antes eram cinco "Agendar →" iguais.
   - Depois de um pedido simulado, escolher outro cartão volta ao formulário.
2. **CPF e coleta real:** o formulário enviava nome, CPF, e-mail e WhatsApp para a Edge Function, que grava na base.
   - **Agora o padrão é simulação:**
     - sem CPF e sem Turnstile;
     - aviso de demonstração **antes dos campos**;
     - botão "Preencher com dados fictícios" (`Paciente Fictício`, `paciente@example.com`, `(11) 90000-0000`, próximo dia útil);
     - resultado "Pedido simulado…" com foco no aviso, sem nenhuma requisição.
   - **Erros:** o foco vai ao primeiro campo inválido, que recebe `aria-invalid` e `aria-describedby`.
   - **Contrato preservado:** com `VITE_ENVIO_REAL=true`, o envio real (CPF, consentimento, Turnstile, Edge Function) segue idêntico e coberto pelos testes antigos. O backend não foi tocado.
3. **Itens fictícios ou de modelo removidos:**
   - **contatos:** WhatsApp fictício (`5511900000000`, no topo e no botão flutuante), "[Endereço] · [Cidade]", "[horário]", placeholder do mapa;
   - **dentista:** "CRO-SP [NÚMERO]", "[Texto curto da dentista…]", retrato placeholder;
   - **bairro:** "Consultório em [SEU BAIRRO]";
   - **conteúdo de modelo:** convênios "[Convênio 1…3]", depoimentos "[Depoimento real…] — [Nome], [bairro]", "Antes e depois" com blocos de foto inexistente;
   - **vitrine (/planos):** "[PREÇO]" e "[MENSALIDADE]";
   - **demonstração:** o texto do rodapé diz que a clínica é fictícia.
4. **Acesso recíproco:**
   - faixa de demonstração no topo ("Clínica fictícia criada pela Feitiva…") com "Testar o painel da clínica" e "Voltar à Feitiva";
   - link "Painel da clínica" no menu, no topo e no rodapé;
   - no painel, "Ver o site da clínica" e "Feito por Feitiva".
5. **Privacidade e cookies:**
   - **Antes:** os textos falavam em CPF, "[PRAZO]", "[E-MAIL DO ENCARREGADO]", WhatsApp e "não vendemos nem compartilhamos".
   - **Agora:** descrevem só o que a demonstração faz:
     - formulário simulado;
     - painel numa base de teste **aberta**, com o aviso de não digitar dados reais;
     - `localStorage` só com a escolha de cookies;
     - Google Fonts e Unsplash como terceiros;
     - para dúvidas, um link para a política da Feitiva.
   - **Sem invenção:** nenhum prazo, contato ou garantia inventado.
   - **Cookies:** o aviso pedia consentimento para "estatística" e "marketing", mas nenhum script dessas categorias é registrado (`registrarScript` não é chamado). O texto agora diz isso. A mecânica de consentimento continua para uso futuro.
6. **Fotos:** as 4 fotos do Unsplash foram conferidas em 2026-12-12 (página, fotógrafo, licença "Free to use" e id da imagem); detalhes em `CREDITOS-FOTOS.md`.
   - **Limpeza e Canal:** não tinham foto conferida e mostravam "Foto ilustrativa: …"; agora usam um bloco tipográfico decorativo.
   - **Créditos:** o rodapé mantém o crédito de cada foto e ganhou o link da licença.
7. **Títulos e estrutura:**
   - título de aba por página;
   - um `<main>` por página;
   - `nav` nomeada;
   - logo como link real para `/` (era `href="#"`);
   - contorno de foco visível;
   - aviso de cookies como região, com a fonte do site.

### Painel
8. **Menu a 320×720:** a barra lateral virava um bloco de cerca de 436 px antes da agenda.
   - **Agora:** abaixo de 768 px vira uma barra de cerca de 65 px, com marca, "Demonstração · dados fictícios" e botão Menu (`aria-expanded`, `aria-controls`).
   - **Comportamento:**
     - o menu abre abaixo da barra;
     - Tab entra nos links;
     - Escape fecha e devolve o foco ao botão;
     - trocar de tela fecha o menu.
   - O aviso fictício e a identidade (Clara · Painel, Feitiva) continuam visíveis.
9. **Títulos por tela:** "Início · Painel da Clara (demonstração)", "Agenda · …", "Pacientes · …", "Financeiro · …", "Relatórios · …". A ficha usa "<nome> · Ficha · …".
10. **Ações repetidas com nome próprio:**
    - "Abrir ficha de <nome>, consulta das HH:MM";
    - "Confirmar: <nome>, HH:MM";
    - "Confirmar horário do pedido de <nome>, <data>";
    - "Chamar <nome> no WhatsApp (abre em nova aba)";
    - na agenda: "Confirmar consulta de…", "Remarcar consulta de…" (com `aria-expanded`), "Marcar falta de…" e "Cancelar consulta de…".
11. **Abas da ficha:**
    - padrão WAI-ARIA: `tablist` nomeado, `aria-controls`, `tabpanel` ligado à aba;
    - tabindex móvel;
    - setas, Home e End trocam de aba e levam o foco.
12. **Relatórios:**
    - "Faltas" e "Origem dos pedidos" dizem o mês ("Mês: dezembro de 2026"), ao lado de "Todos os períodos" e "Situação de hoje";
    - a troca de mês é anunciada (`aria-live`);
    - a barra de mês quebra linha (antes estourava 3 px a 320).
13. **Calendário a 320:** "Fechado" e "4 consultas" eram cortados.
    - Abaixo de 560 px a célula mostra só o dia e os marcadores.
    - "Fechado" e o nome do feriado entraram no nome acessível do dia.

### Já existente, corrigido à parte
14. **Arquivos com o mesmo nome:** `src/painel/Financeiro.tsx` (tela) e `src/painel/financeiro.ts` (cálculos) só diferem em maiúscula/minúscula.
    - No Windows, que não distingue as duas, `./Financeiro` abria os cálculos.
    - Por isso o `tsc` falhava e 2 testes do Financeiro já falhavam antes desta rodada.
    - O arquivo de cálculos virou `calculosFinanceiro.ts`.

## Testes
- **`npx vitest run`:** 172/172 em 25 arquivos.
  - **Antes:** 154 passavam e 2 falhavam, pela colisão de nomes.
  - **Novos:**
    - `src/site/Simulacao.test.tsx`: sem CPF, aviso antes dos campos, dados fictícios sem rede, foco, os 5 cartões e ausência de placeholders;
    - `src/painel/acessibilidade.test.tsx`: menu, Escape, foco, títulos e abas por teclado.
- **`npx tsc --noEmit`:** sem erros.
- **`node tests/local/navegador.mjs`:** 84/84.
  - **Ambiente:** Chrome headless, Supabase falso, rede externa bloqueada (fontes, Unsplash, Turnstile, `supabase.co`, `wa.me`).
  - **Larguras:** 320, 390, 768, 1024 e 1440.
  - **Site:**
    - sem rolagem horizontal;
    - sem placeholders;
    - os 5 cartões por teclado;
    - simulação sem nenhuma requisição de escrita.
  - **Painel, nas 5 telas:**
    - sem estouro;
    - títulos distintos;
    - barra compacta abaixo de 768 px (65 px; conteúdo a partir de 85–108 px);
    - menu por teclado.
  - **Ficha e Início:** 5 abas por seta; links "Abrir ficha" distintos.
  - **Agenda:** confirmação de pedido contra o mock (RPC `confirmar_pedido`).
- **Visual:** conferido no navegador a 320 (topo, cartões, formulário, menu aberto) e numa largura média.

## Limitações e pendências
- **Base de teste aberta:** no painel aberto, a chave anônima pode ler, gravar e **apagar** as tabelas de teste (`supabase/demo/demo_sem_login.sql`). A limpeza é manual (`select clara.resetar_demo()`); não achei agendamento automático, embora um comentário em `Rotas.tsx` fale em "resetados todo dia". O aviso de privacidade diz para não digitar dados reais. Fechar isso exige mudança no backend, que ficou fora desta rodada.
- **CPF no painel:** a ficha continua mostrando o CPF dos pacientes fictícios, que vem da base de teste (contrato do backend).
- **Nome da dentista:** "Dra. Clara Ribeiro" continua no painel como usuária fictícia da demonstração, marcada como "(fictícia)". Não criei nenhuma identidade nova.
- **Foto do clareamento:** a página no Unsplash também cita "Dr Farid Sharifi"; falta conferir se é crédito adicional.
- **`/landing`:** sem as seções de modelo, ficou igual a `/`. Continua existindo para os links antigos, e a vitrine passou a ter dois cartões (Site e Site com painel).
- **Não feito:** leitores de tela reais, aparelhos reais e rede real. A publicação é um novo build no `deploy/clara`, que fica para depois da sua aprovação, assim como os envs do build de produção: `VITE_ENVIO_REAL` fica fora, e `VITE_DEMO_ABERTA=true` continua.
