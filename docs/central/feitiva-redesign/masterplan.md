# Feitiva — Masterplan de redesign

> Documento de direção recebido em 2026-12-11. Executar **por fases**, com validação visual e funcional entre elas. Nunca tudo de uma vez.

**Objetivo:** transformar a Feitiva em um estúdio digital com qualidade visual internacional (nível Awwwards / CSSDA / FWA), alto potencial de conversão e conteúdo gerenciável por CMS.

Duas metas simultâneas: **excelência visual** e **excelência comercial** (convencer empresários a contratar). Um site premiável precisa de uma ideia criativa própria; animações e tipografia bonita sozinhas não bastam.

---

## 01. Direção criativa — *Everything Connected*

A grande ideia: mostrar como tudo se conecta — site público, consumidor, pedido, agenda, painel, financeiro, automações. O visitante vê uma ação de um consumidor virar informação dentro de um sistema empresarial. **O site demonstra o que a Feitiva vende.**

Personalidade (0–10): Sofisticação 10 · Minimalismo 8 · Tecnologia 9 · Criatividade 10 · Clareza 10 · Interatividade 9 · Humanização 8 · Exclusividade 10 · Agressividade comercial 4 · Exagero visual 2.

Referências de pesquisa (não copiar; a Feitiva cria linguagem própria): Apple (narrativa de produto), Linear (demos de software), Stripe (comunicar tecnologia), Vercel (precisão), Locomotive (direção criativa), Active Theory (imersão), Studio Freight (editorial), Resn (experimentação), Awwwards, Framer (movimento de interfaces).

## 02. Design system

### 2.1 Paleta
| Cor | HEX | Uso |
|---|---|---|
| Porcelain | #F3F2EE | Fundo principal |
| Ivory | #FAF9F6 | Superfícies elevadas |
| Carbon | #1B1C1E | Títulos e botões |
| Graphite | #292A2D | Seções escuras |
| Ink | #101113 | Fundo de demonstrações |
| Amber | #E0891F | Identidade e interações |
| Deep Amber | #A85A0B | Destaques com contraste |
| Stone | #76746F | Secundários |
| Border | #DCDAD4 | Divisórias |
| White | #FFFFFF | Contraste |

Distribuição: 60% claros neutros · 25% grafite/tipografia/seções escuras · 10% imagens e interfaces · 5% âmbar (uso estratégico).

### 2.2 Tipografia
| Função | Premium | Gratuita |
|---|---|---|
| Títulos | Neue Montreal | Manrope |
| Editorial | Editorial New | Instrument Serif |
| Texto | Suisse International | Inter |
| Técnico | Neue Montreal Mono | IBM Plex Mono |

Verificar licenças antes de usar as comerciais. Escala (desktop / mobile): especial 112–144 / 48–64 · H1 80–104 / 42–54 · H2 60–80 / 36–44 · H3 32–44 / 25–32 · texto 18–21 / 16–18 · secundário 15–17 / 15–16 · legenda 12–14 · botão 15–17 / 16. Tipografia fluida com `clamp()`, quebras de linha ajustadas.

### 2.3 Grid e espaçamento
12 col desktop · 8 tablet · 4 mobile. Escala 4/8/12/16/24/32/48/64/96/128/160. Margens e distâncias padronizadas, espaçamento responsivo, sem vazio sem função, assimetria intencional, alinhamento óptico, linhas padronizadas, **menos cards convencionais, menos bordas arredondadas**.

## 03. Header
Problemas: numeração excessiva, pouca personalidade, sem CTA persistente no mobile, item Estúdio inadequado, botão principal pouco convidativo.

Navegação: FEITIVA. (home) · Projetos · Soluções · Demonstrações · Estúdio · **Solicitar orçamento ↗**.

Comportamentos: transparente no topo; translúcido legível ao rolar; altura reduz após 1ª seção; indicador animado de página ativa; contraste automático sobre fundo escuro; hover com deslocamento sutil; microinteração no ponto âmbar do logo; menu mobile tela cheia com entrada sequencial; ESC fecha; teclado completo; CTA acessível na rolagem mobile; remover numeração decorativa.

