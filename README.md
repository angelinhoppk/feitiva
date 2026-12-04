# Maison Rosé ERP

Vitrine estática de encomendas e painel administrativo para uma confeitaria. O painel gerencia encomendas, capacidade, fichas e preços, estoque, fornecedores, compras e financeiro. A interface funciona em português brasileiro, com valores em reais e movimentos financeiros em centavos.

## Desenvolvimento

1. Instale Node.js com suporte a `node --test`.
2. Execute `npm test`.
3. Na raiz, execute `python -m http.server 8766 --bind 127.0.0.1`.
4. Abra `http://127.0.0.1:8766/` para a vitrine e `http://127.0.0.1:8766/admin/` para o painel.

Com as configurações vazias o painel roda com dados fictícios em memória. Para integração com Auth e PostgREST, configure uma instância descartável conforme o [guia de ambientes](docs/fei-002/FEI-002-J.md). Use a chave publicável nos dois arquivos de configuração. `site-config.js` também tem o campo público `WHATSAPP`.

## Arquitetura e banco

O painel usa `admin/data/demo.js` ou `admin/data/supabase.js`. O segundo acessa PostgREST com sessão em memória. O esquema em `supabase/migrations/` aplica RLS e concentra transições, reservas, estoque e movimentos financeiros em RPCs. `admin_users` define quem pode operar o painel. As RPCs públicas recebem pedidos, listam o catálogo publicado e consultam o acompanhamento. O PostgreSQL conserva os históricos de custos, caixa e estoque.

Em ambiente isolado, aplique migrações em ordem, valide o caminho desde a versão anterior com dados fictícios e valide também em banco vazio. O arquivo `supabase/tests/00_local_auth_shim.sql` serve apenas ao PostgreSQL descartável. Em Linux com Bash e binários PostgreSQL, `bash supabase/tests/run.sh` cria um banco descartável e executa SQL e concorrência. Os roteiros em `tests/admin/` e `tests/site/` indicam como rodar seus testes Chromium via CDP.

## Operação

- **Cliente** escolhe um produto e preenche formulário de encomenda. Quando a integração do site está ativa e o item é atendido pela RPC, a confirmação informa o código e a chave para a página Acompanhar pedido. Guarde ambos. A vitrine também oferece contato pelo WhatsApp.
- **Atendimento** cadastra ou abre um pedido, registra o orçamento e confirma depois da aceitação pelo cliente. A confirmação valida a capacidade e, quando o controle estiver habilitado, o estoque.
- **Produção** revisa a ficha, inicia a produção, marca como pronta e registra a entrega. A agenda mostra capacidade diária e datas fechadas.
- **Estoque** cadastra ingredientes, fornecedores e compras. Registre o recebimento com lote e validade, e use movimentos próprios para dar baixa ou corrigir erros.
- **Financeiro** registra saldo inicial, contas, pagamentos, reembolsos e estornos. Confira a conciliação antes de fechar um mês. Consulte relatórios gerenciais e exporte o resumo necessário.

## Preparação comercial

Para outra confeitaria, comece por uma instância isolada. Configure marca e contatos, catálogo, fichas, lotes iniciais, fornecedores, custos, capacidade, saldo inicial e administradores. Hospedagem, DNS, Supabase externo, configuração de segurança, comunicação externa e publicação exigem credenciais próprias e autorização. Planeje backup, restauração e treinamento antes de operar com dados reais.

O [checklist de liberação](docs/fei-002/RELEASE-CHECKLIST.md) registra os requisitos pendentes. O [guia de ambientes e recuperação](docs/fei-002/FEI-002-J.md) descreve backup, restauração, rollback e rotação.
