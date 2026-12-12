# Feitiva — Auditoria do site atual (fases 01 e 02 do masterplan)

> Data: 2026-12-12 · Branch: `feat/feitiva-redesign` · Escopo: fase 01 (auditoria, sem mudança visual) e fase 02 (só correções objetivas de baixo risco).
> Observação: o pedido citava `CLAUDE.md` e `memoria/licoes.md`, mas **nenhum dos dois existe no repositório** (nem na `main`). Segui as regras passadas no pedido (capturas só em 390 e 1440 px, relatórios em português).

## 1. Stack atual

| Item | Situação |
|---|---|
| Linguagem | HTML, CSS e JavaScript puros. Sem framework e sem etapa de build no deploy. |
| CSS / JS do site | `assets/site.css` (33 KB) e `assets/site.js` (11 KB, `defer`), mais `assets/js/config.js` (contatos e endpoint do formulário). |
| Gerador | `tools/novo/build.py` (Python) gera home, `/projetos/` e os estudos de caso a partir de uma lista `P`. **Ele está desatualizado:** o commit `5f9b30f` (Clara Odontologia no lugar da Maison Rosé) editou o HTML da raiz à mão, sem passar pelo gerador. Rodar o gerador hoje desfaria essa troca. |
| Fontes | Locais em WOFF2 (`assets/fonts/`): Cormorant Garamond e Albert Sans, com `preload`. Sem Google Fonts no site principal. |
| Dependências externas | Fotos do Unsplash na home (Clara e Kōri). GSAP, ScrollTrigger e Lenis via jsDelivr só em `demos/kori/`. Google Fonts só nas demos. |
| Back-end | Nenhum no site institucional. Demos com Supabase próprio (`portfolio/barbearia/supabase/`, Na Chapa com tabelas `nc_*`). |
| Publicação | Hostinger, servindo a raiz da `main`. `.htaccess` devolve 404 para `.git`, `docs`, `tools`, `README.md` e `.vercelignore`. Staging antigo em `/novo/` (fora do git, `Disallow` no robots). Subdomínios externos: `clara.`, `demo-psi.`, `maison-rose.feitiva.com.br` e `feitiva-clinic.vercel.app`. |
| Arquivos mortos | `assets/css/styles.css` e `assets/js/main.js` (site antigo) não são usados por nenhuma página. `README.md` descreve essa estrutura antiga. |

## 2. Mapa de páginas

| URL | Arquivo | Tipo | Indexável |
|---|---|---|---|
| `/` | `index.html` | Home (hero, "Duas metades", 6 projetos, como funciona, soluções, processo, contato) | sim |
| `/projetos/` | `projetos/index.html` | Índice com filtros | sim |
| `/projetos/consultorio-neuropsicologia/` | estudo de caso | cliente real | sim |
| `/projetos/feitiva-clinic/` | estudo de caso | produto em desenvolvimento | sim |
| `/projetos/na-chapa-burger/`, `/rose-nail-studio/`, `/kori/` | estudos de caso | conceito | sim |
| `/projetos/maison-rose/` | estudo de caso | conceito, **órfão** (saiu do índice e da home, continua no sitemap) | sim |
| `/portfolio/hamburgueria/` (+ `/painel/`) | demo Na Chapa | conceito | site sim, painel noindex |
| `/portfolio/barbearia/` (+ `/painel/`) | demo Barbearia Navalha | conceito | noindex |
| `/portfolio/unhas/` | demo Rosé Nail | conceito | noindex |
| `/portfolio/psicologia/` (+ `/painel/`) | redirecionamento para `demo-psi.feitiva.com.br` | — | noindex |
| `/demos/kori/` | demo Kōri | conceito | sim, sem canonical |
| `/demos/spa-kyama/` | site para a empresa real Spa Kyama | proposta de cliente | era sim → agora noindex |
| `/social/` | 17 imagens de posts do Instagram (2,2 MB) | não é página | arquivos públicos |
| `clara.feitiva.com.br` | demo Clara Odontologia (fora deste repo) | conceito | — |

## 3. Capturas

Em `docs/central/feitiva-redesign/capturas/`: `home-390.jpg`, `home-1440.jpg`, `projetos-390.jpg`, `projetos-1440.jpg` (site servido localmente). As fotos do Unsplash não aparecem porque a rede desta sessão bloqueia `images.unsplash.com`. Pela mesma razão, os links externos (subdomínios, Vercel) **não foram testados**.

## 4. Problemas encontrados

Gravidade: **crítica** (perde cliente ou passa informação errada) · **alta** · **média**. Status: ✅ corrigido nesta fase · ⏳ pendente.

### Comercial e conteúdo

