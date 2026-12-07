const { test: test } = require('node:test');
const check = require('node:assert/strict');
const { randomUUID: generateUuid } = require('node:crypto');
require('reflect-metadata');
const argon2 = require('argon2');

const testDatabaseUrl = process.env.DATABASE_URL_TEST;
if (!testDatabaseUrl) throw new Error('Defina DATABASE_URL_TEST para o banco local isolado cuidar_test.');
const addressDatabase = new URL(testDatabaseUrl);
if (!['localhost', '127.0.0.1', '[::1]'].includes(addressDatabase.hostname) || addressDatabase.pathname !== '/cuidar_test') {
  throw new Error('Os testes exigem o banco local isolado cuidar_test.');
}
process.env.DATABASE_URL = testDatabaseUrl;

const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('../dist/app.module');
const { PrismaService } = require('../dist/prisma/prisma.service');
const { AgendaRulesService } = require('../dist/agenda/agenda-rules.service');
const { AgendaConflictsService } = require('../dist/agenda/agenda-conflicts.service');
const { extendTestJwt } = require('./test-jwt.cjs');

test('frequência e status (US07): distingue os 4 status, registra autoria da mudança, protege escopo e retorna na consulta', async (t) => {
  const initialTime = Date.parse('2026-12-01T12:00:00Z');
  t.mock.timers.enable({ apis: ['Date'], now: initialTime });
  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1');
  await app.listen(0, '127.0.0.1');
  const prisma = app.get(PrismaService);
  const addressBase = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`;

  const suffix = generateUuid();
  const password = 'SenhaFicticia123!';
  const hashPassword = await argon2.hash(password, { type: argon2.argon2id });
  const adminId = generateUuid();
  const idPartnerA = generateUuid();
  const idPartnerB = generateUuid();
  const patientId = generateUuid();
  const futureDate = (day, timeHHMM) => `2028-12-${day}T${timeHHMM}:00-03:00`;

  const username = (role) => `${role}_st_${suffix.slice(0, 12)}`;
  const request = async (path, { method: method = 'GET', token, body: body } = {}) => {
    const response = await fetch(addressBase + path, {
      method: method,
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, data: response.status === 204 ? null : await response.json() };
  };

  let adminToken;
  let tokenPartnerA;
  let tokenPartnerB;
  let idAppointmentPartnerA;
  let adminAppointmentId;

  try {
    await prisma.professional.createMany({
      data: [
        { id: adminId, name: 'Paula Administradora', role: 'USER', clinicId: adminId },
        { id: idPartnerA, name: 'Beatriz Parceira A', role: 'PARTNER', clinicId: adminId },
        { id: idPartnerB, name: 'Carla Parceira B', role: 'PARTNER', clinicId: adminId },
      ],
    });
    await prisma.account.createMany({
      data: [
        { username: username('admin'), passwordHash: hashPassword, professionalId: adminId },
        { username: username('parceira_a'), passwordHash: hashPassword, professionalId: idPartnerA },
        { username: username('parceira_b'), passwordHash: hashPassword, professionalId: idPartnerB },
      ],
    });
    await prisma.patient.create({
      data: { id: patientId, clinicId: adminId, name: 'Paciente Frequência' },
    });

    adminToken = await extendTestJwt(
      app,
      prisma,
      (await request('/auth/login', { method: 'POST', body: { username: username('admin'), password: password } })).data.accessToken,
    );
    tokenPartnerA = await extendTestJwt(
      app,
      prisma,
      (await request('/auth/login', { method: 'POST', body: { username: username('parceira_a'), password: password } })).data.accessToken,
    );
    tokenPartnerB = await extendTestJwt(
      app,
      prisma,
      (await request('/auth/login', { method: 'POST', body: { username: username('parceira_b'), password: password } })).data.accessToken,
    );

    await t.test('cria sessões iniciando como CONFIRMED com registro de quem criou', async () => {
      const appointmentPartner = await request('/sessions', {
        method: 'POST',
        token: tokenPartnerA,
        body: {
          patientId: patientId,
          professionalId: idPartnerA,
          startsAt: '2026-12-10T09:00:00-03:00',
          endsAt: '2026-12-10T09:40:00-03:00',
          timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC',
        },
      });
      check.equal(appointmentPartner.status, 201);
      check.equal(appointmentPartner.data.status, 'CONFIRMED');
      check.equal(appointmentPartner.data.statusUpdatedById, idPartnerA);
      check.ok(appointmentPartner.data.statusUpdatedAt);
      idAppointmentPartnerA = appointmentPartner.data.id;

      const adminAppointment = await request('/sessions', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: patientId,
          professionalId: adminId,
          startsAt: '2026-12-10T10:00:00-03:00',
          endsAt: '2026-12-10T10:40:00-03:00',
          timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC',
        },
      });
      check.equal(adminAppointment.status, 201);
      check.equal(adminAppointment.data.status, 'CONFIRMED');
      check.equal(adminAppointment.data.statusUpdatedById, adminId);
      adminAppointmentId = adminAppointment.data.id;
    });

    await t.test('distingue CONFIRMED, COMPLETED, MISSED e CANCELLED, registra quem fez cada mudança, bloqueia alterações posteriores e retorna na consulta', async () => {
      // Rejeita status desconhecido com 400 VALIDATION_ERROR
      const invalidStatus = await request(`/sessions/${idAppointmentPartnerA}/status`, {
        method: 'PATCH',
        token: tokenPartnerA,
        body: { status: 'UNKNOWN_STATUS' },
      });
      check.equal(invalidStatus.status, 400);
      check.equal(invalidStatus.data.error.code, 'VALIDATION_ERROR');

      // Cria mais duas sessões para a Parceira A para testar os 3 desfechos finais (COMPLETED, MISSED e CANCELLED)
      const appointmentToMiss = (
        await request('/sessions', {
          method: 'POST',
          token: tokenPartnerA,
          body: {
            patientId: patientId,
            professionalId: idPartnerA,
            startsAt: '2026-12-10T11:00:00-03:00',
            endsAt: '2026-12-10T11:40:00-03:00',
            timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC',
          },
        })
      ).data;

      const appointmentForCancellation = (
        await request('/sessions', {
          method: 'POST',
          token: tokenPartnerA,
          body: {
            patientId: patientId,
            professionalId: idPartnerA,
            startsAt: '2026-12-10T14:00:00-03:00',
            endsAt: '2026-12-10T14:40:00-03:00',
            timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC',
          },
        })
      ).data;

      t.mock.timers.setTime(Date.parse('2026-12-10T14:40:00Z'));
      // 1) Sessão 1: Parceira A marca como COMPLETED (Realizado) -> fica bloqueada
      const completedSession = await request(`/sessions/${idAppointmentPartnerA}/status`, {
        method: 'PATCH',
        token: tokenPartnerA,
        body: { status: 'COMPLETED' },
      });
      check.equal(completedSession.status, 200);
      check.equal(completedSession.data.status, 'COMPLETED');
      check.equal(completedSession.data.statusUpdatedById, idPartnerA);

      // 2) Sessão 2: Administradora marca como MISSED (Faltou) -> registra que foi a Administradora e fica bloqueada
      const absenceRecordedByAdmin = await request(`/sessions/${appointmentToMiss.id}/status`, {
        method: 'PATCH',
        token: adminToken,
        body: { status: 'MISSED' },
      });
      check.equal(absenceRecordedByAdmin.status, 200);
      check.equal(absenceRecordedByAdmin.data.status, 'MISSED');
      check.equal(absenceRecordedByAdmin.data.statusUpdatedById, adminId);

      // 3) Sessão 3: Parceira A marca como CANCELLED (Desmarcado) -> fica bloqueada
      const cancelledByPartner = await request(`/sessions/${appointmentForCancellation.id}/status`, {
        method: 'PATCH',
        token: tokenPartnerA,
        body: { status: 'CANCELLED' },
      });
      check.equal(cancelledByPartner.status, 200);
      check.equal(cancelledByPartner.data.status, 'CANCELLED');
      check.equal(cancelledByPartner.data.statusUpdatedById, idPartnerA);

      // 4) Verifica que NENHUMA das 3 sessões finalizadas (COMPLETED, MISSED, CANCELLED) pode ter status alterado, ser cancelada ou remarcada
      for (const closedAppointmentId of [idAppointmentPartnerA, appointmentToMiss.id, appointmentForCancellation.id]) {
        for (const nextStatus of ['CONFIRMED', 'COMPLETED', 'MISSED', 'CANCELLED']) {
          const blockedStatusChange = await request(`/sessions/${closedAppointmentId}/status`, {
            method: 'PATCH',
            token: adminToken,
            body: { status: nextStatus },
          });
          check.equal(blockedStatusChange.status, 400);
          check.equal(blockedStatusChange.data.error.code, 'VALIDATION_ERROR');
        }
        const blockedCancellation = await request(`/sessions/${closedAppointmentId}/cancel`, {
          method: 'POST',
          token: adminToken,
        });
        check.equal(blockedCancellation.status, 400);

        const blockedRescheduling = await request(`/sessions/${closedAppointmentId}`, {
          method: 'PATCH',
          token: adminToken,
          body: {
            startsAt: '2026-12-10T16:00:00-03:00',
            endsAt: '2026-12-10T16:40:00-03:00',
          },
        });
        check.equal(blockedRescheduling.status, 400);
      }

      // 5) Verifica que os 3 status persistem e voltam na consulta da agenda (GET /sessions)
      const agendaList = await request('/sessions?date=2026-12-10&timeZone=America/Fortaleza', {
        token: tokenPartnerA,
      });
      check.equal(agendaList.status, 200);
      check.equal(agendaList.data.items.length, 3);
      check.deepEqual(
        agendaList.data.items.map((session) => [session.id, session.status, session.statusUpdatedById]),
        [
          [idAppointmentPartnerA, 'COMPLETED', idPartnerA],
          [appointmentToMiss.id, 'MISSED', adminId],
          [appointmentForCancellation.id, 'CANCELLED', idPartnerA],
        ],
      );

      // 6) Verifica a trilha de auditoria (GET /sessions/:id/status-history)
      const history = await request(`/sessions/${appointmentToMiss.id}/status-history`, {
        token: tokenPartnerA,
      });
      check.equal(history.status, 200);
      check.equal(history.data.items.length, 2);
      check.deepEqual(
        history.data.items.map((change) => [change.previousStatus, change.newStatus, change.changedById]),
        [
          [null, 'CONFIRMED', idPartnerA],
          ['CONFIRMED', 'MISSED', adminId],
        ],
      );
      t.mock.timers.setTime(initialTime);
    });

    await t.test('mudanças simultâneas não sobrescrevem um atendimento encerrado nem duplicam a auditoria', async () => {
      const createdItem = await request('/sessions', {
        method: 'POST', token: adminToken,
        body: { patientId: patientId, professionalId: adminId, startsAt: futureDate('11', '10:00'),
          endsAt: futureDate('11', '10:40'), timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC' },
      });
      check.equal(createdItem.status, 201);
      t.mock.timers.setTime(Date.parse(createdItem.data.endsAt));
      const rules = app.get(AgendaRulesService);
      const findOriginal = rules.findAppointmentAuthorized;
      let reads = 0;
      let release;
      const barrier = new Promise((resolver) => { release = resolver; });
      rules.findAppointmentAuthorized = async function (...args) {
        const session = await findOriginal.apply(this, args);
        if (args[1] === createdItem.data.id) {
          reads++;
          if (reads === 2) release();
          await barrier;
        }
        return session;
      };
      try {
        const responses = await Promise.all(['COMPLETED', 'CANCELLED'].map((status) =>
          request(`/sessions/${createdItem.data.id}/status`, { method: 'PATCH', token: adminToken, body: { status } })));
        check.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
        const history = await prisma.sessionStatusChange.findMany({ where: { sessionId: createdItem.data.id }, orderBy: { changedAt: 'asc' } });
        check.equal(history.length, 2);
        check.equal(history[1].previousStatus, 'CONFIRMED');
        check.equal(history[1].newStatus, responses.find((response) => response.status === 200).data.status);
      } finally {
        rules.findAppointmentAuthorized = findOriginal;
        t.mock.timers.setTime(initialTime);
      }
    });

    await t.test('remarcação não altera atendimento encerrado durante a operação', async () => {
      const createdItem = await request('/sessions', { method: 'POST', token: adminToken,
        body: { patientId: patientId, professionalId: adminId, startsAt: futureDate('11', '11:00'),
          endsAt: futureDate('11', '11:40'), timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC' } });
      check.equal(createdItem.status, 201);
      const rules = app.get(AgendaRulesService);
      const findOriginal = rules.findAppointmentAuthorized;
      let notifyRead, resume;
      const readOperation = new Promise((resolver) => { notifyRead = resolver; });
      const wait = new Promise((resolver) => { resume = resolver; });
      let paused = false;
      rules.findAppointmentAuthorized = async function (...args) {
        const session = await findOriginal.apply(this, args);
        if (args[1] === createdItem.data.id && !paused) {
          paused = true;
          notifyRead();
          await wait;
        }
        return session;
      };
      try {
        const rescheduling = request(`/sessions/${createdItem.data.id}`, { method: 'PATCH', token: adminToken,
          body: { startsAt: futureDate('11', '12:00'), endsAt: futureDate('11', '12:40') } });
        await readOperation;
        t.mock.timers.setTime(Date.parse(createdItem.data.endsAt));
        const closing = await request(`/sessions/${createdItem.data.id}/status`, { method: 'PATCH', token: adminToken, body: { status: 'COMPLETED' } });
        resume();
        check.equal(closing.status, 200);
        check.equal((await rescheduling).status, 409);
        const result = await prisma.session.findUnique({ where: { id: createdItem.data.id } });
        check.equal(result.status, 'COMPLETED');
        check.equal(result.startsAt.toISOString(), createdItem.data.startsAt);
      } finally {
        resume();
        rules.findAppointmentAuthorized = findOriginal;
        t.mock.timers.setTime(initialTime);
      }
    });

    await t.test('remarcação de série é revertida se uma ocorrência for encerrada em paralelo', async () => {
      const createdItem = await request('/sessions/series', { method: 'POST', token: adminToken,
        body: { patientId: patientId, professionalId: adminId, startsAt: futureDate('15', '10:00'),
          endsAt: futureDate('15', '10:40'), timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC', repeatMonths: 1 } });
      check.equal(createdItem.status, 201);
      const conflicts = app.get(AgendaConflictsService);
      const checkOriginal = conflicts.checkConflicts;
      let notifyCheck, resume;
      const verification = new Promise((resolver) => { notifyCheck = resolver; });
      const wait = new Promise((resolver) => { resume = resolver; });
      let paused = false;
      conflicts.checkConflicts = async function (...args) {
        await checkOriginal.apply(this, args);
        if (args[1].length > 1 && !paused) {
          paused = true;
          notifyCheck();
          await wait;
        }
      };
      try {
        const rescheduling = request(`/sessions/${createdItem.data.items[0].id}`, { method: 'PATCH', token: adminToken,
          body: { startsAt: futureDate('15', '11:00'), endsAt: futureDate('15', '11:40'), scope: 'THIS_AND_FUTURE' } });
        await verification;
        t.mock.timers.setTime(Date.parse(createdItem.data.items[1].endsAt));
        const closing = await request(`/sessions/${createdItem.data.items[1].id}/status`, { method: 'PATCH', token: adminToken, body: { status: 'COMPLETED' } });
        resume();
        check.equal(closing.status, 200);
        check.equal((await rescheduling).status, 409);
        const sessions = await prisma.session.findMany({ where: { seriesId: createdItem.data.seriesId }, orderBy: { startsAt: 'asc' } });
        check.deepEqual(sessions.map((session) => session.startsAt.toISOString()), createdItem.data.items.map((session) => session.startsAt));
        check.equal(sessions[1].status, 'COMPLETED');
      } finally {
        resume();
        conflicts.checkConflicts = checkOriginal;
        t.mock.timers.setTime(initialTime);
      }
    });

    await t.test('cancelamento de série é revertido se uma ocorrência for encerrada em paralelo', async () => {
      const createdItem = await request('/sessions/series', { method: 'POST', token: adminToken,
        body: { patientId: patientId, professionalId: adminId, startsAt: futureDate('15', '12:00'),
          endsAt: futureDate('15', '12:40'), timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC', repeatMonths: 1 } });
      check.equal(createdItem.status, 201);
      const executeOriginal = prisma.$transaction;
      let notifyTransaction, resume;
      const transactionStarted = new Promise((resolver) => { notifyTransaction = resolver; });
      const wait = new Promise((resolver) => { resume = resolver; });
      let paused = false;
      prisma.$transaction = async function (...args) {
        if (!paused) {
          paused = true;
          notifyTransaction();
          await wait;
        }
        return executeOriginal.apply(this, args);
      };
      try {
        const cancellation = request(`/sessions/${createdItem.data.items[0].id}/cancel`, { method: 'POST', token: adminToken,
          body: { scope: 'THIS_AND_FUTURE' } });
        await transactionStarted;
        t.mock.timers.setTime(Date.parse(createdItem.data.items[1].endsAt));
        const closing = await request(`/sessions/${createdItem.data.items[1].id}/status`, { method: 'PATCH', token: adminToken, body: { status: 'COMPLETED' } });
        resume();
        check.equal(closing.status, 200);
        check.equal((await cancellation).status, 409);
        const sessions = await prisma.session.findMany({ where: { seriesId: createdItem.data.seriesId }, orderBy: { startsAt: 'asc' } });
        check.equal(sessions[1].status, 'COMPLETED');
        check.ok(sessions.filter((_, index) => index !== 1).every((session) => session.status === 'CONFIRMED'));
      } finally {
        resume();
        prisma.$transaction = executeOriginal;
        t.mock.timers.setTime(initialTime);
      }
    });

    await t.test('só usuárias autorizadas atualizam a sessão; parceira não modifica nem consulta histórico da agenda de outra profissional', async () => {
      // Sem token -> 401
      const withoutAuth = await request(`/sessions/${idAppointmentPartnerA}/status`, {
        method: 'PATCH',
        body: { status: 'MISSED' },
      });
      check.equal(withoutAuth.status, 401);

      // Parceira A tenta alterar sessão da Administradora -> 403 FORBIDDEN
      const partnerInAdminAgenda = await request(`/sessions/${adminAppointmentId}/status`, {
        method: 'PATCH',
        token: tokenPartnerA,
        body: { status: 'COMPLETED' },
      });
      check.equal(partnerInAdminAgenda.status, 403);
      check.equal(partnerInAdminAgenda.data.error.code, 'FORBIDDEN');

      // Parceira B tenta alterar sessão da Parceira A -> 403 FORBIDDEN
      const partnerBInPartnerAAgenda = await request(`/sessions/${idAppointmentPartnerA}/status`, {
        method: 'PATCH',
        token: tokenPartnerB,
        body: { status: 'CANCELLED' },
      });
      check.equal(partnerBInPartnerAAgenda.status, 403);
      check.equal(partnerBInPartnerAAgenda.data.error.code, 'FORBIDDEN');

      // Parceira B tenta consultar histórico de mudança de status da Parceira A -> 403 FORBIDDEN
      const historyForPartnerB = await request(`/sessions/${idAppointmentPartnerA}/status-history`, {
        token: tokenPartnerB,
      });
      check.equal(historyForPartnerB.status, 403);

      // Confirma no banco que a sessão da Administradora permaneceu CONFIRMED e a da Parceira A permaneceu COMPLETED
      const adminInDatabase = await prisma.session.findUnique({ where: { id: adminAppointmentId } });
      const partnerAInDatabase = await prisma.session.findUnique({ where: { id: idAppointmentPartnerA } });
      check.equal(adminInDatabase.status, 'CONFIRMED');
      check.equal(partnerAInDatabase.status, 'COMPLETED');
    });
  } finally {
    await prisma.session.deleteMany({
      where: { professionalId: { in: [adminId, idPartnerA, idPartnerB] } },
    });
    await prisma.sessionSeries.deleteMany({ where: { professionalId: { in: [adminId, idPartnerA, idPartnerB] } } });
    await prisma.patient.deleteMany({
      where: { id: patientId },
    });
    await prisma.account.deleteMany({
      where: { professionalId: { in: [adminId, idPartnerA, idPartnerB] } },
    });
    await prisma.professional.deleteMany({
      where: { id: { in: [adminId, idPartnerA, idPartnerB] } },
    });
    await app.close();
  }
});
