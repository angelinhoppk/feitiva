# Feitiva

Site institucional da Feitiva (feitiva.com.br) e as demonstrações que ele mostra.

## Onde fica cada coisa

```
tools/site/build.py          Gera as páginas: textos, preços, contatos, topo e rodapé
tools/site/privacidade.html  Texto da política de privacidade
assets/feitiva.css           Estilo do site
assets/feitiva.js            Menu do celular e formulário
assets/img/telas/            Capturas das demonstrações
portfolio/, demos/           Demonstrações, cada uma com o próprio código
.htaccess                    Redirecionamentos, segurança e página de erro (Hostinger)
```

## Como mudar um texto ou preço

1. Edite `tools/site/build.py`.
2. Rode `python3 tools/site/build.py` (precisa do pacote Pillow).
3. Suba também os arquivos gerados: `index.html`, `404.html`, `sitemap.xml`, `projetos/` e `privacidade/`.

Não edite os HTML gerados, porque a próxima execução apaga a mudança.

## Formulário

O campo "Quem te indicou?" vai no aviso por e-mail, no texto do WhatsApp e em `origin.indicacao` na tabela. Os valores do desconto ficam no começo de `tools/site/build.py`.

Os pedidos são gravados na tabela `ft_leads` do Supabase. A chave no código é pública e só permite gravar.
Nenhum aviso é enviado quando chega um pedido.
