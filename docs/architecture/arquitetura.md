# Arquitetura proposta

## Decisão geral

Um **monólito modular**: interface e lógica no mesmo projeto Next.js, com módulos separados por responsabilidade e um banco PostgreSQL. Isso reduz a complexidade operacional para uma pessoa desenvolvedora. NestJS separado, microsserviços, filas e Redis não têm justificativa confirmada neste estágio.

## Tecnologias para implementação futura

| Área | Proposta | Motivo |
| --- | --- | --- |
| Interface e servidor | Next.js, React e TypeScript | Uma base para interface e operações no servidor, com tipagem. |
| Aparência | Tailwind CSS | Estilos responsivos e consistentes. |
| Dados | PostgreSQL e Prisma | Dados relacionais e acesso tipado; restrições críticas também devem ser garantidas no banco. |
| Desenvolvimento | Node.js LTS compatível, pnpm e Docker Compose | Ambiente reproduzível, com banco isolado; versões serão fixadas ao iniciar o código. |
| Qualidade | ESLint, testes e validação de configuração | Adoção junto à implementação, com comandos documentados. |

O Node local identificado no diagnóstico é v25.8.0, linha fora de suporte. Selecionar uma versão LTS suportada e compatível com as versões das dependências, sem alterar instalações globais automaticamente. Ver [ciclo oficial do Node.js](https://nodejs.org/en/about/previous-releases) e [documentação do Next.js](https://nextjs.org/docs/app).

## Responsabilidades

1. **Interface:** apresenta dados, recebe entradas e oculta ações não permitidas; não é fronteira de segurança.
2. **Operações no servidor:** autenticam, autorizam e validam cada solicitação antes de chamar os casos de uso.
3. **Módulos de domínio:** agenda, pacientes, prontuários, financeiro e relatórios aplicam suas próprias regras; podem compartilhar apenas contratos e serviços necessários.
4. **Persistência:** acesso ao PostgreSQL por repositórios ou funções de acesso, sem espalhar consultas pela interface.

A aplicação deve testar permissões tanto em operações acessíveis pelo navegador quanto em qualquer rota ou exportação. A parceira nunca recebe campos financeiros na resposta; limitar a interface isoladamente é insuficiente. Permissões sobre prontuários dependem de critérios de acesso a serem definidos.

## Estrutura sugerida para depois

```text
src/
  app/          # páginas e pontos de entrada no servidor
  components/   # componentes compartilhados
  modules/      # agenda, pacientes, prontuários, financeiro, relatórios
  lib/          # recursos realmente compartilhados
prisma/         # esquema e migrações, após validação
public/
tests/
docs/
```

Essa estrutura é uma proposta; as pastas de aplicação serão criadas conforme a necessidade, quando houver código.

## Segurança e operação

Projetar autenticação segura com sessões protegidas, credenciais fora do repositório e autorização explícita no servidor. Registrar alterações clínicas relevantes sem duplicar dados sensíveis em logs. Usar criptografia em trânsito e controles adequados ao armazenamento, acesso mínimo necessário e backups com restauração testada. A retenção e exclusão exigem validação das normas aplicáveis antes da implantação; não presumir um prazo neste documento.

Docker, CI, autenticação e banco são decisões para a próxima fase: nenhum serviço está configurado neste repositório de documentação. Para produção, escolher implantação e recuperação com base nas necessidades reais.