## 04. Hero — reconstrução completa (prioridade máxima)
Meta: o empresário pensar "se fazem isso no próprio site, quero ver o que fazem para minha empresa".

### 4.1 Texto
- Sobretítulo: `ESTÚDIO DIGITAL · SITES E SISTEMAS SOB MEDIDA` (alt.: `INDEPENDENT DIGITAL STUDIO · BRASIL`)
- Título: **Seu negócio, / conectado.** (testar também versão mais explícita comercialmente)
- Subtítulo: Criamos sites que recebem clientes e sistemas que organizam o que acontece depois. Agendamentos, pedidos, pagamentos e gestão em uma experiência integrada.
- Botões: [Solicitar orçamento ↗] [Testar demonstração →]
- Auxiliar: Desenvolvimento personalizado. Atendimento direto com quem cria seu projeto.

### 4.2 Animação (≈12 s)
1. **Cliente (0–2 s):** interface mobile; página de serviços; cliente seleciona serviço; botão fica âmbar.
2. **Solicitação (2–4 s):** calendário; horário selecionado; confirmação reage; partícula âmbar; interface abre espaço.
3. **Conexão (4–6 s):** linha âmbar percorre trajetória suave entre interfaces; painel administrativo surge; solicitação vira novo item.
4. **Gestão (6–9 s):** indicadores atualizam; agenda recebe compromisso; responsável confirma; status "confirmado"; cliente recebe resposta.
5. **Assinatura (9–12 s):** interfaces se afastam; conexão completa visível; mensagem "Do primeiro clique à gestão do negócio."

Visitante pode reiniciar ou interagir.

### 4.3 Requisitos técnicos
HTML/CSS/SVG/JS (GSAP se necessário); vetorial, sem vídeo pesado; easing natural; interação manual; pausa fora da tela; controle de pausa; `prefers-reduced-motion`; composição exclusiva mobile; não bloqueia navegação nem rolagem; sem tela de carregamento; **primeira imagem estática bonita antes do JS**.

### 4.4 Diferencial — seletor de segmento
Barbearia (corte) · Restaurante (hambúrguer) · Clínica (consulta) · Estética (procedimento) · Loja (produto). Conteúdo muda, linguagem visual se mantém. Pode virar a assinatura do site.

## 05. Arquitetura da home
Hero → Problemas → Projeto real → Demonstrações → Portfólio → Soluções e investimento → Depoimentos → Estúdio → Processo → FAQ → Orçamento → Rodapé.

Cada seção responde uma dúvida: o que fazem? · serve pra mim? · já fizeram de verdade? · posso experimentar? · qual o nível? · o que contratar? · cabe no orçamento? · posso confiar? · quem são? · como funciona? · riscos e condições? · como começo?

## 06. Problemas do cliente
Tirar "Duas metades do mesmo trabalho" do destaque (reaproveitar em serviços).

Título: **Quanto da sua rotina ainda depende de mensagens?**
1. Agendamentos perdidos — quando você responde, o cliente já foi a outro lugar.
2. Pedidos desorganizados — informações espalhadas em conversas, áudios, anotações.
3. Falta de presença profissional — Instagram sem serviços, preços e disponibilidade num só lugar.
4. Gestão manual — planilhas e conferências repetidas.

Interação: composição em duas partes; selecionar a dor mostra a transformação (mensagens → agenda centralizada; pedidos espalhados → painel de pedidos; informação desorganizada → site profissional; planilhas → relatórios automáticos). **Nada de 4 cards genéricos com ícones de biblioteca.**

## 07. Projeto real em destaque — consultório de neuropsicologia
Fundo grafite, tipografia clara, detalhes âmbar, painel grande com mobile sobreposto, movimento sutil na rolagem.

