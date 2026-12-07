# Contrato inicial da API — Demo Web II

Este documento é o acordo para implementação paralela, versão `v1`. Estão implementados a verificação de saúde, login, identificação, logout, controle de acesso, cadastro de pacientes, registro e consulta de avaliações, o módulo de agenda (consulta por período/data/semana, criação, recorrência semanal, remarcação, frequência e cancelamento com proteção contra conflitos concorrentes) e o módulo de pacotes e consumo de sessões; os endpoints de criação e consulta de evoluções também estão implementados. Não enviar dados reais para o ambiente de desenvolvimento.

## Convenções compartilhadas

- Base local: `http://127.0.0.1:3333/api/v1`; JSON em UTF-8 e `Content-Type: application/json` para corpos JSON. O frontend Next.js poderá usar `http://localhost:3000`; a origem permitida no desenvolvimento é definida por `FRONTEND_ORIGIN`.
- IDs são strings UUID v4 opacas geradas no servidor; `patientId`, `professionalId`, `sessionId` e `packageId` referenciam as respectivas entidades. Não usar nomes nem IDs do protótipo como chave. O pacote, quando informado, deve pertencer ao paciente da sessão; o banco já garante esse vínculo.
- Os instantes `startsAt` e `endsAt` usam RFC 3339 com offset explícito na entrada e UTC com `Z` na saída. `endsAt` deve ser posterior a `startsAt`; os intervalos são semiabertos `[startsAt, endsAt)`. `timeZone` é um identificador IANA, por exemplo `America/Fortaleza`, usado para exibir e gerar recorrências no horário local. Datas civis sem hora, quando introduzidas, usam `YYYY-MM-DD` e não representam um instante.
- Status de sessão: `CONFIRMED` (agendado), `COMPLETED` (presença), `MISSED` (falta), `CANCELLED` (desmarcado, libera horário). Falta não é presença; não presumir que toda falta consome pacote. Os módulos de agenda e pacotes aplicam consumo e auditoria em transação, e o banco restringe conflitos concorrentes.
- Transições para `COMPLETED` ou `MISSED`, inclusive correções, são rejeitadas antes de `endsAt`; cancelamento antecipado continua permitido.
- Os perfis são `ADMIN` (desenvolvedor/administrador do sistema), `USER` (fisioterapeuta responsável pela clínica) e `PARTNER` (fisioterapeuta parceiro). Autorização é feita no servidor em cada operação, inclusive acesso ao registro específico; ocultar botões não é proteção. `ADMIN` pode listar e criar contas de qualquer papel (`ADMIN`, `USER`, `PARTNER`), sem acesso aos dados clínicos, agenda, pacotes, relatórios ou financeiro e sem editar ou desativar contas. `USER` possui gestão operacional e financeira completa da clínica e pode criar/gerenciar exclusivamente contas `PARTNER`. `PARTNER` atua apenas na própria agenda, não gerencia usuários e não recebe dados financeiros. Para avaliações e evoluções, ela precisa de ao menos um atendimento próprio não cancelado com o paciente; o vínculo da evolução exige uma de suas sessões realizadas (`COMPLETED`).
- Quando uma rota/atributo opcional não estiver definido, a implementação deve documentar antes de liberar seu uso. Mudanças incompatíveis requerem acordo da dupla e nova versão do contrato.

## Autenticação

`POST /auth/login` é público e recebe `{"username":"admin","password":"CuidarDemo123!"}`. Resposta `200`: `{"accessToken":"<jwt>","tokenType":"Bearer","expiresIn":900,"professional":{"id":"11111111-1111-4111-8111-111111111111","name":"Profissional Demo","username":"admin","role":"ADMIN"}}`. O seed local fornece essa conta (`admin`) e `parceira`, com a mesma senha fictícia; não use essas credenciais fora do banco local de demonstração.

