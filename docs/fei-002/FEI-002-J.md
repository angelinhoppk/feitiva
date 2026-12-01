# FEI-002-J · Integração e ambientes

## Entrega parcial

- O detalhe da encomenda no painel conectado permite escolher e revisar nove modelos de WhatsApp. O navegador abre o serviço somente pelo link expresso. Para rastreio, o texto usa o código público e orienta a usar a chave já recebida no site. Pedidos manuais seguem sem chave utilizável.
- O adaptador invalida renovação em andamento ao sair e descarta uma sessão provisória quando a checagem administrativa falha. As RPCs e políticas existentes continuam responsáveis pela autorização no banco.
- JavaScript com 35 testes aprovados, incluindo chamadas simuladas para falha na autorização, renovação concorrente com logout e geração dos textos. Nenhuma migração nesta fase.

## Ambientes

| Ambiente | Site e painel | Dados |
|---|---|---|
| Desenvolvimento local | HTTP em loopback e configurações vazias | Demonstração em memória no painel. A vitrine mantém o fluxo existente por WhatsApp. |
| Integração isolada | Cópia dos arquivos em diretório de trabalho, com URL local e chave publicável em `site-config.js` e `admin/config.js` | Supabase em loopback com seed fictício. PostgreSQL descartável também serve para verificar o SQL, com o shim exclusivo dos testes e sem PostgREST. |
| Produção futura | Artefato publicado expressamente autorizado, HTTPS, somente URL e chave publicável no cliente | Banco e contas exclusivos da confeitaria, políticas testadas, limites de abuso ativos e restauração ensaiada. |

Exemplo de valores para integração local em cada configuração, substituindo a chave fictícia pela chave publicável da instância local:

```js
{ SUPABASE_URL: 'http://127.0.0.1:54321', SUPABASE_ANON_KEY: '<chave-publicável-local>' }
```

O processo completo de integração exige um runtime de contêiner e a CLI. O painel requer um usuário sintético do Auth autorizado em `admin_users`. Em integração, faça teste de sessão e revogação, RLS por papel, catálogo, pedido público, capacidade, reservas, compra, caixa, publicação e rastreio. [Ambiente local do Supabase](https://supabase.com/docs/guides/local-development)

## Backup e recuperação

- Registre a versão do código e a última migração junto de cada backup. Guarde dump lógico do banco em armazenamento privado criptografado, incluindo configuração e registros de Auth conforme o método de backup da instância. Guarde também referências de configuração necessárias à recuperação. Segredos ficam no cofre da operação.
- Antes de migrações, restaure o dump em uma instância descartável, verifique associações históricas, contagens e saldos, teste login e RLS e rode a suíte. Em falha de migração, preserve os logs sanitizados, diagnostique a versão aplicada e prepare correção versionada. Para rollback da aplicação, use o artefato anterior compatível com o esquema.
- As imagens atuais ficam em `img/` e devem acompanhar o artefato do site. Se houver Storage no futuro, mantenha cópia dos objetos e das políticas. Para rodar rotação em uma instância autorizada, atualize a chave no cofre e nos consumidores, verifique o funcionamento com a nova configuração e então revogue a anterior.

## Pendências

Catálogo dinâmico por ID e opções, disponibilidade pública, proteção de abuso em todos os caminhos, rotação de chave de rastreio manual, central de notificações, gestão de imagens, restauração ensaiada, validação Auth/PostgREST e cobertura integral por papel seguem abertas. A loja mantém o modelo de uma confeitaria por instância. Reutilização exige uma instância separada até existir um projeto próprio de isolamento e migração de locatários.
