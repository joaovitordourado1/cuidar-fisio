# Cuidar — Sistema de Gestão Fisioterapêutica

**Situação: demo Web II com frontend Next.js, API NestJS e PostgreSQL.** O sistema apoia a rotina de uma fisioterapeuta que atende em clínica e a domicílio, com participação de uma profissional parceira. O protótipo estático é uma referência separada e não faz parte do fluxo integrado.

## Rodar na sua máquina

### Opção 1: Tudo com Docker Compose (recomendado)

Com Docker e Docker Compose instalados, execute na raiz do repositório:

```bash
docker compose up --build -d --wait
```

O Compose constrói e sobe toda a pilha de forma ordenada:
- **PostgreSQL (`db`)** em `127.0.0.1:55432` com volume persistente (`cuidar_demo_db`);
- **Migrações (`migrate`)** — job único (`target: tools`) que aplica automaticamente as migrações do Prisma e executa o seed idempotente de dados fictícios no ambiente local;
- **API NestJS (`backend`)** em `http://127.0.0.1:3333` — imagem de produção enxuta (`target: runner`, sem `devDependencies`) com [Swagger](http://127.0.0.1:3333/api/docs) ativo apenas fora de `NODE_ENV=production`;
- **Frontend Next.js (`frontend`)** em [http://localhost:3000](http://localhost:3000) em modo `standalone` já conectado à API.

Para inspecionar o banco visualmente com o **Prisma Studio** (perfil opcional `tools`), execute:

```bash
docker compose --profile tools up -d --wait prisma-studio
```

Ele ficará disponível em [http://localhost:5555](http://localhost:5555) (ou localmente com `npm run db:studio` em `backend/`).

Para ambiente de produção (atrás de um proxy reverso TLS), utilize o mesmo [compose.yaml](compose.yaml) com um arquivo `.env.prod` baseado em [.env.prod.example](.env.prod.example) (`NODE_ENV=production`, `RUN_SEED=false` e credenciais fortes):

```bash
cp .env.prod.example .env.prod
docker compose --project-name cuidar --env-file .env.prod -f compose.yaml up --build -d --wait --remove-orphans
```

Para acompanhar logs use `docker compose logs -f` e, para encerrar os containers preservando o banco, `docker compose down`.

### Opção 2: Modo desenvolvimento com `./subir`

Com Node.js 22.12+ da série 22, npm, Bash 4.3+, curl e Docker Compose instalados, execute na raiz:

```bash
./subir
```

O comando prepara as dependências, o PostgreSQL local, as migrações e os dados fictícios e abre os servidores da [aplicação](http://localhost:3000) e do [Swagger](http://127.0.0.1:3333/api/docs). Se os serviços já estiverem rodando, ele reutiliza os processos. Use Ctrl+C para encerrar os servidores iniciados pelo comando. O banco continua disponível para a próxima execução.

## Problema e objetivo

A operação utiliza fichas em papel, controles manuais e um sistema da clínica. O Cuidar pretende concentrar agenda, pacientes, registros clínicos e acompanhamento financeiro em uma interface adequada ao celular. A primeira prioridade funcional proposta é **agenda e frequência**.

## O que está previsto

- Agenda semanal, recorrências, conflitos de horários e presenças.
- Cadastro de pacientes, pacotes, avaliação e evolução clínica.
- Controle financeiro para a administradora e relatórios.
- Acesso restrito para a profissional parceira, sem dados financeiros.
- Em etapa futura, possibilidade de confirmações por WhatsApp e transcrição de voz, sujeitas à definição de integração e privacidade.

O sistema é pensado inicialmente para a operação da Paula e de sua parceira, sem estrutura de plataforma para várias clínicas. O [protótipo informado](https://agenda-fisio-joao.espa-o-de-tr-1874.chatgpt.site) é apenas uma referência. Seu conteúdo não pôde ser acessado durante esta preparação; as funcionalidades acima vêm do contexto fornecido, não de uma análise visual independente.

## Documentação

- [Plano aprovado de implementação](docs/plano-implementacao.md), [auditoria](docs/auditoria-funcional.md) e [progresso](docs/progresso-implementacao.md).

- [Roteiro de validação da demo Web II](docs/demo-web-ii.md)
- [Visão geral para apresentação](docs/apresentacao.md)
- [Requisitos e regras de negócio](docs/requirements/requisitos.md)
- [Arquitetura e tecnologias propostas](docs/architecture/arquitetura.md)
- [Modelo de dados preliminar](docs/database/modelo.md)
- [Decisões e pendências](docs/decisions/decisoes-e-pendencias.md)
- [Backlog por etapas](docs/backlog.md)
- [Contrato inicial da API](docs/api/contrato-v1.md)

## Proposta tecnológica

A arquitetura da Demo Web II tem **duas aplicações separadas no mesmo repositório**: um frontend **React com Next.js** e um backend **NestJS em TypeScript**. O frontend consome a API REST por HTTP e não acessa o banco. O NestJS concentra as regras de negócio e acessa o **PostgreSQL via Prisma**; o banco local será executado com Docker Compose. **As duas aplicações usam npm** como gerenciador de pacotes.

O protótipo em HTML, CSS e JavaScript continua executável como referência visual. No frontend Next.js, entre na API para usar os fluxos integrados. A demonstração requer escolha explícita, exibe dados fictícios e não grava no banco.

## Iniciar API e banco local

Pré-requisitos: Node.js 22 (22.12 ou superior), npm e Docker com Compose. Execute na raiz do repositório:

```bash
docker compose up -d --wait db
cd backend
cp .env.example .env
npm ci
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

Com a API e o seed local em execução, abra o [Swagger UI](http://127.0.0.1:3333/api/docs) para testar o backend no navegador.

1. Em **Acesso**, abra `POST /api/v1/auth/login`, clique em **Try it out** e em **Execute** para usar a conta fictícia do exemplo.
2. Copie o valor de `accessToken` da resposta. Clique em **Authorize**, cole somente o token e confirme.
3. Em **Agenda**, execute `GET /api/v1/sessions` com `week=2026-12-01` para consultar os atendimentos do seed. Para criar um atendimento, use `POST /api/v1/sessions` com um horário futuro livre.

A especificação [OpenAPI em JSON](http://127.0.0.1:3333/api/docs-json) também está disponível no ambiente local. As operações executadas pelo Swagger usam o mesmo banco e as mesmas permissões da API.

Em outro terminal, execute `curl http://127.0.0.1:3333/api/v1/health`. A resposta esperada é `{"status":"ok","database":"ok"}`. A API usa a porta 3333; a porta 3000 fica disponível para o frontend Next.js. O PostgreSQL fica em `127.0.0.1:55432`, em um volume local. O CORS de desenvolvimento permite somente a origem configurada em `FRONTEND_ORIGIN` (padrão: `http://localhost:3000`). Se já tiver um `backend/.env` de uma versão anterior, atualize `PORT` e `FRONTEND_ORIGIN` conforme o exemplo.

As credenciais do Compose e `.env.example` são fictícias e exclusivamente locais. Cada integrante usa seu próprio banco. Se uma porta estiver ocupada, altere a configuração correspondente no Compose ou em `backend/.env`.

O seed é repetível e cria dois profissionais e suas contas, um paciente, um pacote, dois atendimentos e duas avaliações, todos fictícios; ele não sobrescreve registros existentes. A parceira tem um atendimento confirmado com o paciente fictício e pode consultar seu histórico de avaliações. A migração de pacientes preserva cadastros antigos com campos pendentes: preencha-os antes de salvar uma edição. Como o seed inclui senhas conhecidas, só funciona no banco local `cuidar_demo` e fora de `NODE_ENV=production`:

| Perfil | Papel (`role`) | Nome de usuário fictício | Senha fictícia |
| --- | --- | --- | --- |
| Administrador (Sistema / Dev) | `ADMIN` | `admin` | `CuidarDemo123!` |
| Responsável pela clínica | `USER` | `paula` | `CuidarDemo123!` |
| Fisioterapeuta parceiro | `PARTNER` | `parceira` | `CuidarDemo123!` |

As contas são apenas para desenvolvimento local; o seed não redefine a senha ou reativa uma conta existente. Para aplicar migrações existentes, execute `npm run db:migrate` dentro de `backend`. Após alterar `prisma/schema.prisma`, crie uma migração de desenvolvimento com `npm run db:migrate:dev -- --name nome_da_alteracao`, revise e versione o SQL, e rode `npm run db:generate`. Não use migrações de desenvolvimento em produção. Para verificar a base, execute `npm run build` e `npm test` em `backend`.

Para os testes de integração de acesso, pacientes e avaliações, crie o banco isolado uma vez, com o Compose ativo, e aplique nele as migrações. Na raiz:

```bash
docker compose exec -T db createdb -U cuidar_demo cuidar_test
cd backend
DATABASE_URL='postgresql://cuidar_demo:cuidar_demo_local@localhost:55432/cuidar_test?schema=public' npm run db:migrate
DATABASE_URL_TEST='postgresql://cuidar_demo:cuidar_demo_local@localhost:55432/cuidar_test?schema=public' npm run test:integration
```

Se `cuidar_test` já existir, pule o comando `createdb`. Os testes exigem esse banco local separado, criam dados fictícios próprios e removem apenas esses dados ao terminar.

Encerre a API com `Ctrl+C`; na raiz, `docker compose down` para o banco preservando seus dados. Use apenas informações fictícias no ambiente local e nos testes.

**Escopo atual:** estão implementados a rota de saúde, o controle de acesso, o cadastro de pacientes, o registro e histórico de avaliações, as operações de agenda e recorrência (`GET /sessions`, `POST /sessions`, `POST /sessions/series`, `PATCH /sessions/:id`, `PATCH /sessions/:id/status`, `PATCH /sessions/:id/status/correction`, `POST /sessions/:id/cancel`), o módulo de pacotes e consumo de sessões (`GET /packages`, `GET /packages/:id`, `POST /packages`) e as rotas de histórico paginado de presença para atestados (`GET /patients/:id/attendance-history`, sem janela fixa de 90 dias) e relatórios operacionais semanais/mensais (`GET /reports/weekly-summary`, `GET /reports/monthly-summary`, permitindo à parceira consultar seus próprios totais sem valores financeiros). A responsável pela clínica cria cadastros, pacotes e séries recorrentes; responsável e parceira podem listar, consultar e editar pacientes. O acesso da parceira às avaliações e ao histórico de presença exige atendimento próprio não cancelado com o paciente. Os campos de avaliação são demonstrativos e precisam de validação profissional. O registro e a consulta de evoluções estão implementados, com limitações documentadas na auditoria funcional. Não há envio de dados para IA. O financeiro conectado atende à responsável pela clínica, enquanto a parceira e o administrador do sistema recebem `403`. O limite de tentativas de login fica em memória e vale por processo; implantação com múltiplas instâncias exige uma estratégia compartilhada. A base não está pronta para dados reais ou produção.

## Executar o frontend (React / Next.js)

O frontend em `frontend/` utiliza React, Next.js e TypeScript com componentes reutilizáveis e se conecta à API NestJS (`NEXT_PUBLIC_API_URL`, padrão `http://127.0.0.1:3333/api/v1`):

```bash
cd frontend
cp .env.example .env
npm ci
npm run dev
```

Acesse <http://localhost:3000> e entre com uma das contas fictícias do seed. Para explorar dados fictícios sem conexão, escolha **Entrar na demonstração**. No modo conectado, cadastro, agenda, frequência, saldo e prontuário usam a API. Após recarregar, entre novamente: o token fica em memória, enquanto os registros permanecem no PostgreSQL. O financeiro conectado informa que está indisponível; os valores e situações de pagamento exibidos no financeiro da demonstração são fictícios. O financeiro completo será entregue conforme o plano de estabilização. O protótipo estático original permanece disponível caso desejado com `python3 -m http.server 8000 --directory frontend`.

Quando a sessão expira, entre novamente para continuar. Rascunhos clínicos conectados permanecem somente na memória da página e voltam ao acessar a mesma conta; não são enviados automaticamente. Encerrar a sessão, entrar em outra conta ou recarregar a página descarta os rascunhos não salvos.

Se um agendamento ou status for salvo, mas a atualização da tela falhar, o aviso confirma a gravação e oferece nova consulta. Os relatórios conectados usam os resumos da API; quando uma consulta falha, ela pode ser repetida sem substituir o resultado por dados parciais da agenda.

## Uso deste repositório

Para consultar a proposta, leia os arquivos Markdown no GitHub ou clone o repositório com Git. O protótipo permite explorar a interface e as funções de demonstração descritas acima.

O histórico utiliza `main` como branch principal; mudanças futuras podem ser feitas em branches curtas e registradas com commits como `docs: ...`, `feat: ...` e `fix: ...`. Não inclua dados reais de pacientes, credenciais ou arquivos clínicos neste repositório.

### Testes de interface e ponta a ponta

Com Node 22, execute `npm run test:components` em `frontend/` para testes de componentes. Para o teste completo, instale dependências nas duas aplicações, gere o Prisma (`npm run db:generate` em `backend/`) e instale o navegador (`npx playwright install chromium` em `frontend/`). Depois execute `./scripts/test-e2e` na raiz. O comando cria um PostgreSQL descartável `cuidar_test` em porta aleatória, aplica migrações e carrega somente dados fictícios; frontend e API usam portas exclusivas. O container é removido ao terminar. Não utilize dados reais nos testes.

Em builds de produção, a tela de login não oferece contas fictícias nem entrada na demonstração. O overlay de produção desativa o seed.

### Implantação contínua na VPS

O workflow `Deploy VPS` implanta o commit da `main` após a conclusão bem-sucedida do workflow `Validation` para um push. A VPS precisa de Docker com Compose, `flock`, `rsync` e acesso SSH. Prepare `/opt/cuidar/releases` com permissão de escrita para o usuário de implantação e `/opt/cuidar/.env.prod` com as variáveis de `.env.prod.example`. O projeto Compose usa o nome fixo `cuidar` para preservar o volume do PostgreSQL entre versões. Configure também o proxy HTTPS, o primeiro acesso administrativo e uma rotina de backup e restauração.

No ambiente `production` do GitHub, configure os secrets `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY` e `VPS_KNOWN_HOSTS`. O último deve conter a chave pública do servidor confirmada por um canal confiável, no formato de `known_hosts`. A variável opcional `VPS_PORT` define a porta SSH e usa 22 por padrão. A chave SSH precisa permitir conexão pelo usuário de implantação, que também precisa ter acesso ao Docker. Cada versão é copiada para `/opt/cuidar/releases/<commit>` e `current` aponta para a última versão iniciada com sucesso. As migrações são aplicadas antes de iniciar a API. Uma falha de implantação exige investigação, pois migrações já aplicadas não são revertidas automaticamente.

O perfil `ADMIN` é reservado à listagem e criação de contas. O perfil `USER` é responsável pela operação e pelo financeiro da clínica, além da gestão de contas de parceiras.