O token de acesso é um **JWT (RFC 7519)** assinado com algoritmo explícito `HS256` (`sub`, `jti`, `username`, `role`, `iss`, `aud`, `iat`, `exp`), expira em 900 segundos (configurável por `JWT_EXPIRES_IN`) e deve ser enviado como `Authorization: Bearer <jwt>` nas demais rotas, exceto saúde e login. Em produção, `JWT_SECRET` é obrigatório com pelo menos 32 bytes. Somente o hash SHA-256 do token (vinculado ao `jti`) é armazenado no servidor em `AuthSession`, permitindo revogação imediata em `POST /auth/logout` e validação do estado atual da conta e perfil a cada requisição. `GET /auth/me` identifica a profissional autenticada (`id`, `name`, `username`, `role`). Ao expirar, faça novo login. Não persista o token em `localStorage`. Credenciais inválidas retornam `401` sem indicar se o usuário existe; o login aceita até 10 tentativas por IP por minuto e retorna `429` ao exceder o limite. Esse limite é local a cada processo. HTTPS é necessário fora do ambiente local.

No frontend, o prazo informado em `expiresIn` ou um `401` de uma requisição autenticada bloqueia a sessão e apresenta novo login; credenciais inválidas no login não são tratadas como expiração de outra sessão. O token expirado não é reutilizado em novas requisições. A sessão conectada não muda automaticamente para demonstração.

Rotas são privadas por padrão. Cada novo recurso privado deve declarar seus perfis com `@Roles(...)`; sem uma política explícita, a API nega acesso mesmo ao usuário autenticado. A sessão é validada no banco a cada requisição, então a desativação da conta e alterações de perfil têm efeito imediato. O módulo financeiro restringe o acesso ao perfil `USER` e protege respostas, exportações e operações.

## Erros

As rotas devolvem erros em `application/json` na mesma estrutura, sem dados sensíveis ou detalhes internos:

```json
{"error":{"code":"VALIDATION_ERROR","message":"Dados inválidos.","details":[{"field":"endsAt","message":"Deve ser posterior ao início."}]}}
```

`details` é uma lista, vazia quando não houver detalhes por campo. Códigos: `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 PATIENT_CONFLICT`, `409 CONFLICT`, `409 SCHEDULE_CONFLICT`, `429 TOO_MANY_REQUESTS`, `500 INTERNAL_ERROR`, `501 NOT_IMPLEMENTED`, `503 SERVICE_UNAVAILABLE`. O servidor pode usar `404` para não revelar existência de recurso fora do escopo. Não expor rastreamentos, SQL, credenciais ou dados clínicos nos erros.

## Rotas previstas

