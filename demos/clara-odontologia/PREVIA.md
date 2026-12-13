# Clara Odontologia • prévia local

Requer Node.js 26. Na pasta extraída, rode `node tests/local/mock-supabase.mjs 54419 dist-preview` e abra http://127.0.0.1:54419/ ou http://127.0.0.1:54419/painel. A demonstração usa dados fictícios em memória. Ao encerrar o servidor, as alterações somem. Não use esta compilação em produção.

Para recompilar em PowerShell, execute npm.cmd ci e depois:

```
$env:VITE_SUPABASE_URL='http://127.0.0.1:54419'; $env:VITE_SUPABASE_ANON_KEY='chave-falsa-local'; $env:VITE_DEMO_ABERTA='true'; npm.cmd run build -- --outDir dist-preview
```

Rode os testes em outro terminal sem variáveis VITE, com npm.cmd test -- --maxWorkers=2 --testTimeout=60000 --hookTimeout=60000.
Base local fb496ab. Imagens ilustrativas em public, com autores e links em CREDITOS-FOTOS.md.
A versão infantil exige a migração 0006_denticao_infantil.sql após a 0005 no banco PostgreSQL. Testes locais com banco simulado. Desmarcar como realizado devolve o tratamento a Planejado, preservando a anotação.
A migração 0007_dente_saudavel.sql deve ser aplicada após a 0006 antes de usar a nova opção no banco real. A reversão altera somente o estado do dente e mantém a nota.
