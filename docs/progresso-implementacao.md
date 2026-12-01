# Progresso da implementação

Atualize junto de cada mudança, com status, commit, validação e próximo passo. Confira o Git antes de retomar; este arquivo não substitui a inspeção do estado real.

- Base examinada: `refactor/english-naming`, commit `2dcf8ef`; `main` está em outro worktree em `1b16578`.
- Auditoria original: 35 achados e quatro lacunas em `auditoria-funcional.md`.
- Estado: etapas 1 e 2 integradas pelos PRs #27 e #28; achados 1, 2, 33 e 34 corrigidos. Etapa 3 (`fix/auth-session-isolation`) iniciada a partir da main remota atualizada.
- Próximo: tratar expiração e reautenticação, isolar dados entre contas e preservar rascunhos bloqueados da mesma conta, conforme a ordem da etapa 3.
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
- `c66ccf3`: tela inicial de login e botão separado para demonstração; identificação do modo visível em 360 px. Componentes: 4 testes passaram; E2E: 3 cenários passaram com PostgreSQL descartável; typecheck passou. O item 33 foi corrigido, pendente de integração.
- `096f092`: recarregamento conectado busca pacientes, profissionais, pacotes e agenda da API, sem usar dados demo; falha é informada. Restauração demo reinicia também avaliações e evoluções e retorna à agenda. Cinco testes E2E passaram, incluindo regressões dos achados 1 e 34, em banco isolado. Esses dois achados foram corrigidos, pendentes de integração.
- `27ba120`: o financeiro conectado informa indisponibilidade, sem lançamentos ou situação financeira presumida dos pacientes; a demonstração identifica seus valores como fictícios. Achado 2 corrigido nesta branch, pendente de integração. A API segue protegida e retorna `501` para administradora e `403` para parceira, sem mudança de contrato.
- Validação local com Node 22.23.3: sete testes E2E passaram em PostgreSQL descartável, incluindo os modos conectado e demonstração; três testes unitários frontend e quatro testes de componentes passaram; builds frontend e backend e typecheck frontend passaram. O primeiro typecheck, concorrente com a inicialização do Next.js, falhou ao encontrar arquivos temporários `.next/types` sendo recriados; repetido após o build, passou. `git diff --check` passou. Checks remotos ainda não executados para esta branch.
- PR #28 aberto para integrar `fix/application-mode-isolation` à main; checks remotos pendentes. O worktree da main local continua preservado.
- Desvio no CI: a execução `46766714476` falhou no teste de seis agendamentos concorrentes: houve uma criação, mas apenas três das cinco respostas restantes tinham o código esperado `SCHEDULE_CONFLICT`. O log não registra os códigos das outras duas respostas, portanto a causa não está determinada. A execução `46766726230` passou integralmente. Em PostgreSQL descartável separado, o teste de agenda passou 12 vezes consecutivas com diagnóstico dos códigos de resposta habilitado; a falha não foi reproduzida. Investigar as respostas inesperadas se a falha voltar; não presumir que a passagem das outras execuções explique a falha.
- PR #28 integrado à main remota no merge `801b521`; as execuções `46767381950` e `46767390779` passaram. Iniciada `fix/auth-session-isolation` sobre essa base, preservando a main local no outro worktree.
- `fix: handle session expiration and reauthentication`: prazo da sessão e `401` autenticado bloqueiam a interface e solicitam novo acesso; tokens expirados não iniciam novas requisições e não há retorno automático à demonstração. Node 22.23.3: nove E2E passaram com PostgreSQL descartável, incluindo expiração por tempo e por `401`; três testes unitários e quatro testes de componentes frontend, builds frontend/backend e typecheck frontend passaram. A troca de contas e a preservação de rascunhos ainda são passos pendentes da etapa; não declarar os achados 3, 4 e 6 resolvidos até completar os cenários associados.