| Método e rota | Finalidade | Resposta de sucesso |
| --- | --- | --- |
| `GET /health` | API e conexão com banco; pública; **já implementada** | `200 {"status":"ok","database":"ok"}`; falha `503 SERVICE_UNAVAILABLE` |
| `POST /auth/login` | Iniciar acesso; pública (retorna JWT e define cookie `HttpOnly` `cuidar_session`) | `200`, conforme seção de autenticação |
| `GET /auth/session` | Restaurar a sessão JWT ativa a partir do cookie `HttpOnly` ao recarregar a página (`Cache-Control: no-store`); pública | `200` com o mesmo formato do login; `401` se ausente/expirada |
| `GET /auth/me` | Identificar profissional autenticada pelo JWT | `200 {"id":"<uuid>","name":"Profissional Demo","username":"admin","role":"ADMIN"}` |
| `POST /auth/logout` | Encerrar a sessão atual e limpar o cookie `HttpOnly` | `204`, sem corpo |
| `GET /users` | Listar contas gerenciáveis (`ADMIN` vê todos os papéis com `clinicId`/`clinicName`; `USER` vê apenas `PARTNER` da própria clínica; `PARTNER` recebe `403`); **já implementada** | `200 {"items":[<usuário>],"allowedRolesToCreate":["PARTNER"]}` |
| `POST /users` | Criar conta de usuário (`ADMIN` cria `ADMIN`, `USER` como nova clínica independente ou `PARTNER` informando `clinicId` da clínica `USER`; `USER` cria apenas `PARTNER` na própria clínica); **já implementada** | corpo `{"name":"...","username":"...","password":"...","role":"PARTNER","clinicId":"<uuid opcional>"}`; `201 <usuário>` |
| `PATCH /users/{userId}` | Editar conta gerenciável (`ADMIN` edita contas; `USER` edita apenas `PARTNER` da própria clínica; trocar senha de outro usuário revoga JWTs ativos; alteração de papel após criação é bloqueada); **já implementada** | corpo parcial com `name`, `username`, `email` (`null` limpa) ou `password` (opcional); `200 <usuário>` |
| `PATCH /users/{userId}/status` | Ativar ou desativar conta gerenciável (`ADMIN` gerencia contas; `USER` gerencia apenas `PARTNER` da própria clínica; desativar revoga JWTs ativos imediatamente); **já implementada** | corpo `{"active":false}`; `200 <usuário>` |
| `GET /finance?month=YYYY-MM` | Resumo financeiro operacional e conciliação mensal (`USER`) | `200 <conciliação>` para gestão clínica; `403` para parceira |
| `GET /finance/entries?page=1&limit=20&competenceMonth=&direction=&category=&status=&patientId=` | Listar títulos financeiros manuais (`RECEIVABLE`/`PAYABLE`) com valores em centavos inteiros, liquidações, estornos e saldos (`USER`) | `200 {"totalEntries":1,"items":[<título>],"page":1,"limit":20,"hasMore":false}`; `403` para parceira |
| `POST /finance/entries` | Criar título manual a receber (`PATIENT_BILLING`/`CLINIC_TRANSFER`) ou a pagar (`PARTNER_PAYMENT`/`OPERATIONAL_EXPENSE`), em centavos inteiros, aceitando `Idempotency-Key` e vínculo opcional com paciente/profissional/pacote/sessão | `201 <título>`; `403` para parceira |
| `POST /finance/entries/{entryId}/settlements` | Registrar liquidação parcial/total (recebimento, repasse ou pagamento manual) com bloqueio concorrente, `Idempotency-Key` e validação domiciliar (`collectionLocation: "HOME"` aceita apenas `PIX` ou `CASH`) | `201 <título atualizado>`; `409 CONFLICT` se exceder saldo; `403` para parceira |
| `POST /finance/entries/{entryId}/reversals` | Registrar estorno auditado preservando o histórico da liquidação original, exigindo `reason` e respeitando saldo estornável | `201 <título atualizado>`; `409 CONFLICT` se exceder liquidação; `403` para parceira |
| `GET /finance/reports/reconciliation?month=YYYY-MM` | Relatório de conciliação mensal separando produção por competência (`competence`) e caixa por data (`cash`), sem duplicar repasses nem inventar quitação de dados antigos | `200 <conciliação>`; `403` para parceira |
| `GET /patients?page=1&limit=20` | Listar pacientes com responsável quando informado | `200 {"items":[{"id":"33333333-3333-4333-8333-333333333333","name":"Paciente Exemplo","guardian":"Responsável Exemplo"}],"page":1,"limit":20,"hasMore":false}`; `guardian` pode ser `null` |
| `POST /patients/search` | Buscar por nome sem distinguir maiúsculas e minúsculas; corpo `{"q":"Exemplo","page":1,"limit":20}` | `200` paginado com itens contendo apenas `id` e `name` |
| `GET /patients/{patientId}` | Consultar dados cadastrais | `200 <paciente>`; `404` se não existir |
| `POST /patients` | Cadastrar paciente; apenas administradora | `201 <paciente>`; `409 PATIENT_CONFLICT` se CPF já cadastrado |
| `PATCH /patients/{patientId}` | Editar campos cadastrais | `200 <paciente>`; `400` para dados inválidos ou registro incompleto |
| `GET /patients/{patientId}/assessments?page=1&limit=20` | Consultar avaliações autorizadas, em ordem decrescente de data, com `version` e `revisions` imutáveis | `200 {"items":[<avaliação>],"page":1,"limit":20,"hasMore":false}` |
| `POST /patients/{patientId}/assessments` | Registrar avaliação de paciente autorizado | `201 <avaliação>`; autoria vem da sessão autenticada; cria revisão inicial `v1` |
| `POST /patients/{patientId}/assessments/{assessmentId}/amendments` | Retificar avaliação (autora autorizada ou responsável pela clínica) preservando original e histórico de revisões | corpo `{"expectedVersion":1,"reason":"...","assessmentDate":"YYYY-MM-DD","complaint":"...","specific":{...}}`; `201 <avaliação>`; `403` fora de autoria; `409 CONFLICT` versão concorrente |
| `GET /patients/{patientId}/evolutions?page=1&limit=20` | Listar evoluções autorizadas, incluindo `session` vinculada, `version` e `revisions` imutáveis | `200 {"items":[<evolução>],"page":1,"limit":20,"hasMore":false}` |
| `GET /patients/{patientId}/evolutions/sessions?page=1&limit=20&fromDate=&toDate=` | Listar atendimentos realizados (`COMPLETED`) elegíveis para evolução, paginados (1 a 50) e filtráveis por período (`YYYY-MM-DD`) | `200 {"items":[{"id":"<uuid>","startsAt":"<instante>","endsAt":"<instante>","timeZone":"America/Fortaleza","status":"COMPLETED","professional":{"id":"<uuid>","name":"..."}}],"page":1,"limit":20,"hasMore":false}` |
| `POST /patients/{patientId}/evolutions` | Registrar evolução vinculada a atendimento realizado (`COMPLETED`) elegível; recusa data futura ou anterior ao nascimento conhecido | corpo `{"sessionId":"<uuid>","evolutionDate":"YYYY-MM-DD","notes":"..."}`; `201 <evolução>` com `session` e revisão inicial `v1` |
| `POST /patients/{patientId}/evolutions/{evolutionId}/amendments` | Retificar evolução (autora autorizada ou responsável pela clínica) preservando original e histórico de revisões | corpo `{"expectedVersion":1,"reason":"...","evolutionDate":"YYYY-MM-DD","notes":"..."}`; `201 <evolução>`; `403` fora de autoria; `409 CONFLICT` versão concorrente |
| `GET /patients/{patientId}/attendance-history?page=1&limit=20` | Listar histórico paginado de datas de comparecimento (`COMPLETED`) do paciente para atestado, sem limite de 90 dias (exclui faltas e desmarcações), aceitando filtro opcional `fromDate=YYYY-MM-DD`, `toDate=YYYY-MM-DD` ou `date=YYYY-MM-DD`; **já implementada** | `200 {"patientId":"<uuid>","patientName":"...","totalCompleted":3,"items":[<presença>],"page":1,"limit":20,"hasMore":false}` |
| `GET /patients/{patientId}/sessions?page=1&limit=20&fromDate=&toDate=&status=` | Listar histórico completo e paginado de sessões do paciente independente da agenda, filtrável por período e `status` (`CONFIRMED`, `COMPLETED`, `MISSED`, `CANCELLED`); parceira vê apenas suas sessões de paciente autorizado | `200 {"patientId":"<uuid>","patientName":"...","totalSessions":6,"items":[{"sessionId":"<uuid>","patientId":"<uuid>","sessionDate":"YYYY-MM-DD","startsAt":"<instante>","endsAt":"<instante>","timeZone":"America/Fortaleza","status":"COMPLETED","serviceLocation":"CLINIC","professional":{"id":"<uuid>","name":"..."},"packageId":"<uuid>","consumptionReason":"COMPLETED_ATTENDANCE"}],"page":1,"limit":20,"hasMore":false}` |
| `GET /reports/weekly-summary?week=YYYY-MM-DD` | Resumo semanal operacional separando realizados (`completed`), faltas (`missed`), desmarcações (`cancelled`), confirmados e pacientes ausentes, respeitando o escopo da parceira sem valores financeiros; **já implementada** | `200 {"weekStart":"YYYY-MM-DD","weekEnd":"YYYY-MM-DD","timeZone":"America/Fortaleza","scope":{...},"totals":{"completed":2,"missed":1,"cancelled":1,"confirmed":0,"totalScheduled":4},"absentPatients":[...]}` |
| `GET /reports/monthly-summary?month=YYYY-MM` | Totais operacionais do mês (`completed`, `missed`, `cancelled`, `confirmed`) no escopo autorizado e sem dados financeiros; **já implementada** | `200 {"month":"YYYY-MM","timeZone":"America/Fortaleza","scope":{...},"totals":{"completed":10,"missed":1,"cancelled":1,"confirmed":0,"totalScheduled":12}}` |
| `GET /professionals` | Listar profissionais acessíveis | `200 {"items":[{"id":"11111111-1111-4111-8111-111111111111","name":"Profissional Demo"}]}` |
| `GET /packages?patientId=<uuid>` | Listar pacotes do paciente autorizado com saldo de sessões e detalhamento de consumo (`completedSessionsCount`, `healthPlanBillableAbsencesCount`, `consumptions`); **já implementada** | `200 {"items":[{"id":"44444444-4444-4444-8444-444444444444","patientId":"33333333-3333-4333-8333-333333333333","coverageType":"PRIVATE","totalSessions":10,"usedSessions":0,"remainingSessions":10,"completedSessionsCount":0,"healthPlanBillableAbsencesCount":0,"consumptions":[]}]}` |
| `GET /packages/{packageId}` | Consultar saldo e registros de consumo de um pacote específico; **já implementada** | `200 <pacote>` |
| `POST /packages` | Criar pacote de sessões (`PRIVATE` ou `HEALTH_PLAN`, sem campos financeiros), restrito à responsável pela clínica; **já implementada** | corpo `{"patientId":"<uuid>","totalSessions":10,"coverageType":"HEALTH_PLAN"}`; `201 <pacote>` |
| `GET /sessions?from=<instante>&to=<instante>` | Listar agenda autorizada por interseção com período semiaberto `[from, to)` (ou por `date=YYYY-MM-DD` / `week=YYYY-MM-DD` com `timeZone` opcional); **já implementada** | `200 {"items":[<sessão>]}` |
| `POST /sessions` | Criar uma sessão (ou série semanal se `repeatMonths: 1\|2\|3` for enviado pela responsável pela clínica), começando como `CONFIRMED`; **já implementada** | `201 <sessão>`; conflito `409 SCHEDULE_CONFLICT` (com lista de ocorrências conflitantes em `details`) |
| `POST /sessions/series` | Criar série recorrente semanal por 1, 2 ou 3 meses (`repeatMonths`), restrita à responsável pela clínica; **já implementada** | `201 {"seriesId":"<uuid>","repeatMonths":1,"items":[<sessão>]}`; conflito `409 SCHEDULE_CONFLICT` |
| `PATCH /sessions/{sessionId}` | Remarcar início/fim com alcance `scope` (`SINGLE`, `THIS_AND_FUTURE` ou `ALL`), sem reescrever atendimentos históricos; **já implementada** | corpo `{"startsAt":"<instante>","endsAt":"<instante>","scope":"SINGLE"}`; `200 <sessão>` |
| `PATCH /sessions/{sessionId}/status` | Alterar status (`CONFIRMED`, `COMPLETED`, `MISSED`, `CANCELLED`), registrando autora e ajustando o consumo do pacote na mesma transação; correção administrativa (`correction: true`) de sessão `COMPLETED` com evolução vinculada exige `reason` (mín. 3 chars) e preserva a evolução marcando `statusDivergence`; **já implementada** | corpo `{"status":"COMPLETED","correction":false,"reason":"..."}`; `200 <sessão>` |
| `PATCH /sessions/{sessionId}/status/correction` | Corrigir status de sessão encerrada e ajustar o saldo do pacote sem duplicar débito (restrito à responsável pela clínica); **já implementada** | corpo `{"status":"CANCELLED","reason":"..."}`; `200 <sessão>` |
| `GET /sessions/{sessionId}/status-history` | Consultar trilha de auditoria das mudanças de status da sessão autorizada, incluindo `reason` quando informada; **já implementada** | `200 {"items":[{"id":"<uuid>","sessionId":"<uuid>","previousStatus":"CONFIRMED","newStatus":"COMPLETED","reason":null,"changedById":"<uuid>","changedBy":{"id":"<uuid>","name":"...","role":"..."},"changedAt":"<instante>"}]}` |
| `GET /sessions/pending-evolutions?page=1&limit=20&professionalId=` | Listar sessões realizadas (`COMPLETED`) sem evolução clínica vinculada no escopo da profissional autenticada (`PARTNER` vê apenas suas sessões; `403` se informar outra profissional) | `200 {"totalPending":1,"items":[{"sessionId":"<uuid>","sessionDate":"YYYY-MM-DD","startsAt":"<instante>","endsAt":"<instante>","timeZone":"America/Fortaleza","serviceLocation":"CLINIC","patient":{"id":"<uuid>","name":"..."},"professional":{"id":"<uuid>","name":"..."}}],"page":1,"limit":20,"hasMore":false}` |
| `PATCH /sessions/{sessionId}/package` | Alterar vínculo explicitamente com `packageId` UUID ou `null` (avulsa). Parceira apenas em sessão própria confirmada; correção de sessão encerrada exige USER e `reason` não vazio. Ajuste de consumo e histórico são transacionais. | `200 <sessão>`; validação `400`; acesso negado `403`; concorrência `409` |
| `GET /sessions/{sessionId}/package-history` | Consultar histórico de alterações de pacote da sessão autorizada, incluindo pacote anterior, novo, justificativa, autoria e instante. | `200 {"items":[<alteração>]}` |
| `POST /sessions/{sessionId}/cancel` | Atalho semântico para cancelar sessão (ou próximas da série via `scope`) e liberar o intervalo preservando o registro; **já implementada** | `200 <sessão>` com `status: "CANCELLED"` |