Texto: `PROJETO DE CLIENTE · SAÚDE` — **Um consultório. Uma operação integrada.** Site público + sistema privado para solicitações de consulta, horários e relatórios. Funcionalidades: agenda multi-período, pacientes, solicitações pelo site, controle de horários, relatórios individuais, histórico de versões, acesso restrito. [Testar o painel] [Conhecer o projeto]

Checklist: capturas em alta resolução; substituir o cartão verde com texto; visualizações desktop e mobile; problema inicial; decisões; resultado comprovável; depoimento **autorizado**; **só dados fictícios** na demo; botão "quero algo semelhante"; posicionar entre as primeiras seções.

## 08. Playground de demonstrações
"Feitiva Playground — explore aplicações desenvolvidas para situações reais do dia a dia."

Barbearia · Odontologia · Hamburgueria · Confeitaria · Nail Studio · Estética automotiva · Neuropsicologia · Cafeteria. Começar pelas que já existem.

Obrigatório: sem cadastro quando possível; dados fictícios; reiniciar; instrução rápida; botão "Quero um assim"; selo permanente de ambiente demonstrativo; links compartilháveis; mobile completo; lado cliente e admin; separação total de produção; nenhum pedido de demo chega a cliente real.

## 09. Portfólio
**Home:** só 3 projetos — Neuropsicologia, Na Chapa Burger, Clara Odontologia (ou outro destaque). Direção própria por projeto: Neuropsicologia (verde profundo, editorial), Na Chapa (amarelo, energético), Clara (branco, precisão), Rosé Nail (rosa, elegância), Kōri (cores vibrantes, movimento), Automotivo (cinematográfico, escuro).

**Página de projetos:** corrigir contador de sistemas; filtros gerados dinamicamente; filtro por segmento e por tipo; URL filtrada compartilhável; grade/lista; transições entre filtros; preservar filtro ao voltar; clientes primeiro; conceituais identificados honestamente; apresentações de produto no lugar de fotos genéricas; sem explicações repetitivas; proporções padronizadas; estados de carregamento/erro; CTA no fim.

**Estudo de caso:** identidade e nome · visual cinematográfico · segmento · tipo · problema · objetivo · estratégia · identidade visual · paleta/tipografia · processo · desktop · mobile · admin · funcionalidades · demo interativa · resultados comprovados · depoimento autorizado · tecnologias · prazo real · CTA "projeto semelhante" · próximo projeto. Conceituais explicam o desafio simulado, **sem resultados fictícios**.

## 10. Serviços e preços
Três produtos: **Websites · Sistemas · Soluções integradas** (matriz: site, mobile, WhatsApp, painel, banco, clientes, agendamento, relatórios, automação, suporte — incluído/opcional/conforme escopo).

Preços de partida (**REVISAR antes de publicar**): Lançamento R$ 497 + R$ 59/mês (só se a promoção ainda existir) · Essential R$ 890 + R$ 79 · Complete R$ 1.490 + R$ 99 · Sistemas sob consulta.

Especificar claramente: páginas, revisões, prazo, hospedagem, domínio, manutenção, alterações mensais, integrações, pagamento, custos extras, propriedade dos arquivos, cancelamento, responsabilidade pelo conteúdo, limites do suporte.

**Estimador de orçamento:** segmento → produto → funcionalidades → tamanho → faixa estimada → solicitar orçamento → registro no CRM. Regras de cálculo gerenciadas pelo CMS.

## 11. Estúdio — quem está por trás
História, motivação, pessoas, funções, especialidades, atendimento, filosofia, fotos autênticas (opcional), dados comerciais verificáveis, canais.

Texto inicial: "Somos um estúdio digital independente que desenvolve sites e sistemas personalizados para empresas brasileiras. Trabalhamos diretamente com cada cliente, entendendo sua rotina e criando ferramentas que se encaixam na maneira como seu negócio funciona. Da primeira conversa ao acompanhamento depois da publicação, você tem contato com quem desenvolve seu projeto."

