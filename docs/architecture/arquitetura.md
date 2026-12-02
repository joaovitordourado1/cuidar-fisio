# Arquitetura do Cuidar Fisio

## Decisão para a Demo Web II

**Arquitetura adotada para a demo:** duas aplicações independentes no mesmo repositório. O **frontend React com Next.js** cuida das telas e consome a **API REST em NestJS e TypeScript** por HTTP. Somente o NestJS mantém regras de negócio, autenticação/autorização da API e acesso ao **PostgreSQL via Prisma**. O backend é um **monólito modular**; o Next.js não hospeda a API de negócio nem acessa o banco. Cada aplicação terá seus próprios comandos de desenvolvimento e build. O protótipo atual em HTML, CSS e JavaScript segue disponível e serve de referência para a implementação em Next.js. A [TECH-01](https://github.com/joaovitordourado1/cuidar-fisio/issues/1) detalha o ambiente e o contrato da API, não reabre a escolha da stack.

### Módulos e divisão da dupla

| Bloco | O que o módulo decide | Issues |
| --- | --- | --- |
| Acesso | Autenticação e identificação da administradora ou parceira. Cada módulo autoriza o acesso ao recurso concreto. | [#2](https://github.com/joaovitordourado1/cuidar-fisio/issues/2) |
| Pacientes | Cadastro, busca, edição e referência usada pelos outros módulos. | [#3](https://github.com/joaovitordourado1/cuidar-fisio/issues/3) |
| Prontuário | Avaliação, histórico e evolução vinculada a atendimento autorizado. | [#7](https://github.com/joaovitordourado1/cuidar-fisio/issues/7), [#11](https://github.com/joaovitordourado1/cuidar-fisio/issues/11) |
| Agenda e frequência | Horários, recorrência, remarcação, status e indicadores de presença. | [#5](https://github.com/joaovitordourado1/cuidar-fisio/issues/5), [#6](https://github.com/joaovitordourado1/cuidar-fisio/issues/6), [#8](https://github.com/joaovitordourado1/cuidar-fisio/issues/8), [#10](https://github.com/joaovitordourado1/cuidar-fisio/issues/10) |
| Pacotes | Regra de consumo, correção e saldo de sessões. Saldo não é quitação financeira. | [#9](https://github.com/joaovitordourado1/cuidar-fisio/issues/9) |

Divisão combinada: **João** em acesso, pacientes e prontuário; **Marcelo** em agenda, frequência e pacotes. A dupla fecha a base e o contrato na [#1](https://github.com/joaovitordourado1/cuidar-fisio/issues/1), desenvolve em paralelo e integra na [#12](https://github.com/joaovitordourado1/cuidar-fisio/issues/12). A legibilidade no celular ([#4](https://github.com/joaovitordourado1/cuidar-fisio/issues/4)) permanece no frontend. O financeiro completo ainda não está implementado; sua versão manual está prevista no plano de implementação. Integrações externas continuam fora do escopo acordado.

### Como aplicar SOLID sem criar camadas desnecessárias

- **Responsabilidade única (SRP):** o controller trata HTTP, o DTO valida o formato da entrada, o serviço aplica as regras e o Prisma persiste. Não se decide no controller se uma falta consome sessão.
- **Aberto/fechado (OCP):** mantenha a política de consumo em um único lugar. Se convênios exigirem regras diferentes, extraia uma política pequena e testável quando a variação aparecer, não antes.
- **Substituição e interfaces pequenas (LSP/ISP):** se houver implementações alternativas, todas respeitam o mesmo contrato; módulos exportam só o necessário. Por exemplo, prontuário consulta se o atendimento existe e é acessível, sem depender de toda a agenda.
- **Inversão de dependência (DIP):** injete dependências pelo módulo. Um contrato próprio vale quando isola uma integração ou permite testar uma regra relevante. Não crie uma interface para cada classe nem um `BaseRepository` genérico.

Estrutura inicial planejada:

```text
frontend/           # aplicação React com Next.js; hoje contém o protótipo estático
backend/            # API REST em NestJS e TypeScript
  src/
    modules/          # módulos de domínio planejados
      acesso/
      pacientes/
      prontuario/
      agenda/       # inclui frequência nesta fase
      pacotes/
    prisma/           # serviço compartilhado de acesso ao banco
    health/           # verificação de disponibilidade
  prisma/           # schema, migrações e dados fictícios
  test/             # integração e ponta a ponta
```

No frontend, migrar o visual e os fluxos do protótipo para componentes React, configurar a URL da API por ambiente e usar o contrato HTTP acordado pela dupla. Dados da demo que hoje ficam no navegador devem vir da API nos fluxos integrados. Não mover regras de negócio, credenciais do banco ou Prisma para o frontend.

No backend, começar com `module`, `controller`, `service` e DTOs por funcionalidade. Um módulo não deve depender dos detalhes internos de outro; use operações públicas do módulo ou um caso de uso que coordene os dois.

A implementação atual da agenda fica em `backend/src/agenda/`: o controlador encaminha as requisições aos serviços de atendimentos, recorrências e frequência; validações e regras compartilhadas ficam em arquivos próprios. Os identificadores internos seguem a padronização em inglês. Os nomes de rotas, campos HTTP e modelos do Prisma seguem os contratos existentes. Os serviços de domínio são exportados pelo módulo de agenda; integrações internas antigas com `AgendaService` devem usar os serviços específicos.

### Regras que precisam sobreviver a requisições concorrentes

1. **Agenda com duração variável.** Aceitar início e fim com fuso no contrato, persistir os instantes e usar intervalo semiaberto `[início, fim)`: para a mesma profissional, 17h20–17h50 conflita com 17h40–18h10, mas não com 17h50–18h20. Validar na API para devolver erro legível e garantir no PostgreSQL com uma restrição de exclusão por profissional e intervalo nas sessões que ocupam a agenda. Cancelar libera a vaga sem apagar o registro. A série usa a mesma proteção, preserva o horário local e não reescreve ocorrências passadas.
2. **Frequência e consumo juntos.** `confirmado` é confirmação do agendamento; `realizado` registra presença efetiva. Quando o novo status altera o consumo, atualizar o status, registrar quem mudou e ajustar o pacote na mesma transação. Na demo, manter um registro de consumo com chave única por atendimento como fonte do saldo; corrigir o débito sem gerar consumo duplicado, mantendo histórico da correção. Uma falta sem aviso no convênio segue a regra do convênio, sem virar presença; desmarcação prévia não conta.
3. **Autorização no servidor.** Ao consultar ou alterar um recurso, verificar perfil e escopo do registro. A parceira não modifica a agenda de outra profissional nem recebe valores financeiros ou prontuários fora do seu escopo. Usar apenas pacientes fictícios em seeds, logs da demo e testes.

### Primeiro passo e como validar

Fechar na #1: contratos e exemplos da API, IDs compartilhados, status, datas com fuso, erros, migrações e dados fictícios. Cada integrante roda o próprio PostgreSQL local com o mesmo esquema e seed; não é necessário compartilhar uma instância para desenvolver.

Na #12, seguir: login → cadastrar paciente → agendar série às 17h20 → remarcar uma ocorrência → marcar atendimento como realizado → conferir saldo e histórico → gravar evolução. Testar também duas tentativas concorrentes de ocupar o mesmo horário, requisição de presença repetida, correção de status e bloqueio de acesso indevido da parceira.


### Ambiente e segurança

- Desenvolvimento: Node.js 22 e **npm** para instalar dependências e executar scripts nas duas aplicações; PostgreSQL local com Docker Compose. A base do backend já inclui lockfile, migração e seed fictício; comandos estão no [README](../../README.md). O frontend Next.js já existe e está integrado à API nos fluxos disponíveis.
- Segurança: autenticar e autorizar cada operação na API. Ocultar ações na interface melhora a experiência, mas não substitui a autorização no servidor. Não incluir dados financeiros nas respostas à parceira nem dados clínicos fora do escopo autorizado.
- Dados: não versionar credenciais ou dados reais. Registrar alterações clínicas relevantes sem copiar informações sensíveis para logs. Antes de produção, definir retenção, criptografia em trânsito e backups com restauração testada.
- Fora do escopo da demo: microsserviços, filas e Redis. Não são necessários para montar a base ou integrar a interface.
