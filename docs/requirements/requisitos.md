# Requisitos e regras de negócio

Origem: contexto fornecido pelo solicitante. Os identificadores **RN01–RN06** são os originais. Os códigos **RF** abaixo foram criados apenas para organizar esta documentação; não há outro documento de requisitos disponível nesta etapa.

## Requisitos funcionais

| ID | Módulo | Necessidade |
| --- | --- | --- |
| RF01 | Acesso | Autenticar administradora e profissional parceira, respeitando seus limites de acesso. |
| RF02 | Agenda | Criar, visualizar, reagendar e cancelar atendimentos; consultar datas e agenda semanal, de segunda a sexta por padrão. |
| RF03 | Agenda | Criar recorrências semanais por períodos de um a três meses e permitir alteração de ocorrência ou série, conforme regras a confirmar. |
| RF04 | Agenda | Impedir conflitos de horário para o mesmo profissional e registrar confirmado, realizado, faltou ou desmarcado. |
| RF05 | Pacientes | Cadastrar e editar pacientes e responsáveis quando aplicável; consultar histórico individual. |
| RF06 | Pacotes | Associar atendimentos a pacotes e acompanhar sessões e pagamentos, sem confundir sessões realizadas e faltas cobradas. |
| RF07 | Prontuário | Registrar avaliações estruturadas e evoluções cronológicas associadas aos atendimentos e ao paciente. |
| RF08 | Financeiro | Acompanhar valores previstos, recebidos e pendentes, pagamentos de pacientes e repasses parciais da clínica. |
| RF09 | Financeiro | Apoiar fechamento mensal da parceira por competência, sem presumir fórmula de comissão. |
| RF10 | Relatórios | Apresentar atendimentos, faltas, desmarcações e indicadores por período; prever impressão ou PDF. |
| RF11 | Integrações | Considerar confirmação por WhatsApp e transcrição de voz com revisão; formas de operação dependem de definição. |

## Regras originais

- **RN01:** Um profissional não pode ter dois atendimentos conflitantes no mesmo horário.
- **RN02:** Faltas sem aviso em planos de saúde contabilizam uma sessão; desmarcações prévias não contabilizam.
- **RN03:** Atendimentos particulares devem ser pagos antecipadamente, no início do pacote ou no dia da sessão.
- **RN04:** Atendimentos domiciliares aceitam apenas Pix e dinheiro.
- **RN05:** Profissionais parceiras não acessam informações financeiras.
- **RN06:** Nome, nascimento, CPF, telefone e endereço são dados cadastrais padrão; o nome do responsável é exigido condicionalmente para crianças.

RN02 determina a contabilização da sessão, mas detalhes como aviso e ajustes seguem pendentes. RN03 registra a condição de pagamento; ainda é necessário definir como o sistema verifica e trata exceções. Para o cadastro nesta entrega, pacientes menores de 18 anos exigem nome de responsável; a forma de comprovação continua pendente.

## Acesso

A administradora acessa agenda geral, pacientes, prontuários, pacotes, financeiro, relatórios e configurações. Para o cadastro nesta entrega, administradora e parceira podem listar, consultar e editar pacientes; a criação é reservada à administradora. A parceira acessa sua própria agenda, presença de seus atendimentos, avaliações e evoluções autorizadas e seu total mensal de atendimentos. Nesta fase, a parceira consulta e registra avaliações de um paciente somente enquanto houver ao menos um atendimento próprio não cancelado com ele. O bloqueio financeiro deve ser aplicado no servidor, inclusive em consultas, exportações e respostas de erros, além da interface. Na implementação atual, a parceira pode registrar evolução vinculada a atendimento próprio não cancelado; o plano aprovado restringirá novos registros a atendimentos realizados.

## Requisitos não funcionais

- Interface web pensada primeiro para celular.
- Validação das entradas e autorização no servidor em toda operação sensível.
- Proteção de credenciais, dados pessoais e registros clínicos; não usar informações reais em testes ou demonstrações.
- Registro de alterações clínicas relevantes, backups e testes periódicos de recuperação.
- Estratégia de retenção e exclusão a confirmar conforme obrigações aplicáveis, com avaliação jurídica e profissional apropriada.
- Acessibilidade, clareza de navegação e manutenção por equipe pequena.

## Fora do escopo inicial

Contas de pacientes, responsáveis ou recepcionistas, SaaS para múltiplas clínicas e integrações não confirmadas. O estado de cada módulo e o trabalho restante constam do plano e do progresso de implementação.
