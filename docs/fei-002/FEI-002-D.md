# FEI-002-D — Acompanhamento público de pedidos

- Página responsiva `acompanhar.html`, com links no rodapé da loja e na confirmação de pedidos pelo sistema.
- Consulta `order_status_public(code, token)` por POST e exibe o status e a data prevista. O formulário informa campos vazios, consulta em andamento, credenciais inválidas e falha de serviço. A chave fica mascarada e o site não a inclui em URLs, logs ou armazenamento.
- Verificação local: `npm test` passou com 19/19. Chrome headless com RPC simulado passou nos cenários de configuração vazia, formulário vazio, navegação por teclado, carregamento, sucesso, credenciais inválidas, HTTP 502, privacidade e largura de 320 px.
- Pendente: validar a integração e o CORS em ambiente Supabase isolado. A configuração pública segue vazia. A ativação em produção depende do limite de requisições na borda previsto em FEI-002-C.