| # | Problema | Onde | Grav. | Correção sugerida | Status |
|---|---|---|---|---|---|
| 1 | Filtro "Sistemas" mostrava 2, mas há 3 projetos com sistema (Neuropsicologia, Feitiva Clinic, Clara). Contagens eram fixas no HTML e não acompanharam a troca Maison → Clara. | `projetos/index.html:37` | alta | Corrigir o número e calcular as contagens no JS a partir de `data-cats`. | ✅ |
| 2 | Formulário de contato não envia nada: com `endpointUrl` vazio ele monta um `mailto:` e depende do app de e-mail do visitante (botão vira "Preparar e-mail"). No celular sem app configurado, o lead se perde. | `assets/js/config.js:22`, `assets/site.js:137` e `:168` | crítica | Envio integrado (Supabase/endpoint) com confirmação, anti-spam e WhatsApp como alternativa (fase 12). | ⏳ |
| 3 | Formulário exige empresa e e-mail; o masterplan pede "WhatsApp ou e-mail" e empresa opcional. | `index.html:136-141` | alta | Revisar campos junto com o item 2. | ⏳ |
| 4 | Menu com numeração decorativa (01…05). | `index.html:25` e `:30`, mesmo em todas as páginas | média | Remover na fase do header (mudança visual). | ⏳ |
| 5 | Item "Estúdio" aponta para `#estudio`, que é a faixa "Duas metades do mesmo trabalho" (lista de serviços), não uma seção sobre quem está por trás. | `index.html:25`, `:49` | alta | Criar a seção Estúdio real (fase 08) ou tirar o item até lá. | ⏳ |
| 6 | "Duas metades do mesmo trabalho" em destaque logo depois do hero. | `index.html:49-54` | média | Reaproveitar em Soluções, como manda o masterplan §06. | ⏳ |
| 7 | Clara Odontologia não tem estudo de caso: na home e no índice o link sai direto para o subdomínio, e o "próximo projeto" do Feitiva Clinic também, quebrando a navegação entre casos. | `index.html:60-61`, `projetos/index.html:41`, `projetos/feitiva-clinic/index.html` (link "Próximo projeto") | média | Criar `/projetos/clara-odontologia/` (fase 09). | ⏳ |
| 8 | Maison Rosé ficou órfã: fora da home e do índice, mas a página existe e está no sitemap; o "próximo" dela ainda funciona. | `projetos/maison-rose/index.html`, `sitemap.xml:7` | média | Decidir: voltar ao índice ou tirar do sitemap e redirecionar. | ⏳ |
| 9 | Na Chapa aparece como "Website" e "Site · Pedidos", mas a descrição do índice fala em painel da loja ao vivo. Classificação inconsistente afeta os filtros. | `index.html:79`, `projetos/index.html:41` | média | Decidir se Na Chapa entra em "Sistemas"/"Integradas" (copy/classificação, não mexi). | ⏳ |
| 10 | Demo Spa Kyama usa nome, telefone e endereço de uma empresa real, sem selo de demonstração, e estava indexável, competindo com o site real da empresa. | `demos/spa-kyama/index.html:5` | alta | `noindex` (feito). Falta selo de "proposta/demonstração" ou tirar do ar até o cliente aprovar. | ✅ parcial |
| 11 | Demo Rosé Nail apontava "Quero um site assim" e o crédito do rodapé para `feitiva.vercel.app` (domínio antigo). | `portfolio/unhas/index.html:199`, `:383` | média | Apontar para `feitiva.com.br`. | ✅ |
| 12 | Demo Kōri indexável e sem canonical; formulário de newsletter responde "você está na lista" sem guardar nada. | `demos/kori/index.html:6`, `:871` | média | `noindex` + aviso de que é demonstração (decisão já prevista em `docs/central/estrategia-urls.md` §5). | ⏳ |
| 13 | Nenhum conteúdo enganoso no site principal: sem depoimentos, números, logos de clientes ou escassez. Projetos conceito estão identificados ("○ Projeto conceito") e as fotos do Unsplash têm crédito. | — | — | Manter. | ok |
| 14 | `build.py` desatualizado em relação à raiz (ver §1). Qualquer regeneração desfaz a troca Clara. | `tools/novo/build.py:38-46` | alta | Ou atualizar o gerador, ou aposentá-lo no redesign. Não rodei o gerador nesta fase. | ⏳ |

### SEO

