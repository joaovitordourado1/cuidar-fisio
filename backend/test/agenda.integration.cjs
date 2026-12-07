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

test('agenda: consulta por semana e data, agendamento com duração variável, conflitos concorrentes e cancelamento', async (t) => {
  // Os horários fixos exercitam o calendário de dezembro; o relógio também precisa ser fixo.
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-30T12:00:00.000Z') });
  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1');
  await app.listen(0, '127.0.0.1');
  const prisma = app.get(PrismaService);
  const addressBase = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`;

  const suffix = generateUuid();
  const password = 'SenhaFicticia123!';
  const hashPassword = await argon2.hash(password, { type: argon2.argon2id });
  const adminId = generateUuid();
  const idPartner = generateUuid();
  const otherPartnerId = generateUuid();
  const idPatientA = generateUuid();
  const idPatientB = generateUuid();
  const idPackageA = generateUuid();
  const idPackageB = generateUuid();

  const username = (role) => `${role}_agenda_${suffix.slice(0, 12)}`;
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
  let tokenPartner;
  let idAppointmentPrimary;

  try {
    await prisma.professional.createMany({
      data: [
        { id: adminId, name: 'Paula Administradora', role: 'USER', clinicId: adminId },
        { id: idPartner, name: 'Beatriz Parceira', role: 'PARTNER', clinicId: adminId },
        { id: otherPartnerId, name: 'Outra Parceira', role: 'PARTNER', clinicId: adminId },
      ],
    });
    await prisma.account.createMany({
      data: [
        { username: username('admin'), passwordHash: hashPassword, professionalId: adminId },
        { username: username('parceira'), passwordHash: hashPassword, professionalId: idPartner },
      ],
    });
    await prisma.patient.createMany({
      data: [
        { id: idPatientA, clinicId: adminId, name: 'Helena Fictícia' },
        { id: idPatientB, clinicId: adminId, name: 'Miguel Fictício' },
      ],
    });
    await prisma.package.createMany({
      data: [
        { id: idPackageA, patientId: idPatientA, totalSessions: 10 },
        { id: idPackageB, patientId: idPatientB, totalSessions: 10 },
      ],
    });

    const adminLogin = await request('/auth/login', { method: 'POST', body: { username: username('admin'), password: password } });
    const loginPartner = await request('/auth/login', { method: 'POST', body: { username: username('parceira'), password: password } });
    check.equal(adminLogin.status, 200);
    check.equal(loginPartner.status, 200);
    adminToken = adminLogin.data.accessToken;
    tokenPartner = loginPartner.data.accessToken;

    await t.test('sessão anterior sem local continua disponível com valor não informado', async () => {
      const legacy = await prisma.session.create({ data: { patientId: idPatientA, professionalId: adminId,
        startsAt: new Date('2026-11-01T12:00:00Z'), endsAt: new Date('2026-11-01T12:30:00Z'), timeZone: 'America/Fortaleza' } });
      const result = await request('/sessions?date=2026-11-01', { token: adminToken });
      check.equal(result.status, 200);
      check.equal(result.data.items.find((item) => item.id === legacy.id).serviceLocation, null);
    });

    await t.test('cria sessão de 30 minutos (17h20–17h50) e rejeita intervalos inválidos', async () => {
      const baseLocationTest = { patientId: idPatientA, professionalId: adminId,
        startsAt: '2026-12-01T17:20:00-03:00', endsAt: '2026-12-01T17:50:00-03:00', timeZone: 'America/Fortaleza' };
      for (const serviceLocation of [undefined, null, 'INVALID']) {
        const response = await request('/sessions', { method: 'POST', token: adminToken, body: { ...baseLocationTest, serviceLocation } });
        check.equal(response.status, 400);
        check.ok(response.data.error.details.some((detail) => detail.field === 'serviceLocation'));
      }
      const reversedInterval = await request('/sessions', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: idPatientA,
          professionalId: adminId,
          packageId: idPackageA,
          startsAt: '2026-12-01T17:50:00-03:00',
          endsAt: '2026-12-01T17:20:00-03:00',
          timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC',
        },
      });
      check.equal(reversedInterval.status, 400);
      check.equal(reversedInterval.data.error.code, 'VALIDATION_ERROR');
      check.ok(reversedInterval.data.error.details.some((detail) => detail.field === 'endsAt'));

      const invalidEqualInterval = await request('/sessions', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: idPatientA,
          professionalId: adminId,
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:20:00-03:00',
          timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC',
        },
      });
      check.equal(invalidEqualInterval.status, 400);
      check.equal(invalidEqualInterval.data.error.code, 'VALIDATION_ERROR');

      const invalidPastDate = await request('/sessions', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: idPatientA,
          professionalId: adminId,
          startsAt: '2020-01-10T10:00:00-03:00',
          endsAt: '2020-01-10T10:30:00-03:00',
          timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC',
        },
      });
      check.equal(invalidPastDate.status, 400);
      check.equal(invalidPastDate.data.error.code, 'VALIDATION_ERROR');
      check.ok(invalidPastDate.data.error.details.some((detail) => detail.field === 'startsAt'));

      const otherPatientPackage = await request('/sessions', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: idPatientA,
          professionalId: adminId,
          packageId: idPackageB,
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:50:00-03:00',
          timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC',
        },
      });
      check.equal(otherPatientPackage.status, 400);
      check.ok(otherPatientPackage.data.error.details.some((detail) => detail.field === 'packageId'));

      const createdAt = await request('/sessions', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: idPatientA,
          professionalId: adminId,
          packageId: idPackageA,
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:50:00-03:00',
          timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC',
        },
      });
      check.equal(createdAt.status, 201);
      check.equal(createdAt.data.startsAt, '2026-12-01T20:20:00.000Z');
      check.equal(createdAt.data.endsAt, '2026-12-01T20:50:00.000Z');
      check.equal(createdAt.data.status, 'CONFIRMED');
      check.equal(createdAt.data.serviceLocation, 'CLINIC');
      idAppointmentPrimary = createdAt.data.id;
    });

    await t.test('intervalo semiaberto [início, fim): 17h40–18h10 conflita (409) e 17h50–18h20 é permitido (201)', async () => {
      const overlapping = await request('/sessions', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: idPatientB,
          professionalId: adminId,
          startsAt: '2026-12-01T17:40:00-03:00',
          endsAt: '2026-12-01T18:10:00-03:00',
          timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC',
        },
      });
      check.equal(overlapping.status, 409);
      check.equal(overlapping.data.error.code, 'SCHEDULE_CONFLICT');

      const nextAdjacent = await request('/sessions', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: idPatientB,
          professionalId: adminId,
          startsAt: '2026-12-01T17:50:00-03:00',
          endsAt: '2026-12-01T18:20:00-03:00',
          timeZone: 'America/Fortaleza', serviceLocation: 'HOME',
        },
      });
      check.equal(nextAdjacent.status, 201);
      check.equal(nextAdjacent.data.serviceLocation, 'HOME');
      check.equal(nextAdjacent.data.startsAt, '2026-12-01T20:50:00.000Z');
      check.equal(nextAdjacent.data.endsAt, '2026-12-01T21:20:00.000Z');

      const patientConflict = await request('/sessions', {
        method: 'POST', token: tokenPartner,
        body: {
          patientId: idPatientA, professionalId: idPartner,
          startsAt: '2026-12-01T17:25:00-03:00',
          endsAt: '2026-12-01T17:45:00-03:00',
          timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC',
        },
      });
      check.equal(patientConflict.status, 409);
      check.equal(patientConflict.data.error.code, 'SCHEDULE_CONFLICT');
      check.equal(patientConflict.data.error.details[0].conflictingSessionId, undefined);

      // Outra profissional pode ocupar o mesmo horário 17h20–17h50 sem conflito
      const partnerAtSameTime = await request('/sessions', {
        method: 'POST',
        token: tokenPartner,
        body: {
          patientId: idPatientB,
          professionalId: idPartner,
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:50:00-03:00',
          timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC',
        },
      });
      check.equal(partnerAtSameTime.status, 201);
    });

    await t.test('sessão pode ser remarcada para 17h20–17h50 e bloqueia remarcação para intervalo ocupado', async () => {
      // Remarca a sessão principal das 17h20–17h50 para 16h00–16h45
      const rescheduledOutside = await request(`/sessions/${idAppointmentPrimary}`, {
        method: 'PATCH',
        token: adminToken,
        body: {
          startsAt: '2026-12-01T16:00:00-03:00',
          endsAt: '2026-12-01T16:45:00-03:00',
        },
      });
      check.equal(rescheduledOutside.status, 200);
      check.equal(rescheduledOutside.data.startsAt, '2026-12-01T19:00:00.000Z');
      check.equal(rescheduledOutside.data.endsAt, '2026-12-01T19:45:00.000Z');

      // Tenta remarcar para 17h40–18h10 (conflita com a sessão das 17h50–18h20)
      const reschedulingConflict = await request(`/sessions/${idAppointmentPrimary}`, {
        method: 'PATCH',
        token: adminToken,
        body: {
          startsAt: '2026-12-01T17:40:00-03:00',
          endsAt: '2026-12-01T18:10:00-03:00',
        },
      });
      check.equal(reschedulingConflict.status, 409);
      check.equal(reschedulingConflict.data.error.code, 'SCHEDULE_CONFLICT');

      // Remarca de volta para 17h20–17h50 (adjacente às 17h50–18h20)
      const rescheduledBack = await request(`/sessions/${idAppointmentPrimary}`, {
        method: 'PATCH',
        token: adminToken,
        body: {
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:50:00-03:00',
        },
      });
      check.equal(rescheduledBack.status, 200);
      check.equal(rescheduledBack.data.startsAt, '2026-12-01T20:20:00.000Z');
      check.equal(rescheduledBack.data.endsAt, '2026-12-01T20:50:00.000Z');
    });

    await t.test('consulta por semana, data e intervalo retorna apenas sessões autorizadas para o perfil', async () => {
      // Consulta por período semiaberto [from, to) como Parceira: vê apenas a própria agenda
      const partnerInterval = await request(
        '/sessions?from=2026-12-01T00:00:00-03:00&to=2026-12-02T00:00:00-03:00',
        { token: tokenPartner },
      );
      check.equal(partnerInterval.status, 200);
      check.equal(partnerInterval.data.items.length, 1);
      check.ok(partnerInterval.data.items.every((session) => session.professionalId === idPartner));

      // Consulta por data (date=2026-12-01) como Parceira
      const dayFromPartner = await request('/sessions?date=2026-12-01&timeZone=America/Fortaleza', {
        token: tokenPartner,
      });
      check.equal(dayFromPartner.status, 200);
      check.equal(dayFromPartner.data.items.length, 1);
      check.equal(dayFromPartner.data.items[0].professionalId, idPartner);

      // Consulta por semana (week=2026-12-03) como Administradora: vê todas as sessões da semana
      const adminWeek = await request('/sessions?week=2026-12-03&timeZone=America/Fortaleza', {
        token: adminToken,
      });
      check.equal(adminWeek.status, 200);
      const createdIds = adminWeek.data.items.filter((session) =>
        [adminId, idPartner].includes(session.professionalId),
      );
      check.equal(createdIds.length, 3);

      // Parceira não pode consultar nem agendar nem alterar sessão de outra profissional
      const partnerQueryingAdmin = await request(
        `/sessions?date=2026-12-01&professionalId=${adminId}`,
        { token: tokenPartner },
      );
      check.equal(partnerQueryingAdmin.status, 403);
      check.equal(partnerQueryingAdmin.data.error.code, 'FORBIDDEN');

      const partnerCreatingForAdmin = await request('/sessions', {
        method: 'POST',
        token: tokenPartner,
        body: {
          patientId: idPatientA,
          professionalId: adminId,
          startsAt: '2026-12-02T09:00:00-03:00',
          endsAt: '2026-12-02T09:30:00-03:00',
          timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC',
        },
      });
      check.equal(partnerCreatingForAdmin.status, 403);

      const partnerEditingAdminAppointment = await request(`/sessions/${idAppointmentPrimary}`, {
        method: 'PATCH',
        token: tokenPartner,
        body: {
          startsAt: '2026-12-02T10:00:00-03:00',
          endsAt: '2026-12-02T10:30:00-03:00',
        },
      });
      check.equal(partnerEditingAdminAppointment.status, 403);
    });

    await t.test('protege contra gravações concorrentes no mesmo horário ou em intervalos sobrepostos', async () => {
      const concurrentRequests = Array.from({ length: 6 }, (_, index) =>
        request('/sessions', {
          method: 'POST',
          token: adminToken,
          body: {
            patientId: index % 2 === 0 ? idPatientA : idPatientB,
            professionalId: adminId,
            startsAt: index % 2 === 0 ? '2026-12-03T17:20:00-03:00' : '2026-12-03T17:40:00-03:00',
            endsAt: index % 2 === 0 ? '2026-12-03T17:50:00-03:00' : '2026-12-03T18:10:00-03:00',
            timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC',
          },
        }),
      );
      const responses = await Promise.all(concurrentRequests);
      const createdCount = responses.filter((response) => response.status === 201).length;
      const conflictCount = responses.filter(
        (response) => response.status === 409 && response.data.error.code === 'SCHEDULE_CONFLICT',
      ).length;

      check.equal(createdCount, 1);
      check.equal(conflictCount, 5);
    });

    await t.test('impede agendamentos simultâneos do mesmo paciente com profissionais diferentes', async () => {
      const startsAt = '2026-12-04T10:00:00-03:00';
      const endsAt = '2026-12-04T10:30:00-03:00';
      const responses = await Promise.all([adminId, idPartner].map((professionalId) =>
        request('/sessions', {
          method: 'POST', token: adminToken,
          body: { patientId: idPatientA, professionalId, startsAt, endsAt,
            timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC' },
        }),
      ));
      check.deepEqual(responses.map((response) => response.status).sort(), [201, 409]);
    });

    await t.test('cancelar libera o intervalo para novo agendamento sem apagar o histórico', async () => {
      // Cancela a sessão de 2026-12-01 17h20–17h50 da administradora
      const cancelledSession = await request(`/sessions/${idAppointmentPrimary}/status`, {
        method: 'PATCH',
        token: adminToken,
        body: { status: 'CANCELLED' },
      });
      check.equal(cancelledSession.status, 200);
      check.equal(cancelledSession.data.status, 'CANCELLED');

      // O intervalo 17h20–17h50 agora está livre para novo agendamento
      const replacement = await request('/sessions', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: idPatientA,
          professionalId: adminId,
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:50:00-03:00',
          timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC',
        },
      });
      check.equal(replacement.status, 201);

      // Ambas as sessões (a cancelada no histórico e a nova) permanecem armazenadas e visíveis na consulta do dia
      const historyOfDay = await request(
        `/sessions?date=2026-12-01&timeZone=America/Fortaleza&professionalId=${adminId}`,
        { token: adminToken },
      );
      check.equal(historyOfDay.status, 200);
      const cancelledInHistory = historyOfDay.data.items.find((session) => session.id === idAppointmentPrimary);
      const replacementInHistory = historyOfDay.data.items.find((session) => session.id === replacement.data.id);
      check.ok(cancelledInHistory);
      check.equal(cancelledInHistory.status, 'CANCELLED');
      check.ok(replacementInHistory);
      check.equal(replacementInHistory.status, 'CONFIRMED');

      // Sessão cancelada (Desmarcado) também fica bloqueada contra novas alterações de status
      const blockedReactivation = await request(`/sessions/${idAppointmentPrimary}/status`, {
        method: 'PATCH',
        token: adminToken,
        body: { status: 'CONFIRMED' },
      });
      check.equal(blockedReactivation.status, 400);
      check.equal(blockedReactivation.data.error.code, 'VALIDATION_ERROR');
    });
  } finally {
    await prisma.session.deleteMany({
      where: { professionalId: { in: [adminId, idPartner, otherPartnerId] } },
    });
    await prisma.package.deleteMany({
      where: { id: { in: [idPackageA, idPackageB] } },
    });
    await prisma.patient.deleteMany({
      where: { id: { in: [idPatientA, idPatientB] } },
    });
    await prisma.account.deleteMany({
      where: { professionalId: { in: [adminId, idPartner, otherPartnerId] } },
    });
    await prisma.professional.deleteMany({
      where: { id: { in: [adminId, idPartner, otherPartnerId] } },
    });
    await app.close();
  }
});