Ao alterar, remarcar ou cancelar atendimentos, uma mudança concorrente no mesmo registro pode retornar `409 CONFLICT`; o cliente deve atualizar os dados antes de tentar novamente. Em operações de série, uma ocorrência alterada concorrentemente cancela a operação inteira, sem alterações parciais ou histórico duplicado. `409 SCHEDULE_CONFLICT` continua identificando um horário ocupado.

As listas retornam `items: []` quando vazias. Em pacientes, `page` começa em 1 e `limit` varia entre 1 e 50, com padrão 20; a listagem contém somente identificador e nome. A busca recebe `q` no corpo, evitando nomes na URL; não registrar corpos de requisição ou resposta em logs. Responsável pela clínica e parceira podem listar, consultar e editar todos os pacientes nesta entrega; apenas a responsável pela clínica pode criar. As respostas de pacientes e avaliações usam `Cache-Control: no-store`. Criação de pacotes e evoluções já está implementada. Todas as rotas previstas, exceto health e login, exigem token.

### Avaliações e histórico clínico

O histórico desta entrega contém avaliações e evoluções. A responsável pela clínica acessa avaliações de todos os pacientes. A parceira pode ler e escrever avaliações somente se houver ao menos um atendimento dela com o paciente em status `CONFIRMED`, `COMPLETED` ou `MISSED`, independentemente da data. Um atendimento `CANCELLED` não concede acesso; se todos forem cancelados, a parceira perde acesso imediatamente. A permissão dá acesso ao histórico de avaliações do paciente, inclusive às escritas por outra profissional. Para não revelar a existência do prontuário, paciente inexistente e paciente fora do escopo retornam o mesmo `404`. A verificação ocorre no servidor em toda leitura ou gravação.

