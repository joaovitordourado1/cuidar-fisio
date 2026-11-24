# Cuidar — Sistema de Gestão Fisioterapêutica

**Situação: proposta, documentação e protótipo interativo.** Este repositório apresenta o planejamento de um sistema web para apoiar a rotina de uma fisioterapeuta que atende em clínica e em domicílio, com participação de uma profissional parceira. Inclui também um protótipo de demonstração, sem banco de dados ou integrações implementados.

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

## Proposta tecnológica

A arquitetura da Demo Web II tem **duas aplicações separadas no mesmo repositório**: um frontend **React com Next.js** e um backend **NestJS em TypeScript**. O frontend consome a API REST por HTTP e não acessa o banco. O NestJS concentra as regras de negócio e acessa o **PostgreSQL via Prisma**; o banco local será executado com Docker Compose. **As duas aplicações usam npm** como gerenciador de pacotes.

O protótipo atual em HTML, CSS e JavaScript é referência de visual e fluxos para o frontend em Next.js. O protótipo continua executável, mas o frontend em Next.js, a API e o banco ainda não estão implementados.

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
