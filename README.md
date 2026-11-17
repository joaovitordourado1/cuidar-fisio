# Cuidar — Sistema de Gestão Fisioterapêutica

**Situação: proposta e documentação inicial.** Este repositório apresenta o planejamento de um sistema web para apoiar a rotina de uma fisioterapeuta que atende em clínica e em domicílio, com participação de uma profissional parceira. Ainda não há aplicação, banco de dados ou integrações implementados.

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

Para uma futura implementação, recomenda-se um monólito modular com **Next.js, React, TypeScript, Tailwind CSS, PostgreSQL e Prisma**. A proposta usa Node.js LTS e pnpm, com Docker Compose para o banco local. Autenticação e serviços externos ainda serão escolhidos. Essas tecnologias são planejamento, não dependências já instaladas no projeto.

## Uso deste repositório

Para consultar a proposta, leia os arquivos Markdown no GitHub ou clone o repositório com Git. Não existe comando de instalação ou execução da aplicação nesta fase. Instruções para desenvolvimento, testes e ambiente local serão adicionadas quando houver implementação.

O histórico utiliza `main` como branch principal; mudanças futuras podem ser feitas em branches curtas e registradas com commits como `docs: ...`, `feat: ...` e `fix: ...`. Não inclua dados reais de pacientes, credenciais ou arquivos clínicos neste repositório.
