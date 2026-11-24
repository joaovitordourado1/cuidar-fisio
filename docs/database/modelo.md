# Modelo de dados preliminar

Este documento detalha a proposta conceitual. O esquema inicial executável está em `backend/prisma/schema.prisma` e inclui profissionais, pacientes, pacotes e sessões; os demais conceitos e regras abaixo permanecem sujeitos a validação e implementação.

O cadastro de pacientes valida os campos obrigatórios na API e armazena CPF único normalizado. A migração mantém campos novos anuláveis para preservar registros anteriores incompletos; ao editar um registro legado, é necessário completar os campos obrigatórios. Novos cadastros não podem ser criados incompletos pela API.

As avaliações são registros independentes associados diretamente ao paciente e à profissional autora. A versão atual oferece modelos demonstrativos `RESPIRATORY` e `MOTOR` com campos comuns e específicos; não existe ainda uma tabela própria de prontuário nem um vínculo obrigatório da avaliação a um atendimento. O atendimento não cancelado é usado para verificar o acesso da parceira ao paciente, não para determinar consumo de pacote.

## Entidades e relacionamentos

| Entidade | Informações conceituais | Relações propostas |
| --- | --- | --- |
| Profissional | Identidade, dados profissionais, situação e perfil de acesso | Uma profissional pode ter muitos agendamentos; uma conta de acesso pode estar associada a ela. |
| Conta de acesso | Identidade de autenticação, perfil e situação | Uma conta identifica uma profissional; detalhes da credencial dependem da solução de autenticação. |
| Paciente | Dados cadastrais e responsável quando exigido | Um paciente pode ter muitos agendamentos e pacotes; possui histórico clínico. |
| Prontuário | Referência ao histórico clínico de um paciente | Proposta de um prontuário por paciente, contendo avaliações e evoluções. |
| Avaliação | Dados estruturados da avaliação, autoria e data | Pertence ao prontuário; vínculo com atendimento inicial e efeito no pacote dependem de confirmação. |
| Evolução | Registro clínico, autoria e data | Pertence ao prontuário e ao atendimento correspondente. |
| Agendamento | Início, fim, modalidade, local e status | Pertence a um paciente e a uma profissional; pode pertencer a uma série e a um pacote. |
| Série de recorrência | Regra semanal, período e referências necessárias | Uma série gera vários agendamentos; como aplicar alterações é pendente. |
| Pacote de tratamento | Paciente, quantidade de sessões e condições pactuadas | Um paciente pode ter vários pacotes; um pacote pode estar associado a muitos atendimentos. |
| Pagamento | Valor, data, meio e referência à obrigação | Pode haver pagamentos parciais somente se a regra de negócio permitir; forma de alocação em pacote ou atendimento é pendente. |
| Repasse da clínica | Valor recebido, data e referência de origem | Pode haver vários repasses parciais; o modo de atribuí-los aos valores esperados é pendente. |
| Fechamento de parceira | Profissional, período de competência, estado e valores apurados | Um fechamento se refere a uma profissional e a um período; critérios de cálculo e ajustes são pendentes. |
| Notificação WhatsApp | Atendimento relacionado, data, estado e referência de entrega | Um atendimento pode ter várias notificações; integração e retenção de conteúdo são pendentes. |
| Histórico de alteração clínica | Autor, data, ação e referência ao registro | Mantém rastreabilidade relevante sem pressupor exclusão ou substituição silenciosa. |

## Restrições e cuidados

- Cada agendamento precisa de um paciente, uma profissional, início e fim válidos. O intervalo deve permitir detectar sobreposição; a regra RN01 deve resistir a gravações concorrentes no banco, não apenas na interface. Definir quais status liberam horário antes de implementar a restrição.
- A presença real é distinta do consumo de sessão: um atendimento **realizado** representa comparecimento; uma **falta** pode consumir sessão quando RN02 se aplica. A definição detalhada do consumo e seus ajustes continua aberta.
- Evoluções devem permanecer ligadas ao paciente por meio do prontuário e ao agendamento correto, assegurando que ambos se refiram ao mesmo paciente.
- Valores previstos, pagamentos recebidos e repasses são conceitos diferentes. Um pagamento antecipado de pacote não é novamente receita quando uma sessão ocorre. Definir regime, alocação de pagamentos, datas e correções antes de criar cálculos.
- Saldos e sessões usadas devem ser derivados dos registros de origem, salvo justificativa de desempenho e estratégia explícita de consistência.
- Não excluir ou reescrever histórico clínico sem definir a política aplicável, permissões e rastreabilidade. Retenção e exclusão dependem de avaliação adequada.
- Dados sensíveis e identificadores pessoais não devem aparecer em exemplos reais, seeds, logs ou repositório. O modelo não substitui análise jurídica, clínica e de segurança.

## Decisões ainda necessárias

Vínculo de avaliação com atendimento e pacote; regras de cancelamento e sobreposição; origem e alocação dos valores esperados; permissão de pagamentos parciais; critérios de fechamento; tratamento de correções; política de acesso ao prontuário. Ver [pendências](../decisions/decisoes-e-pendencias.md).