| # | Problema | Onde | Grav. | Correção sugerida | Status |
|---|---|---|---|---|---|
| 15 | Título, description, canonical e OG existem em todas as páginas principais. Estudo de neuropsicologia sem `og:image` (decisão consciente, não há imagem pública). | `projetos/consultorio-neuropsicologia/index.html` | média | Criar imagem OG sem dados de pacientes. | ⏳ |
| 16 | `og:image` em WebP (`clinic-site.webp`): WhatsApp não mostra prévia em WebP (já foi motivo do commit `f8f49c6` na Na Chapa). | `index.html:13`, `projetos/index.html:13` | média | Gerar `og.jpg` 1200×630. | ⏳ |
| 17 | Sem página 404 própria. | `.htaccess` | média | `404.html` + `ErrorDocument 404`. | ⏳ |
| 18 | Sitemap estático, sem `lastmod`, com a página órfã. | `sitemap.xml` | média | Gerar no build do redesign. | ⏳ |
| 19 | Dados estruturados só na home (`ProfessionalService`). | `index.html:19` | média | Adicionar `CreativeWork` nos casos (fase 16). | ⏳ |

### Acessibilidade

| # | Problema | Onde | Grav. | Correção sugerida | Status |
|---|---|---|---|---|---|
| 20 | Todas as `<img>` têm `alt`; formulário tem `label` em todos os campos, erros com `aria-invalid`/`aria-describedby` e status com `aria-live`. Link "pular para o conteúdo", foco visível âmbar e `prefers-reduced-motion` presentes. | — | — | Manter. | ok |
| 21 | Âmbar `#E0891F` sobre o fundo claro dá contraste 2,4:1. Hoje ele só aparece como texto em fundo escuro (6,3:1) ou em detalhes (ponto do logo); a contagem ativa dos filtros fica sobre botão escuro. O texto em âmbar sobre claro usa `--amber-ink` (5,7:1). | `assets/site.css:9` | média | Manter a regra no design system novo: âmbar puro só em fundo escuro ou decoração. | ok, regra |
| 22 | Na captura de 390 px aparecem grandes faixas vazias em "Como funciona" e "Soluções": o conteúdo depende da animação de entrada (`data-rv`) disparar na rolagem. Validar num celular real; se o observador falhar, o conteúdo some. | `assets/site.js` (bloco final de animações) | média | Garantir conteúdo visível sem JS/animação (fase 15). | ⏳ |

### Performance

| # | Problema | Onde | Grav. | Correção sugerida | Status |
|---|---|---|---|---|---|
| 23 | Home carrega 7 fotos do Unsplash de outro domínio (até 1600 px, q80), sem `srcset`. | `index.html:60-63`, `:89` | média | Hospedar versões WebP locais com `srcset`. | ⏳ |
| 24 | Imagem do índice da Clara sem `width`/`height` (risco de CLS pequeno, fica escondida). | `projetos/index.html:41` | média | Adicionar dimensões. | ⏳ |
| 25 | JS do site é pequeno e com `defer`; fontes locais com preload; imagens locais em WebP de 15–95 KB. Sem problema óbvio. | — | — | Manter. | ok |
| 26 | `social/` (2,2 MB) e arquivos do site antigo (`assets/css/styles.css`, `assets/js/main.js`) são publicados sem uso. | `social/`, `assets/css/`, `assets/js/main.js` | média | Mover `social/` para fora do deploy; apagar os arquivos antigos (confirmar antes). | ⏳ |

## 5. O que foi corrigido na fase 02

1. Contagem do filtro "Sistemas" (2 → 3) e contagens calculadas pelo JS (`projetos/index.html`, `assets/site.js`). Testado no navegador: filtro mostra os 3 projetos e o status "3 projetos".
2. Links da demo Rosé Nail para `feitiva.com.br` (`portfolio/unhas/index.html`).
3. `noindex` na demo Spa Kyama (`demos/spa-kyama/index.html`).

Não mexi em visual, layout, preços, copy estratégica nem no gerador.

## 6. Recomendação de stack

**Manter HTML/CSS/JS puros na Hostinger para o redesign do site público**, sem migrar para Astro agora. Motivos: o site é pequeno (8 páginas próprias), já tem fontes locais, JS leve e boa base de acessibilidade; a Hostinger serve estático sem configuração; o hero animado do masterplan é SVG/CSS/JS (GSAP opcional) e não precisa de framework.

Duas ressalvas:
- O CMS (fase 13) e o formulário integrado (fase 12) pedem Supabase de qualquer jeito. Se o conteúdo dos projetos vier do CMS, um gerador estático (o `build.py` atualizado, ou Astro só como build) passa a valer a pena. A decisão pode esperar a fase 13.
- Antes do redesign, escolher uma fonte de verdade: ou o HTML da raiz, ou o gerador. Hoje são as duas e já divergiram.

## 7. Decisões em aberto (do masterplan)

- [ ] Preços R$ 497/890/1.490 e mensalidades ainda valem? Plano Lançamento ainda ativo? (antes da fase 11)
- [ ] Fontes gratuitas ou licenciar as comerciais? (antes da fase 04)
- [ ] Cliente de neuropsicologia autorizou case e depoimento? (antes da fase 08/09)
