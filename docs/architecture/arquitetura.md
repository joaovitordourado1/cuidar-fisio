# Arquitetura proposta

## Proposta para a API da Demo Web II

**Status: em revisão na [TECH-01](https://github.com/joaovitordourado1/cuidar-fisio/issues/1).** A proposta original, abaixo, mantém interface e servidor juntos em Next.js. Para a demo, a alternativa discutida é manter o frontend separado de uma **única API NestJS**, com **PostgreSQL + Prisma**. O backend continua sendo um monólito modular: um processo de aplicação e um banco, sem microsserviços. A escolha entre Next.js integrado e NestJS separado ainda precisa ser fechada pela dupla. Se a escolha for Next.js, os mesmos limites entre módulos e regras continuam válidos; mudam os pontos de entrada HTTP.

### Módulos e divisão da dupla

| Bloco | O que o módulo decide | Issues |
| --- | --- | --- |
| Acesso | Autenticação e identificação da administradora ou parceira. Cada módulo autoriza o acesso ao recurso concreto. | [#2](https://github.com/joaovitordourado1/cuidar-fisio/issues/2) |
| Pacientes | Cadastro, busca, edição e referência usada pelos outros módulos. | [#3](https://github.com/joaovitordourado1/cuidar-fisio/issues/3) |
| Prontuário | Avaliação, histórico e evolução vinculada a atendimento autorizado. | [#7](https://github.com/joaovitordourado1/cuidar-fisio/issues/7), [#11](https://github.com/joaovitordourado1/cuidar-fisio/issues/11) |
| Agenda e frequência | Horários, recorrência, remarcação, status e indicadores de presença. | [#5](https://github.com/joaovitordourado1/cuidar-fisio/issues/5), [#6](https://github.com/joaovitordourado1/cuidar-fisio/issues/6), [#8](https://github.com/joaovitordourado1/cuidar-fisio/issues/8), [#10](https://github.com/joaovitordourado1/cuidar-fisio/issues/10) |
| Pacotes | Regra de consumo, correção e saldo de sessões. Saldo não é quitação financeira. | [#9](https://github.com/joaovitordourado1/cuidar-fisio/issues/9) |

Divisão combinada: **João** em acesso, pacientes e prontuário; **Marcelo** em agenda, frequência e pacotes. A dupla fecha a base e o contrato na [#1](https://github.com/joaovitordourado1/cuidar-fisio/issues/1), desenvolve em paralelo e integra na [#12](https://github.com/joaovitordourado1/cuidar-fisio/issues/12). A legibilidade no celular ([#4](https://github.com/joaovitordourado1/cuidar-fisio/issues/4)) permanece no frontend. Financeiro completo, WhatsApp, Pix, voz e PDF ficam fora desta demo.

### Como aplicar SOLID sem criar camadas desnecessárias

- **Responsabilidade única (SRP):** o controller trata HTTP, o DTO valida o formato da entrada, o serviço aplica as regras e o Prisma persiste. Não se decide no controller se uma falta consome sessão.
- **Aberto/fechado (OCP):** mantenha a política de consumo em um único lugar. Se convênios exigirem regras diferentes, extraia uma política pequena e testável quando a variação aparecer, não antes.
- **Substituição e interfaces pequenas (LSP/ISP):** se houver implementações alternativas, todas respeitam o mesmo contrato; módulos exportam só o necessário. Por exemplo, prontuário consulta se o atendimento existe e é acessível, sem depender de toda a agenda.
- **Inversão de dependência (DIP):** injete dependências pelo módulo. Um contrato próprio vale quando isola uma integração ou permite testar uma regra relevante. Não crie uma interface para cada classe nem um `BaseRepository` genérico.

Estrutura inicial se NestJS for escolhido:

```text
backend/
  src/
    modules/
      acesso/
      pacientes/
      prontuario/
      agenda/       # inclui frequência nesta fase
      pacotes/
    infraestrutura/
      prisma/
  prisma/           # schema, migrações e dados fictícios
  test/             # integração e ponta a ponta
```

Começar com `module`, `controller`, `service` e DTOs por funcionalidade. Um módulo não deve depender dos detalhes internos de outro; use operações públicas do módulo ou um caso de uso que coordene os dois.

### Regras que precisam sobreviver a requisições concorrentes

1. **Agenda com duração variável.** Aceitar início e fim com fuso no contrato, persistir os instantes e usar intervalo semiaberto `[início, fim)`: para a mesma profissional, 17h20–17h50 conflita com 17h40–18h10, mas não com 17h50–18h20. Validar na API para devolver erro legível e garantir no PostgreSQL com uma restrição de exclusão por profissional e intervalo nas sessões que ocupam a agenda. Cancelar libera a vaga sem apagar o registro. A série usa a mesma proteção, preserva o horário local e não reescreve ocorrências passadas.
2. **Frequência e consumo juntos.** `confirmado` é confirmação do agendamento; `realizado` registra presença efetiva. Quando o novo status altera o consumo, atualizar o status, registrar quem mudou e ajustar o pacote na mesma transação. Na demo, manter um registro de consumo com chave única por atendimento como fonte do saldo; corrigir o débito sem gerar consumo duplicado, mantendo histórico da correção. Uma falta sem aviso no convênio segue a regra do convênio, sem virar presença; desmarcação prévia não conta.
3. **Autorização no servidor.** Ao consultar ou alterar um recurso, verificar perfil e escopo do registro. A parceira não modifica a agenda de outra profissional nem recebe valores financeiros ou prontuários fora do seu escopo. Usar apenas pacientes fictícios em seeds, logs da demo e testes.

### Primeiro passo e como validar

Fechar na #1: contratos e exemplos da API, IDs compartilhados, status, datas com fuso, erros, migrações e dados fictícios. Cada integrante roda o próprio PostgreSQL local com o mesmo esquema e seed; não é necessário compartilhar uma instância para desenvolver.

Na #12, seguir: login → cadastrar paciente → agendar série às 17h20 → remarcar uma ocorrência → marcar atendimento como realizado → conferir saldo e histórico → gravar evolução. Testar também duas tentativas concorrentes de ocupar o mesmo horário, requisição de presença repetida, correção de status e bloqueio de acesso indevido da parceira.

---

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
