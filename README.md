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

## Escritório de agentes

Os agentes do Claude ficam em `.claude/agents/`, um arquivo para cada função. A regra de quem recebe cada pedido está no `CLAUDE.md`.
Para trocar o modelo de um agente, mude a linha `model:` no arquivo dele (`haiku`, `sonnet` ou `opus`).

## Como mudar um texto ou preço

1. Edite `tools/site/build.py`.
2. Rode `python3 tools/site/build.py` (precisa do pacote Pillow).
3. Suba também os arquivos gerados: `index.html`, `404.html`, `sitemap.xml`, `projetos/` e `privacidade/`.

Não edite os HTML gerados, porque a próxima execução apaga a mudança.

## Formulário

Os pedidos são gravados na tabela `ft_leads` do Supabase. A chave no código é pública e só permite gravar.
Nenhum aviso é enviado quando chega um pedido.
