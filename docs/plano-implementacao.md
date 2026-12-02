# Plano aprovado de estabilização e conclusão funcional

Fonte de verdade para o trabalho futuro; o estado real consta de `progresso-implementacao.md`, e os números remetem a `auditoria-funcional.md`. O comportamento a seguir é objetivo, não afirmação de implementação atual.

## Decisões e limites

Resolver os 35 achados e entregar retificação clínica, avaliações estruturadas, fechamento de atendimento e financeiro manual. Abrir no login com demonstração explícita e isolada, identificada também no celular. Evolução somente para atendimento realizado. Autora e administradora podem retificar com justificativa e histórico imutável. Pendência financeira não bloqueia presença; somente administradora acessa finanças. Financeiro manual com recebimentos parciais, repasses, pagamentos e estornos, sem integração bancária nem comissão automática.

Manter Next.js, NestJS, Prisma, PostgreSQL; código e commits em inglês, interface em português; `America/Fortaleza`. Bloquear realizado e falta antes do fim previsto. Preservar dados históricos; rascunhos clínicos em memória isolados por conta, paciente, formulário e modelo, nunca em localStorage. Criar uma branch por etapa a partir da main atualizada, em ordem, integrar antes da próxima, abrir PR por branch com escopo e testes; preservar commits. Sem publicação ou implantação automática. Não alterar protótipo estático. Cada commit deve compilar e incluir os testes relevantes. Antes das etapas, revisar e integrar `refactor/english-naming` à main e verificar `subir`, respeitando outros worktrees.

## Etapa A — testes e confiabilidade

### 1. `test/functional-workflow-harness`
1. `test: add component interaction test harness` — Vitest, Testing Library, jsdom; testes de formulários, navegação, autenticação e carregamento.
2. `test: add isolated end-to-end workflow fixtures` — Playwright com perfis e pacientes fictícios e banco exclusivo de testes.
3. `ci: run frontend and backend validation` — testes, tipos, builds e integração PostgreSQL no CI.
Aceite: ambiente reproduzível sem banco normal; testes de defeitos acompanham correções.

### 2. `fix/application-mode-isolation` — 1, 2, 33, 34
1. `fix: require explicit entry into demo mode` — login e demonstração explícita, identificação permanente.
2. `fix: isolate demo state and reset operations` — separar dados; restaurar todos os dados demo juntos; conectado recarrega API.
3. `fix: remove fabricated finance data from connected mode` — financeiro indisponível até implementação, sem valores fictícios.
Aceite: dados demo não contaminam modo conectado e restauração não cria órfãos.

### 3. `fix/auth-session-isolation` — 3, 4, 6
1. `fix: handle session expiration and reauthentication` — tratar 401 e expiração, bloquear operações e apresentar reautenticação.
2. `fix: clear account-scoped data when switching users` — limpar dados e filtros, ignorar respostas da sessão anterior.
3. `fix: preserve locked drafts during reauthentication` — ocultar rascunhos para reautenticação da mesma conta; descartar em logout ou outra conta; nunca enviar automaticamente.

### 4. `fix/async-data-consistency` — 5, 9, 30
1. `fix: ignore stale responses after filter changes` — cancelar/ignorar respostas antigas.
2. `fix: separate save results from refresh failures` — indicar salvo com atualização pendente e permitir consultar novamente sem duplicar gravação.
3. `fix: show report errors without partial-data fallback` — estados de erro e vazio claros; relatório conectado usa somente API.

## Etapa B — cadastro, agenda e pacotes

### 5. `fix/patient-forms-accessibility` — 26, 27, 31, 32
1. `fix: display accurate patient details and validation errors` — responsável na lista, atualizações e mensagens da API incluindo CPF duplicado.
2. `fix: make patient forms accessible and explicit` — rótulos associados, obrigatoriedade, formatos e regra de responsável.
3. `fix: protect dialogs from accidental dismissal` — foco, retorno de foco, confirmação de descarte e bloqueio de fechamento ao salvar.

### 6. `fix/agenda-calendar-rules` — 7, 23, 24, 25
1. `fix: validate attendance time and explicit booking choices` — validação no servidor; paciente e pacote sem seleção inicial; profissional filtrada ou própria para parceira.
2. `fix: display complete weeks and accurate time positions` — segunda a domingo e faixa horária ajustada às sessões, com posição real.
3. `feat: identify appointment service location` — clínica ou domicílio em novos agendamentos e séries; antigos não informados.

### 7. `fix/package-consumption-workflow` — 8, 22, 28, 29
1. `fix: validate and expose all patient packages` — listar todos e consumos, validar inteiro 1–200 em ambos modos, indicar esgotados.
2. `feat: support explicit appointment package reassignment` — trocar/remover pacote de sessão pendente; em encerrada, correção administrativa com justificativa e auditoria.
3. `fix: keep attendance and package consumption atomic` — transação, concorrência do último saldo e equivalência demo.
Nunca trocar pacote automaticamente; ao faltar saldo, oferecer outro ou sessão avulsa explícita. Parceira altera apenas suas sessões pendentes e pacotes autorizados. Presença repetida não duplica débito; correção reverte/transfere consumo.