Há dois modelos estruturados e versionados (`templateVersion`: `1` para registros legados/simples e `2` para registros estruturados). Ambos aceitam `assessmentDate` (`YYYY-MM-DD`, não futura em `America/Fortaleza` e não anterior à data de nascimento conhecida do paciente), `complaint` (obrigatório), `history`, `goals`, `findings`, `limitations`, `treatmentPlan` (opcionais, até 2000 caracteres cada) e `measurements` (opcional, até 30 itens `{"name":"...","value":"...","unit":"..."}`, sem valores de referência ou pontuação presumidos). `type` é `RESPIRATORY` ou `MOTOR`; `specific` deve ter pelo menos um campo preenchido. O modelo respiratório aceita `pattern` e `effort`; o motor aceita `movement` e `balance`. Campos de outro modelo, identificador de autoria enviado pelo cliente e campos desconhecidos são rejeitados. A autoria é sempre a profissional autenticada. Retificações preservam o original e todas as versões em `revisions`.

Exemplo fictício de requisição:

```http
POST /api/v1/patients/33333333-3333-4333-8333-333333333333/assessments HTTP/1.1
Authorization: Bearer <token>
Content-Type: application/json

{
  "type": "RESPIRATORY",
  "assessmentDate": "2026-11-01",
  "complaint": "Queixa fictícia",
  "history": "Histórico fictício",
  "goals": "Objetivo fictício",
  "specific": { "pattern": "Padrão fictício", "effort": "Esforço fictício" }
}
```

