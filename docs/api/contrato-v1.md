# Contrato inicial da API — Demo Web II

Este documento é o acordo para implementação paralela, versão `v1`. Estão implementados a verificação de saúde, login, identificação, logout, controle de acesso e o módulo de agenda (consulta por período/data/semana, criação, remarcação, cancelamento e proteção contra conflitos concorrentes); os endpoints de pacientes, pacotes e prontuário ainda são contratos de trabalho. O frontend atual continua no armazenamento local. Não enviar dados reais para o ambiente de desenvolvimento.

## Convenções compartilhadas

- Base local: `http://127.0.0.1:3333/api/v1`; JSON em UTF-8 e `Content-Type: application/json` para corpos JSON. O frontend Next.js poderá usar `http://localhost:3000`; a origem permitida no desenvolvimento é definida por `FRONTEND_ORIGIN`.
- IDs são strings UUID v4 opacas geradas no servidor; `patientId`, `professionalId`, `sessionId` e `packageId` referenciam as respectivas entidades. Não usar nomes nem IDs do protótipo como chave. O pacote, quando informado, deve pertencer ao paciente da sessão; o banco já garante esse vínculo.
- Os instantes `startsAt` e `endsAt` usam RFC 3339 com offset explícito na entrada e UTC com `Z` na saída. `endsAt` deve ser posterior a `startsAt`; os intervalos são semiabertos `[startsAt, endsAt)`. `timeZone` é um identificador IANA, por exemplo `America/Fortaleza`, usado para exibir e gerar recorrências no horário local. Datas civis sem hora, quando introduzidas, usam `YYYY-MM-DD` e não representam um instante.
- Status de sessão: `CONFIRMED` (agendado), `COMPLETED` (presença), `MISSED` (falta), `CANCELLED` (desmarcado, libera horário). Falta não é presença; não presumir que toda falta consome pacote. Os módulos de agenda e pacotes implementarão a regra de consumo e a auditoria em transação; a restrição de conflitos concorrentes também será implementada junto da agenda.
- Os perfis são `ADMIN` e `PARTNER`. Autorização é feita no servidor em cada operação, inclusive acesso ao registro específico; ocultar botões não é proteção. `PARTNER` atua apenas na própria agenda, não recebe dados financeiros e o acesso clínico ainda depende de regra explícita. Até essa regra existir, negar acesso clínico da parceira por padrão.
- Quando uma rota/atributo opcional não estiver definido, a implementação deve documentar antes de liberar seu uso. Mudanças incompatíveis requerem acordo da dupla e nova versão do contrato.

## Autenticação

`POST /auth/login` é público e recebe `{"email":"admin@example.test","password":"CuidarDemo123!"}`. Resposta `200`: `{"accessToken":"<token>","tokenType":"Bearer","expiresIn":900,"professional":{"id":"11111111-1111-4111-8111-111111111111","name":"Profissional Demo","role":"ADMIN"}}`. O seed local fornece essa conta e `parceira@example.test`, com a mesma senha fictícia; não use essas credenciais fora do banco local de demonstração.

O token é opaco, expira em 900 segundos e deve ser enviado como `Authorization: Bearer <token>` nas demais rotas, exceto saúde e login. Só seu hash é armazenado no servidor. `POST /auth/logout` invalida a sessão atual; `GET /auth/me` identifica a profissional. Ao expirar, faça novo login. Não persista o token em `localStorage`. Credenciais inválidas retornam `401` sem indicar se a conta existe; o login aceita até 10 tentativas por IP por minuto e retorna `429` ao exceder o limite. Esse limite é local a cada processo. HTTPS é necessário fora do ambiente local.

Rotas são privadas por padrão. Cada novo recurso privado deve declarar seus perfis com `@Roles(...)`; sem uma política explícita, a API nega acesso mesmo ao usuário autenticado. A sessão é validada no banco a cada requisição, então a desativação da conta e alterações de perfil têm efeito imediato. O módulo financeiro futuro deve manter a restrição `@Roles(Role.ADMIN)` no servidor e proteger todas as respostas, exportações e operações financeiras.

## Erros

