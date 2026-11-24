# Cuidar — Sistema de Gestão Fisioterapêutica

**Situação: protótipo interativo e base inicial da API.** Este repositório apresenta o planejamento de um sistema web para apoiar a rotina de uma fisioterapeuta que atende em clínica e em domicílio, com participação de uma profissional parceira. O frontend ainda usa dados locais do navegador; a API e o banco são uma base independente para desenvolvimento.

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

- [Visão geral para apresentação](docs/apresentacao.md)
- [Requisitos e regras de negócio](docs/requirements/requisitos.md)
- [Arquitetura e tecnologias propostas](docs/architecture/arquitetura.md)
- [Modelo de dados preliminar](docs/database/modelo.md)
- [Decisões e pendências](docs/decisions/decisoes-e-pendencias.md)
- [Backlog por etapas](docs/backlog.md)
- [Contrato inicial da API](docs/api/contrato-v1.md)

## Proposta tecnológica

Para a Demo Web II, a base adotada é um frontend separado de uma **API NestJS em TypeScript**, organizada como monólito modular, com **PostgreSQL e Prisma**. O frontend atual continua em HTML, CSS e JavaScript; a possível migração para React permanece futura. A base da API usa Node.js 22, npm e Docker Compose.

## Iniciar API e banco local

Pré-requisitos: Node.js 22 (22.12 ou superior), npm e Docker com Compose. Na raiz do repositório:

```bash
docker compose up -d --wait
cd backend
cp .env.example .env
npm ci
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

Em outro terminal, teste `curl http://127.0.0.1:3000/api/v1/health`; a resposta esperada é `{"status":"ok","database":"ok"}`. O Docker usa PostgreSQL em `127.0.0.1:55432` e um volume persistente local. As credenciais do Compose e `.env.example` são **somente para desenvolvimento local**, sem segredos reais. Se a porta estiver ocupada, altere o mapeamento no Compose e a porta da `DATABASE_URL` em `backend/.env`.

O seed é repetível: cria dois profissionais, um paciente, um pacote e uma sessão, todos fictícios; não sobrescreve registros existentes. Ainda não cria contas de acesso. Migrações existentes são aplicadas com `npm run db:migrate`; após alterar `prisma/schema.prisma`, crie uma migração de desenvolvimento com `npm run db:migrate:dev -- --name nome_da_alteracao`, revise e versione o SQL e regenere o cliente com `npm run db:generate`. Não execute migrações de desenvolvimento em produção. Rode `npm run build` e `npm test` no diretório `backend` para verificar a base.

Encerre a API com `Ctrl+C`; na raiz, `docker compose down` para o banco preservando os dados. Não há necessidade de compartilhar credenciais nem a instância do banco entre integrantes.

**Escopo atual:** somente a rota de saúde e a estrutura do banco estão prontas. Login, autorização, operações de pacientes, sessões, pacotes, integração com frontend e controles de concorrência ainda precisam ser implementados conforme o contrato. Esta base não é adequada para dados reais ou produção.

## Executar o protótipo

O protótipo em `frontend/` usa HTML, CSS e JavaScript e não precisa de instalação de dependências. Na raiz do repositório, inicie um servidor local com Python 3:

```bash
python3 -m http.server 8000 --directory frontend
```

Acesse <http://localhost:8000> e encerre o servidor com `Ctrl+C`. Também é possível abrir `frontend/index.html` diretamente no navegador. A fonte visual usa Google Fonts quando há conexão; fontes alternativas são usadas caso contrário.

Os dados de demonstração e as alterações ficam no armazenamento local do navegador. O protótipo não possui banco de dados, autenticação ou controle real de acesso, e as integrações de WhatsApp, Pix e armazenamento em nuvem não estão implementadas. Use somente dados fictícios.

## Uso deste repositório

Para consultar a proposta, leia os arquivos Markdown no GitHub ou clone o repositório com Git. O protótipo permite explorar a interface e as funções de demonstração descritas acima.

O histórico utiliza `main` como branch principal; mudanças futuras podem ser feitas em branches curtas e registradas com commits como `docs: ...`, `feat: ...` e `fix: ...`. Não inclua dados reais de pacientes, credenciais ou arquivos clínicos neste repositório.