Resposta `201` (identificadores e informações fictícios):

```json
{
  "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  "patientId": "33333333-3333-4333-8333-333333333333",
  "type": "RESPIRATORY",
  "assessmentDate": "2026-11-01",
  "complaint": "Queixa fictícia",
  "history": "Histórico fictício",
  "goals": "Objetivo fictício",
  "specific": { "pattern": "Padrão fictício", "effort": "Esforço fictício" },
  "author": { "id": "11111111-1111-4111-8111-111111111111", "name": "Profissional Demo" },
  "createdAt": "2026-11-24T12:00:00.000Z"
}
```

Para o modelo motor, substitua `type` por `MOTOR` e use `specific: {"movement":"Movimento fictício","balance":"Equilíbrio fictício"}`. Campos opcionais não preenchidos retornam `null`. A listagem aceita `page` (começa em 1) e `limit` (1 a 50, padrão 20); ordena por data de avaliação, criação e ID, todos decrescentes. Respostas, corpos e conteúdo clínico não devem ser registrados em logs.

### Exemplo de cadastro de paciente

```http
POST /api/v1/patients HTTP/1.1
Authorization: Bearer <token-da-responsavel>
Content-Type: application/json

{
  "name": "Paciente Exemplo",
  "birthDate": "2015-05-10",
  "cpf": "000.000.002-72",
  "phone": "(85) 99999-9999",
  "address": "Rua Fictícia, 100",
  "guardian": "Responsável Exemplo"
}
```

