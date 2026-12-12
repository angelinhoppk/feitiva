# Feitiva — Resultado do redesign até aqui

> 2026-12-12 · Tudo fica em `/redesign/` (noindex e fora do robots). O site no ar continua igual.

## Pronto
| Fase | Entrega | Onde |
|---|---|---|
| 01–02 | Auditoria e correções comerciais | `auditoria.md` |
| 03 | Referências | `referencias.md` |
| 04 | Design system, fontes gratuitas locais | `design-system.md`, `redesign/assets/tokens.css` |
| 05 | Wireframes | `wireframes.md` |
| 06–07 | Header e hero com a demonstração conectada (12 s, 5 segmentos, pausa e reinício) | `redesign/index.html`, `redesign/assets/hero.js` |
| 08 | Home completa: problemas (abas com o "antes e depois"), projeto real, playground de demos, portfólio (3 projetos), soluções com matriz e planos, estúdio, processo (etapas clicáveis com entregável), FAQ, formulário de orçamento e rodapé | `redesign/index.html`, `redesign/assets/home.js` |
| 09 | Página de projetos: filtros por tipo e segmento gerados dos dados, contagens que respeitam o outro filtro, URL compartilhável (`?tipo=sistema&segmento=saude`), grade ou lista, clientes primeiro, conceitos identificados, CTA no fim | `redesign/projetos/` |
| 12 (parcial) | Formulário novo: nome + WhatsApp **ou** e-mail, máscara de telefone, erros específicos, anti-duplicado, honeypot, origem e UTMs, aviso de privacidade. Envia para `form.endpointUrl` quando houver; **sem endpoint, abre o WhatsApp com a mensagem pronta** (não depende mais do app de e-mail) | `redesign/assets/home.js` |
| 15 | Sem rolagem horizontal em 320, 360, 375, 390, 412, 430, 768, 1024, 1366, 1440, 1920 e 2560 px | testado com Playwright |
| 16 | axe (WCAG 2.2 A/AA): **0 violações** nas duas páginas com movimento reduzido. Abas com teclado (setas, Home, End), foco visível, menu com ESC e foco preso | testado |

| Prioridades 1–4 | Barbearia refeita; 4 demos novas (Maison Rosé, Brasa Smash, Cantina Nonna Lia, Tempero de Casa) no playground e na página de projetos; preços 397 / 697 / 999 | `prioridades.md` |

Capturas: `capturas/demo-*-{390,1440}.jpg`, `capturas/redesign-home-{390,1440}.jpg`, `capturas/redesign-projetos-{390,1440}.jpg`, `capturas/redesign-hero-{390,1440}.jpg`.

## Decisões tomadas sem perguntar (orientação: escolher a melhor opção sem custo)
- **Fontes gratuitas** (OFL).
- **Preços** de `precos.md` aparecem na seção de investimento do protótipo. Ainda são proposta.
- **Projeto real:** o caso de neuropsicologia é mostrado sem nome e sem depoimento, igual ao site atual, com uma tela desenhada (não é captura do sistema real) e o botão para a demo com dados fictícios.
- **Depoimentos:** não há nenhum autorizado, então a seção não existe. Nada foi inventado.
- **Na Chapa** passou a ser classificada como Website + Sistema, porque tem painel da loja.
- **Barbearia Navalha** entrou no portfólio como conceito (a demo já estava publicada).
- **Maison Rosé** voltou como demo nova (`/portfolio/confeitaria/`), já que o código antigo não estava acessível.
- **FAQ:** as respostas usam só o que já está no site e em `precos.md`.

## Pendente antes de publicar (precisa de você ou de custo)
1. **Confirmar preços** (`precos.md`): 397 / 697 / 999. O Complete a 999 fica em 1,4× o custo; precisa caber em ~15 h.
2. **Autorização da cliente de neuropsicologia** para estudo de caso completo e depoimento.
3. **Envio do formulário para um banco** (Supabase): hoje vai pelo WhatsApp. Criar o projeto e a tabela não tem custo no plano gratuito, mas não fiz sem a sua liberação.
4. **CMS e CRM (fases 13–14):** dependem do mesmo Supabase.
5. **Estimador de orçamento (fase 11)** e **analytics GA4/GTM (fase 18):** não feitos. O GA4 precisa da sua conta.
6. **Estudos de caso no novo visual** (Clara, Barbearia e os já existentes): a página de projetos aponta para os casos atuais.
7. **Publicação (fase 20):** trocar a raiz pelo `/redesign/`, criar 301, 404 própria, sitemap e canônicas. Só com a sua ordem.
8. **Testes em celular real** e Lighthouse (não disponível nesta sessão).