Evitar clichês: "apaixonados por inovação", "transformamos sonhos", "revolucionamos", "próximo nível", "conectamos ideias ao futuro", "equipe multidisciplinar de especialistas renomados".

## 12. Prova social e credibilidade
E-mail contato@feitiva.com.br; suporte profissional; depoimentos legítimos; autorização dos clientes; avaliações verificáveis; resultados comprováveis; projetos publicados; como funcionam suporte e aprovação; política de privacidade; termos de uso; tratamento dos dados do formulário; canal para solicitações LGPD; demos identificadas; condições contratuais básicas.

**Proibido:** avaliações fictícias; depoimentos escritos em nome de clientes; logos de quem nunca contratou; números inventados; contadores falsos; escassez artificial; fotos geradas por IA como se fossem a equipe.

## 13. Processo
Manter 5 etapas: Descoberta (escopo) → Proposta (investimento, prazo, condições) → Design (prévia e aprovação) → Desenvolvimento (ambiente de testes) → Publicação e acompanhamento. Linha de progresso conectando as etapas; ao rolar, exemplos de entregáveis (proposta, wireframe, layout, prévia, site publicado, painel). Funciona por rolagem **e** seleção manual.

## 14. Formulário e conversão
Substituir o "preparar e-mail" (se depende do app de e-mail do visitante) por envio integrado.

Campos: Nome* · WhatsApp ou e-mail* (pelo menos um) · Empresa · Segmento · Tipo de projeto · Descrição · Faixa de investimento · Prazo.

Funcionalidades: validação em tempo real; máscara de telefone; erros específicos; envio sem recarregar; confirmação; anti-duplicado; anti-spam; rate limit; registro seguro no banco; notificação à equipe; CRM; origem da visita; projeto de interesse; UTMs; alternativa WhatsApp; aviso de privacidade.

Mensagem final: "Recebemos sua solicitação. Vamos analisar as informações e entrar em contato pelo canal que você informou." (prazo de resposta só se for cumprido sempre).

## 15. CMS administrativo (Supabase)
Arquitetura: site público ↔ camada de aplicação ↔ painel ↔ Supabase (Postgres, storage, auth) + CRM, notificações, publicação/cache, analytics.

- **Dashboard:** visitantes, origem, projetos e demos mais vistos, cliques WhatsApp, orçamentos, contatos, conversão, propostas, fechados, valor em negociação, conteúdo pendente, últimas alterações, erros do site — **só dados reais**.
- **Projetos:** criar, editar, duplicar, arquivar, restaurar, ordenar, destacar na home, categoria, segmento, descrição, imagens, vídeos, cores, links de demo, estudo de caso, depoimento autorizado, data de publicação, SEO, preview, rascunho, versões.
- **Páginas:** hero, títulos, botões, links, mídia, serviços, benefícios, ordem e visibilidade de seções, rodapé, institucional, FAQ, páginas por segmento — sempre via componentes prontos que preservam o layout.
- **Mídia:** upload, pastas, alt text, compressão, WebP/AVIF, recortes mobile, arquivos não usados, substituição, autoria/licença, limite de tamanho, preview, busca, bloqueio de arquivos inadequados.
- **Serviços:** nome, descrição, preço, mensalidade, prazo, incluídos, opcionais, limites, promoções, disponibilidade, destaque, ordem, regras do estimador.
- **CRM:** Novo contato → Qualificação → Conversa → Proposta → Negociação → Fechado → Em desenvolvimento → Entregue / Perdido. Campos: nome, empresa, WhatsApp, e-mail, segmento, origem, interesse, anotações, histórico, responsável, próxima ação, valor, motivo de perda, criado/atualizado.
- **Segurança:** login individual, 2FA, perfis (admin, comercial, dev, editor), permissões por módulo, RLS, validação no servidor, histórico de alterações, log de acessos, backups, versões, teste ≠ produção, credenciais seguras, proteção de dados, testes de autorização, retenção de dados.

