# Estratégia de URLs, canonical e indexação (redesign `novo/`)

Situação atual, mantida nesta tarefa:

- **Produção:** o site em produção fica na raiz (`https://feitiva.com.br/`), a partir dos arquivos da raiz da `main`. Não foi alterado.
- **Staging:** fica em `https://feitiva.com.br/novo/`. Todas as páginas têm `<meta name="robots" content="noindex">` e não têm `canonical`. Assim o staging não compete com a produção nos buscadores.

## Plano para a promoção, que depende de autorização humana

1. **Destino das URLs:** o conteúdo de `novo/` passa a ser servido na raiz. As páginas novas ficam assim:
   - `/`
   - `/projetos/`
   - `/projetos/<slug>/`, com os slugs `consultorio-neuropsicologia`, `feitiva-clinic`, `maison-rose`, `na-chapa-burger`, `rose-nail-studio` e `kori`.
2. **Gerador:** em `tools/novo/build.py`, a constante `B` muda de `'/novo/'` para `'/'`. A saída também muda de `novo/` para a raiz, ou então o deploy publica `novo/` como raiz. Nada é escrito à mão.
3. **Indexação:**
   - remover `noindex` das páginas promovidas;
   - adicionar `<link rel="canonical" href="https://feitiva.com.br/...">` absoluto em cada página, igual ao `og:url`;
   - publicar `sitemap.xml`, que hoje não existe, e `robots.txt` apontando para ele.
4. **Redirecionamentos 301 no `.htaccess` da Hostinger:**
   - `/novo/` → `/` e `/novo/projetos/...` → `/projetos/...`, para quem guardou links do staging;
   - âncoras antigas da página única, como `#trabalhos`, `#produto` e `#processo`: não dá para fazer 301 de âncora. A home nova mantém os ids `#solucoes` e `#contato`, e os demais só caem no topo da página.
5. **Projetos em outros endereços:** `/portfolio/hamburgueria/`, `/portfolio/unhas/`, `/demos/kori/` e `maison-rose.feitiva.com.br` seguem como estão. Os estudos de caso apontam para eles como demonstração. Se aparecerem como conteúdo duplicado nos buscadores, recebem `noindex`. Isso fica para decidir em outra tarefa, porque são demos de marcas fictícias.
6. **Imagem de compartilhamento:** cada estudo de caso já tem o seu `og:image` absoluto. O da neuropsicologia não tem, porque não existe imagem pública que possa ser usada.

Nada deste plano foi aplicado. A raiz e o staging continuam como estavam.