As rotas devolvem erros em `application/json` na mesma estrutura, sem dados sensíveis ou detalhes internos:

```json
{"error":{"code":"VALIDATION_ERROR","message":"Dados inválidos.","details":[{"field":"endsAt","message":"Deve ser posterior ao início."}]}}
```

`details` é uma lista, vazia quando não houver detalhes por campo. Códigos: `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 SCHEDULE_CONFLICT` (previsto), `429 TOO_MANY_REQUESTS`, `500 INTERNAL_ERROR`, `501 NOT_IMPLEMENTED`, `503 SERVICE_UNAVAILABLE`. O servidor pode usar `404` para não revelar existência de recurso fora do escopo. Não expor rastreamentos, SQL, credenciais ou dados clínicos nos erros.

## Rotas previstas

| Método e rota | Finalidade | Resposta de sucesso |
| --- | --- | --- |
| `GET /health` | API e conexão com banco; pública; **já implementada** | `200 {"status":"ok","database":"ok"}`; falha `503 SERVICE_UNAVAILABLE` |
| `POST /auth/login` | Iniciar acesso; pública | `200`, conforme seção de autenticação |
| `GET /auth/me` | Identificar profissional autenticada | `200 {"id":"<uuid>","name":"Profissional Demo","role":"ADMIN"}` |
| `POST /auth/logout` | Encerrar a sessão atual | `204`, sem corpo |
| `GET /finance` | Ponto protegido; funcionalidade financeira ainda não implementada | `403` para parceira; `501` para administradora |
| `GET /patients` | Listar pacientes autorizados | `200 {"items":[{"id":"33333333-3333-4333-8333-333333333333","name":"Paciente Exemplo"}]}` |
| `POST /patients` | Cadastrar paciente | `201 {"id":"<uuid>","name":"Paciente Exemplo"}`; corpo `{"name":"Paciente Exemplo"}` |
| `GET /professionals` | Listar profissionais acessíveis | `200 {"items":[{"id":"11111111-1111-4111-8111-111111111111","name":"Profissional Demo"}]}` |
| `GET /packages?patientId=<uuid>` | Listar pacotes do paciente autorizado | `200 {"items":[{"id":"44444444-4444-4444-8444-444444444444","patientId":"33333333-3333-4333-8333-333333333333","totalSessions":10}]}` |
| `GET /sessions?from=<instante>&to=<instante>` | Listar agenda autorizada por interseção com período semiaberto `[from, to)` (ou por `date=YYYY-MM-DD` / `week=YYYY-MM-DD` com `timeZone` opcional); **já implementada** | `200 {"items":[<sessão>]}` |
| `POST /sessions` | Criar uma sessão com duração variável, começando como `CONFIRMED`; **já implementada** | `201 <sessão>`; conflito `409 SCHEDULE_CONFLICT` |
| `PATCH /sessions/{sessionId}` | Remarcar início/fim (e opcionalmente fuso ou profissional, quando autorizado); **já implementada** | corpo `{"startsAt":"<instante>","endsAt":"<instante>"}`; `200 <sessão>`; conflito `409 SCHEDULE_CONFLICT` |
| `PATCH /sessions/{sessionId}/status` | Alterar status (ex.: `CANCELLED` para desmarcar e liberar o intervalo sem apagar histórico); **já implementada** | corpo `{"status":"CANCELLED"}`; `200 <sessão>` |
| `POST /sessions/{sessionId}/cancel` | Atalho semântico para cancelar sessão e liberar o intervalo preservando o registro; **já implementada** | `200 <sessão>` com `status: "CANCELLED"` |

As listas retornam `items: []` quando vazias. Paginação, recorrências, alterações de sessão, criação de pacotes e prontuário ainda exigem contrato próprio antes da implementação. Todas as rotas previstas, exceto health e login, exigem token.

### Exemplo de criação de sessão (planejado)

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
  "timeZone": "America/Fortaleza"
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
  "status": "CONFIRMED"
}
```

`packageId` pode ser omitido ou `null` na criação e é devolvido como `null` quando ausente. A sessão do seed já ocupa esse horário: implementações futuras devem rejeitar a criação duplicada com `409`.