## 16. Movimento
Durações: clique 100–150 ms · hover 180–250 · botões 200–300 · menus 350–500 · entrada de conteúdo 500–750 · transição de página 400–700 · apresentação de projeto 700–1000 · demo principal 8–12 s.

Desenvolver: revelação tipográfica, transição de páginas, entrada de imagens, mudança de cor entre seções, hover editorial, transição de filtros, indicadores animados, notificações simuladas, conexões vetoriais, desktop↔mobile, expansão de case, progresso, sucesso/erro, FAQ, logo, menu mobile.

**Proibido:** texto ilegível na rolagem, scroll sequestrado, vídeo com áudio automático, cursor gigante, partículas aleatórias, 3D sem função, gradiente roxo genérico, excesso de glassmorphism, botões flutuando, loading artificial, animação que atrasa conteúdo, efeito de digitação em tudo, carrossel automático incontrolável.

## 17. Mobile — projeto próprio
Hero exclusivo; demos legíveis; tipografia sem quebras estranhas; toque confortável; uso com uma mão; menu tela cheia; CTA discreto persistente; recortes próprios; animações simplificadas; nada dependente de hover; formulários com teclado virtual; safe areas; paisagem; sem scroll horizontal; demos por toque.

Larguras de teste: 320, 360, 375, 390, 412, 430, 768, 1024, 1366, 1440, 1920, 2560.

## 18. Performance, SEO, acessibilidade
Metas internas: Lighthouse perf desktop 98+, mobile 95+, a11y 100, boas práticas 100, SEO 100; LCP ≤ 2,5 s; CLS ≤ 0,1; INP ≤ 200 ms; TBT < 150 ms.

- **Performance:** imagens otimizadas, lazy load, prioridade ao principal, fontes locais WOFF2, pouco JS inicial, code split por página, cache, compressão, capa em vídeos, demos progressivas, sem dependências inúteis, animações otimizadas, teste em rede lenta, RUM.
- **SEO:** título e description por página, URLs amigáveis, sitemap dinâmico, robots, canônicas, Open Graph com imagem própria, dados estruturados, headings semânticos, páginas por serviço e segmento, links internos, 404 própria, redirects, Search Console, SEO editável no CMS.
- **A11y:** WCAG 2.2 AA, contraste, teclado, foco visível, alt, controle de animação, leitor de tela, labels, erros anunciados, links e botões descritivos, zoom, testes manuais.

## 19. Analytics
GA4 + GTM com privacidade. Eventos: view_project, filter_projects, open_demo, complete_demo, select_segment, view_pricing, start_quote, complete_quote, click_whatsapp, generate_lead, form_error, view_case_study, faq_open. **Nunca** enviar nome, telefone, e-mail ou mensagem como parâmetro.

Perguntas a responder: segmento com mais interesse; projeto que gera mais contato; quantos testam sistemas; quantos chegam aos preços; botão que mais gera orçamento; campanha que mais vende; CAC; onde abandonam o formulário; mensagem de prospecção mais eficaz.

## 20. Rodapé
Seção grafite em grande escala: **Vamos criar algo juntos?** [Conversar sobre meu projeto ↗]. Colunas: Feitiva (Estúdio, Processo, FAQ, Privacidade) · Soluções (Websites, Sistemas, Automações, Integrações) · Projetos (Portfólio, Demonstrações, Estudos de caso, Segmentos) · Contato (WhatsApp, E-mail, Instagram, Atendimento). Assinatura tipográfica ampla FEITIVA; ponto âmbar reage sutilmente ao mouse.

## 21. Tecnologias
Astro, React, TypeScript, GSAP + ScrollTrigger, CSS moderno, SVG, Supabase/Postgres, GA4, GTM, GitHub, Playwright, Lighthouse. **Evitar migração completa** se o código atual permitir o redesign com qualidade; decidir após auditoria e conforme a hospedagem (Hostinger).