Resposta `201` (todos os dados são fictícios; ID ilustrativo):

```json
{
  "id": "66666666-6666-4666-8666-666666666666",
  "name": "Paciente Exemplo",
  "birthDate": "2015-05-10",
  "cpf": "00000000272",
  "phone": "85999999999",
  "address": "Rua Fictícia, 100",
  "guardian": "Responsável Exemplo"
}
```

`name`, `birthDate`, `cpf`, `phone` e `address` são obrigatórios. `birthDate` é uma data civil válida (`YYYY-MM-DD`), não futura, avaliada em `America/Fortaleza`. CPF é validado pelos dígitos verificadores, deve ser único e é salvo com 11 dígitos. Telefone brasileiro exige DDD e é salvo somente com 10 ou 11 dígitos; código de país 55 opcional é removido. `guardian` é obrigatório para menores de 18 anos e pode ser `null` para adultos. `PATCH` aceita apenas os campos cadastráveis e valida o registro completo após aplicar as mudanças. Cadastros anteriores à migração podem retornar `null` nos novos campos; devem ser completados na edição. As buscas por nome e os dados de pacientes não devem ser registrados em logs.

### Exemplo de criação de sessão

```http
POST /api/v1/sessions HTTP/1.1
Authorization: Bearer <token>
Content-Type: application/json

{
  "patientId": "33333333-3333-4333-8333-333333333333",
  "professionalId": "11111111-1111-4111-8111-111111111111",
  "packageId": "44444444-4444-4444-8444-444444444444",
  "startsAt": "2026-12-01T17:20:00-03:00",
  "endsAt": "2026-12-01T17:50:00-03:00",
  "timeZone": "America/Fortaleza",
  "serviceLocation": "CLINIC"
}
```

Resposta `201` (IDs gerados pelo servidor; o ID abaixo é ilustrativo):

```json
{
  "id": "55555555-5555-4555-8555-555555555555",
  "patientId": "33333333-3333-4333-8333-333333333333",
  "professionalId": "11111111-1111-4111-8111-111111111111",
  "packageId": "44444444-4444-4444-8444-444444444444",
  "startsAt": "2026-12-01T20:20:00.000Z",
  "endsAt": "2026-12-01T20:50:00.000Z",
  "timeZone": "America/Fortaleza",
  "serviceLocation": "CLINIC",
  "status": "CONFIRMED"
}
```

`serviceLocation` é obrigatório na criação de sessão ou série: `CLINIC` (clínica) ou `HOME` (domicílio). Cada ocorrência da série recebe o local escolhido; sessões anteriores à migração retornam `null`, sem atribuição presumida. Remarcações preservam o local.

`packageId` pode ser omitido ou `null` na criação e é devolvido como `null` quando ausente. A sessão do seed já ocupa esse horário: implementações futuras devem rejeitar a criação duplicada com `409`.

A agenda rejeita sobreposição de horários para a mesma profissional ou o mesmo paciente, inclusive entre profissionais diferentes, em criação e remarcação de atendimentos e séries. Horários consecutivos são permitidos. Atendimentos cancelados não bloqueiam o horário. Sobreposições anteriores são preservadas para revisão.

Apenas `USER` e `PARTNER` podem acessar os recursos clínicos; a responsável (`USER`) pode retificar registros de outras autoras com justificativa. `ADMIN` mantém acesso à autenticação e à listagem e criação de contas.