## Etapa C — prontuário e histórico

### 8. `fix/clinical-entry-and-history` — 10–20
1. `fix: replace generated clinical notes with editable forms` — remover textos inventados; formulários equivalentes com campos vazios.
2. `fix: preserve clinical drafts across tabs and models` — rascunhos por paciente/aba/modelo até sucesso ou descarte.
3. `fix: validate clinical dates and eligible sessions` — recusar datas futuras e anteriores ao nascimento conhecido; sessões realizadas e autorizadas, paginação e período.
4. `fix: load and label clinical history independently` — consultas separadas com nova tentativa; rótulos, autoria e sessão vinculada com data, hora e profissional.

### 9. `fix/patient-history-and-printing` — 21, 35
1. `feat: add complete paginated patient session history` — consulta por paciente, período e status, independente da agenda.
2. `fix: print all attendance records in the selected period` — todas as páginas antes da impressão, bloquear durante erro/carregamento.
3. `feat: add dedicated attendance report layout` — relatório de comparecimentos com paciente, período, presenças, horas, profissionais e emissão; sem presumir assinatura.

### 10. `feat/clinical-record-amendments`
1. `feat: add immutable clinical record revisions` — original, versões, motivo, autora e instante.
2. `feat: authorize and validate clinical amendments` — autora autorizada e administradora, motivo obrigatório e proteção contra edição concorrente.
3. `feat: display amendments and original clinical records` — versão vigente e histórico completo; parceira não retifica conteúdo de outra profissional.

### 11. `feat/structured-assessment-templates`
1. `feat: version motor and respiratory assessment templates` — modelos versionados, leitura de avaliações antigas.
2. `feat: add assessment findings measurements and goals` — achados, limitações, plano, objetivos e medidas opcionais nome/valor/unidade, além dos campos específicos.
3. `feat: compare patient reassessments` — comparação cronológica de avaliações e medidas de mesmo nome/unidade.
Campos novos opcionais, sem resposta clínica prévia, diagnóstico, pontuação ou referência presumidos; não copiar dados como nova observação.

### 12. `feat/care-completion-workflow`
1. `feat: expose sessions pending clinical evolution` — sessões realizadas sem evolução no escopo da profissional.
2. `feat: add attendance completion and evolution workflow` — concluir presença/consumo e abrir evolução com paciente e sessão identificados.
3. `fix: preserve clinical traceability after attendance correction` — preservar evolução e indicar divergência com justificativa ao corrigir status.
Etapas explícitas: cancelar ou falhar evolução não desfaz presença e deixa pendência.

## Etapa D — financeiro manual

### 13. `feat/manual-finance-ledger`
1. `feat: model manual receivables payables and settlements` — títulos a receber/pagar, competência, vencimento, contraparte, vínculo opcional com pacote/sessão.
2. `feat: record partial settlements and manual clinic transfers` — recebimentos parciais, repasses da clínica e pagamentos manuais à parceira, data, meio e alocação.
3. `feat: add audited financial reversals` — compensação com motivo/autoria, sem excluir histórico liquidado, impedir liquidação acima do saldo.
4. `fix: enforce financial authorization and payment rules` — apenas administradora; validação de meios, repetição e concorrência.
Usar centavos inteiros; separar previsto e recebido; repasse liquida produção sem duplicar receita; caixa por data, produção por competência; pagamentos à parceira manuais; cobrança domiciliar só Pix/dinheiro com local explícito; não inventar quitação de dados antigos. Pendências não bloqueiam presença/evolução e não são expostas à parceira.

### 14. `feat/manual-finance-workspace`
1. `feat: replace finance examples with operational data` — API, vazios reais, separar saldos de sessões e financeiro.
2. `feat: add billing settlement and reversal forms` — títulos, recebimentos, pagamentos, repasses, estornos e vínculos explícitos.
3. `feat: add monthly financial reconciliation reports` — previstos, recebidos, pagos e pendentes por período, impressão e CSV.
4. `test: cover complete clinical and financial workflows` — jornada completa e isolamento por perfil.

## Contratos, migrações e aceite final

Documentar Swagger e contrato junto de cada mudança: responsável na listagem de pacientes; local e reassociação de pacote na agenda; histórico paginado por paciente; sessões elegíveis paginadas e vínculo na evolução; revisões com motivo e versão; avaliações versionadas; pendências; títulos, liquidações, estornos e resumos financeiros restritos à administradora. Migrações aditivas, nunca editar migrações já aplicadas; campos antigos opcionais ou não informados. Revisões clínicas, correções de pacote e finanças auditáveis; operações financeiras com chave de idempotência.

Cada achado deve ser associado ao PR, teste automatizado ou roteiro visual. Validar jornada completa, falhas de rede e expiração, mudança de perfil, limites de data, volume de sessões e presenças, concorrência, migração e reinício, celular 360 px, texto ampliado, teclado e identificação de modo. Exigir testes unitários, componentes, integração, ponta a ponta, tipos e builds. Concluir somente quando os 35 itens e quatro lacunas tiverem evidências, inclusive cenários de falha, em banco isolado.