## 22. Ordem de execução
| Fase | Trabalho | Prioridade |
|---|---|---|
| 01 | Auditoria do código atual e backup | Crítica |
| 02 | Correção de erros comerciais existentes | Crítica |
| 03 | Pesquisa de referências | Alta |
| 04 | Direção criativa e design system | Crítica |
| 05 | Wireframes desktop e mobile | Crítica |
| 06 | Hero | Crítica |
| 07 | Protótipo das animações | Alta |
| 08 | Reconstrução da home | Crítica |
| 09 | Portfólio e estudos de caso | Crítica |
| 10 | Demonstrações interativas | Alta |
| 11 | Serviços e orçamento | Crítica |
| 12 | Formulário integrado | Crítica |
| 13 | CMS | Alta |
| 14 | CRM | Alta |
| 15 | Responsividade | Crítica |
| 16 | SEO e acessibilidade | Crítica |
| 17 | Performance | Crítica |
| 18 | Analytics | Alta |
| 19 | Testes funcionais e visuais | Crítica |
| 20 | Publicação controlada | Crítica |

**A versão atual fica no ar enquanto a nova é construída em ambiente separado.**

## 23. Critérios de lançamento
Em 5 s entendo o que a Feitiva vende? · Lembro da experiência no dia seguinte? · Identidade reconhecível sem logo? · Testo um produto rápido? · Vejo um projeto de cliente real? · Entendo os benefícios? · Tenho referência de investimento? · Peço orçamento fácil? · Sei quem cuida do meu projeto? · Entendo o processo? · Links funcionam? · Contagens dos filtros certas? · Demos funcionam? · Mobile com o mesmo acabamento? · Navego sem animações? · Acessível em rede lenta? · Formulário registra? · CMS atualiza sem código? · Métricas registram? · Segurança e permissões testadas? · Há uma razão concreta para escolher a Feitiva?

## 24. Metas de nota
Identidade 8→9,5 · Tipografia 8→9,5 · Hero 6→10 · Originalidade 6,5→9,5 · Interatividade 6→9,5 · Copy 5,5→9 · Portfólio 6,5→9,5 · Credibilidade 4,5→9 · Prova social 3→8,5 · Conversão 5→9,5 · Mobile 7→9,5 · Navegação 7→9,5 · Valor percebido 6→9,5 · Diferenciação 5,5→9,5 · **Geral 6,4→9,5**. Nenhum checklist garante prêmio; credibilidade depende de clientes e resultados reais.

## Decisão do diretor criativo
Manter nome, posicionamento, identidade editorial, off-white, grafite e âmbar. Reconstruir a experiência de navegação e apresentação de produtos. **Não** virar mais um site futurista com 3D e animações que escondem o serviço. O diferencial: uma vitrine onde o empresário experimenta o funcionamento futuro da própria empresa antes de pedir orçamento. **Começar pelo hero e pela demonstração integrada.**

---

## Decisões pendentes (precisam de resposta antes das fases indicadas)
- [ ] Preços R$ 497/890/1.490 e mensalidades ainda valem? Plano Lançamento ainda ativo? (antes da fase 11)
  - Regra definida em 2026-12-12: preço = **2× o custo** (lucro de 100%), com teto de **3× o custo** (lucro de 200%). Nunca abaixo do custo. Ex.: custo R$ 5 → preço R$ 10, no máximo R$ 15. Proposta calculada em `precos.md`: criação R$ 497 / 890 / 1.490 e mensalidade R$ 49 / 79 / 109.
  - Atualizado em 2026-12-12 pelo Angelo: criação **R$ 397 / 697 / 999** (número cheio, sem vírgula), mensalidades mantidas. Ver o alerta sobre o Complete em `precos.md`. Confirmar antes de publicar.
- [x] Fontes gratuitas ou licenciar as comerciais? → **gratuitas** (Manrope, Instrument Serif, Inter, IBM Plex Mono), sem custo; ver `design-system.md`.
- [ ] Cliente de neuropsicologia autorizou case e depoimento? (antes da fase 08/09)
