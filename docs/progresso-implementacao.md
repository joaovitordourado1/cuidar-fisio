# Progresso da implementação

Atualize junto de cada mudança, com status, commit, validação e próximo passo. Confira o Git antes de retomar; este arquivo não substitui a inspeção do estado real.

- Base examinada: `refactor/english-naming`, commit `2dcf8ef`; `main` está em outro worktree em `1b16578`.
- Auditoria original: 35 achados e quatro lacunas em `auditoria-funcional.md`.
- Estado: etapa 1 de infraestrutura de testes em andamento. Nenhum dos 35 achados foi declarado resolvido.
- Próximo: concluir a etapa 1, revisar e integrar as branches empilhadas, preservando o outro worktree, e depois iniciar o isolamento do modo demonstração.
- Ambiente observado: Node 26.13.1; backend exige Node 22.12–22.x. PostgreSQL do Compose estava desligado. Validar com Node 22 antes de declarar checks oficiais concluídos.
- Cada branch funcional deve registrar aqui os testes reais executados, limitações e os achados resolvidos.

## Registro de execução

- `1221a55` (`docs/plano-estabilizacao`): plano, auditoria e orientações persistidos; README, contrato da API, arquitetura, apresentação, backlog, decisões e requisitos reconciliados com o estado atual.
- `test/functional-workflow-harness`: branch iniciada sobre a base de documentação, temporariamente empilhada sobre `refactor/english-naming`; `main` permanece em outro worktree, não foi alterada. A integração prevista ainda precisa ser revisada e concluída antes de integrar esta branch.
- Verificações na base com Node 22.23.3: testes frontend (3) e backend (13), typecheck frontend e builds frontend/backend passaram; `bash -n subir` passou. Integração com PostgreSQL não foi executada: a porta 55432 pertence ao container `cuidar-qa-dot-db-1`. Não alterar esse container; criar banco de testes isolado em outra porta.
- Primeiro commit do harness: Vitest, Testing Library e jsdom configurados; dois testes de interação do diálogo passaram. O comando separado é `npm run test:components`.
- Pendências da etapa 1: fixtures Playwright e banco isolado, CI, integração da base e PR; registrar resultados antes de declarar etapa concluída. Os 35 achados permanecem pendentes.

- Testes de integração iniciais: 43 de 53 passaram; falhas de agenda e recorrência decorreram de datas fixas já passadas. Os dois testes agora fixam seu relógio no contexto de teste; 53 de 53 passaram em PostgreSQL `cuidar_test` descartável, na porta dinâmica 32768, sem tocar no container da porta 55432.
- `npm audit --omit=dev`: 3 vulnerabilidades de produção apontadas nas dependências existentes (Next.js/PostCSS/sharp; 1 crítica, 2 altas). Atualização e nova auditoria pendentes; não significa que a exploração seja possível neste aplicativo.

- Fixtures E2E: Playwright executa frontend e API reais com duas contas e paciente fictícios, em PostgreSQL descartável e portas independentes. Com Node 22, os dois cenários passaram: login da administradora e persistência de avaliação da parceira após novo acesso. Comando: `./scripts/test-e2e`; não utiliza o banco da aplicação.
- Workflow de CI criado para Node 22, testes unitários, componentes, builds, PostgreSQL de integração e Playwright com container descartável. A sequência local equivalente passou, mas o workflow ainda não foi executado no GitHub.
- Ao buscar o remoto, `origin/main` avançou para `6d82dc7`, contendo integração da branch de nomenclatura e Docker Compose completo. A `main` local permanece no outro worktree. Reconciliar nossa branch com a main remota antes de abrir PR ou começar a próxima etapa; preservar o trabalho recebido.
- `b2be4c6`: integrada `origin/main` em `test/functional-workflow-harness`; o refactor já estava integrado remotamente e a versão remota acrescentava Compose completo. Após a integração, dois testes E2E passaram novamente em banco descartável; testes unitários frontend/backend e de componentes passaram. A main local no outro worktree permanece intocada.

- PR #27 integrado à main remota (`32cbc4e`), com os dois checks do GitHub Actions aprovados. A branch `fix/application-mode-isolation` parte dessa base.
- Entrada explícita: tela inicial de login e botão separado para demonstração; identificação do modo visível em 360 px. Componentes: 4 testes passaram; E2E: 3 cenários passaram com PostgreSQL descartável; typecheck passou. O item 33 está resolvido; 1, 2 e 34 ainda dependem dos próximos commits.
- Recarregamento conectado busca pacientes, profissionais, pacotes e agenda da API, sem usar dados demo; falha é informada. Restauração demo reinicia também avaliações e evoluções e retorna à agenda. Cinco testes E2E passaram, incluindo regressões dos achados 1 e 34, em banco isolado. Esses dois achados estão resolvidos nesta branch, pendentes de integração.
