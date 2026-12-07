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
const { extendTestJwt } = require('./test-jwt.cjs');

test('recorrência semanal (US05–US06): criação de 1 a 3 meses, preservação de histórico e relatório de conflitos', async (t) => {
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
  const idPatientA = generateUuid();
  const idPatientB = generateUuid();
  const idPackageA = generateUuid();

  const username = (role) => `${role}_rec_${suffix.slice(0, 12)}`;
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
  let oneMonthSeries;

  try {
    await prisma.professional.createMany({
      data: [
        { id: adminId, name: 'Paula Administradora', role: 'USER', clinicId: adminId },
        { id: idPartner, name: 'Beatriz Parceira', role: 'PARTNER', clinicId: adminId },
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
        { id: idPatientA, clinicId: adminId, name: 'Paciente Série A' },
        { id: idPatientB, clinicId: adminId, name: 'Paciente Série B' },
      ],
    });
    await prisma.package.create({
      data: { id: idPackageA, patientId: idPatientA, totalSessions: 10 },
    });

    adminToken = await extendTestJwt(
      app,
      prisma,
      (await request('/auth/login', { method: 'POST', body: { username: username('admin'), password: password } })).data.accessToken,
    );
    tokenPartner = await extendTestJwt(
      app,
      prisma,
      (await request('/auth/login', { method: 'POST', body: { username: username('parceira'), password: password } })).data.accessToken,
    );

    await t.test('cria série semanal de 1 mês mantendo minuto de início (17h20) e duração (30m) em todas as ocorrências', async () => {
      // Parceira não pode criar série recorrente (apenas administradora, conforme US05)
      const blockedPartner = await request('/sessions/series', {
        method: 'POST',
        token: tokenPartner,
        body: {
          patientId: idPatientA,
          professionalId: idPartner,
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:50:00-03:00',
          timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC',
          repeatMonths: 1,
        },
      });
      check.equal(blockedPartner.status, 403);

      // Rejeita repeatMonths fora do intervalo 1..3
      const invalidMonths = await request('/sessions/series', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: idPatientA,
          professionalId: adminId,
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:50:00-03:00',
          timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC',
          repeatMonths: 4,
        },
      });
      check.equal(invalidMonths.status, 400);
      check.ok(invalidMonths.data.error.details.some((detail) => detail.field === 'repeatMonths'));

      // Administradora cria série de 1 mês (terças-feiras de dezembro de 2026: 01, 08, 15, 22, 29 = 5 ocorrências)
      const createdAt = await request('/sessions/series', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: idPatientA,
          professionalId: adminId,
          packageId: idPackageA,
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:50:00-03:00',
          timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC',
          repeatMonths: 1,
        },
      });
      check.equal(createdAt.status, 201);
      check.ok(createdAt.data.seriesId);
      check.equal(createdAt.data.repeatMonths, 1);
      check.equal(createdAt.data.items.length, 5);

      const expectedUtcStarts = [
        '2026-12-01T20:20:00.000Z',
        '2026-12-08T20:20:00.000Z',
        '2026-12-15T20:20:00.000Z',
        '2026-12-22T20:20:00.000Z',
        '2026-12-29T20:20:00.000Z',
      ];
      const expectedUtcEnds = [
        '2026-12-01T20:50:00.000Z',
        '2026-12-08T20:50:00.000Z',
        '2026-12-15T20:50:00.000Z',
        '2026-12-22T20:50:00.000Z',
        '2026-12-29T20:50:00.000Z',
      ];
      createdAt.data.items.forEach((item, index) => {
        check.equal(item.seriesId, createdAt.data.seriesId);
        check.equal(item.startsAt, expectedUtcStarts[index]);
        check.equal(item.endsAt, expectedUtcEnds[index]);
        check.equal(item.status, 'CONFIRMED');
        check.equal(item.serviceLocation, 'CLINIC');
      });
      check.equal((await prisma.sessionSeries.findUniqueOrThrow({ where: { id: createdAt.data.seriesId } })).serviceLocation, 'CLINIC');
      oneMonthSeries = createdAt.data;
    });

    await t.test('remarcar apenas uma ocorrência (SINGLE) não muda as outras; remarcação em série (THIS_AND_FUTURE) afeta as próximas sem reescrever atendimentos históricos', async () => {
      const [occurrence1, occurrence2, occurrence3, occurrence4, occurrence5] = oneMonthSeries.items;

      // 1) Marca a 1ª ocorrência (01/12) como COMPLETED (atendimento histórico já realizado)
      t.mock.timers.setTime(Date.parse('2026-12-01T20:50:00Z'));
      adminToken = await extendTestJwt(
        app,
        prisma,
        (await request('/auth/login', { method: 'POST', body: { username: username('admin'), password } })).data.accessToken,
      );
      const firstCompletedOccurrence = await request(`/sessions/${occurrence1.id}/status`, {
        method: 'PATCH',
        token: adminToken,
        body: { status: 'COMPLETED' },
      });
      check.equal(firstCompletedOccurrence.status, 200);
      check.equal(firstCompletedOccurrence.data.status, 'COMPLETED');
      t.mock.timers.setTime(Date.parse('2026-11-30T12:00:00Z'));

      // 2) Remarca SOMENTE a 2ª ocorrência (08/12) para 16h10–16h40 (scope: SINGLE)
      const singleRescheduling = await request(`/sessions/${occurrence2.id}`, {
        method: 'PATCH',
        token: adminToken,
        body: {
          startsAt: '2026-12-08T16:10:00-03:00',
          endsAt: '2026-12-08T16:40:00-03:00',
          scope: 'SINGLE',
        },
      });
      check.equal(singleRescheduling.status, 200);
      check.equal(singleRescheduling.data.startsAt, '2026-12-08T19:10:00.000Z');
      check.equal(singleRescheduling.data.endsAt, '2026-12-08T19:40:00.000Z');

      // Verifica que occ1, occ3, occ4 e occ5 permaneceram inalteradas às 17h20–17h50
      const verificationAfterSingle = await prisma.session.findMany({
        where: { seriesId: oneMonthSeries.seriesId },
        orderBy: { startsAt: 'asc' },
      });
      check.equal(verificationAfterSingle[0].startsAt.toISOString(), '2026-12-01T20:20:00.000Z');
      check.equal(verificationAfterSingle[1].startsAt.toISOString(), '2026-12-08T19:10:00.000Z');
      check.equal(verificationAfterSingle[2].startsAt.toISOString(), '2026-12-15T20:20:00.000Z');
      check.equal(verificationAfterSingle[3].startsAt.toISOString(), '2026-12-22T20:20:00.000Z');
      check.equal(verificationAfterSingle[4].startsAt.toISOString(), '2026-12-29T20:20:00.000Z');

      // 3) Remarca em série a partir da 3ª ocorrência (15/12) para 18h05–18h50 (45m) com scope: THIS_AND_FUTURE
      const futureRescheduling = await request(`/sessions/${occurrence3.id}`, {
        method: 'PATCH',
        token: adminToken,
        body: {
          startsAt: '2026-12-15T18:05:00-03:00',
          endsAt: '2026-12-15T18:50:00-03:00',
          scope: 'THIS_AND_FUTURE',
        },
      });
      check.equal(futureRescheduling.status, 200);
      check.equal(futureRescheduling.data.updatedItems.length, 3);

      // Mesmo usando scope: ALL a partir da 2ª ocorrência (08/12), a 1ª ocorrência histórica (COMPLETED em 01/12) NÃO é reescrita!
      const fullRescheduling = await request(`/sessions/${occurrence2.id}`, {
        method: 'PATCH',
        token: adminToken,
        body: {
          startsAt: '2026-12-08T17:20:00-03:00',
          endsAt: '2026-12-08T17:50:00-03:00',
          scope: 'ALL',
        },
      });
      check.equal(fullRescheduling.status, 200);

      const stateEndFromSeries = await prisma.session.findMany({
        where: { seriesId: oneMonthSeries.seriesId },
        orderBy: { startsAt: 'asc' },
      });
      // occ1 (COMPLETED) intacta
      check.equal(stateEndFromSeries[0].id, occurrence1.id);
      check.equal(stateEndFromSeries[0].status, 'COMPLETED');
      check.equal(stateEndFromSeries[0].startsAt.toISOString(), '2026-12-01T20:20:00.000Z');
      check.equal(stateEndFromSeries[0].endsAt.toISOString(), '2026-12-01T20:50:00.000Z');

      // occ2..occ5 remarcadas para 17h20–17h50
      check.equal(stateEndFromSeries[1].id, occurrence2.id);
      check.equal(stateEndFromSeries[1].startsAt.toISOString(), '2026-12-08T20:20:00.000Z');
      check.equal(stateEndFromSeries[2].id, occurrence3.id);
      check.equal(stateEndFromSeries[2].startsAt.toISOString(), '2026-12-15T20:20:00.000Z');
      check.equal(stateEndFromSeries[3].id, occurrence4.id);
      check.equal(stateEndFromSeries[3].startsAt.toISOString(), '2026-12-22T20:20:00.000Z');
      check.equal(stateEndFromSeries[4].id, occurrence5.id);
      check.equal(stateEndFromSeries[4].startsAt.toISOString(), '2026-12-29T20:20:00.000Z');
    });

    await t.test('criação de série detecta e informa todas as ocorrências conflitantes sem criar duplicatas silenciosas (atomicidade)', async () => {
      const countBefore = await prisma.session.count({ where: { professionalId: adminId } });

      // Tenta criar série de 2 meses para patientBId às terças 17h40–18h10 (conflita com as 5 ocorrências de dezembro da série existente)
      const seriesWithConflict = await request('/sessions/series', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: idPatientB,
          professionalId: adminId,
          startsAt: '2026-12-01T17:40:00-03:00',
          endsAt: '2026-12-01T18:10:00-03:00',
          timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC',
          repeatMonths: 2,
        },
      });
      check.equal(seriesWithConflict.status, 409);
      check.equal(seriesWithConflict.data.error.code, 'SCHEDULE_CONFLICT');
      // Deve listar exatamente as 5 ocorrências conflitantes de dezembro nos detalhes do erro
      check.equal(seriesWithConflict.data.error.details.length, 5);
      for (const detail of seriesWithConflict.data.error.details) {
        check.ok(detail.field.startsWith('occurrences['));
        check.ok(detail.startsAt);
        check.ok(detail.endsAt);
        check.ok(detail.conflictingSessionId);
      }

      // Garante que nenhuma sessão ou série parcial foi criada silenciosamente no banco
      const countAfter = await prisma.session.count({ where: { professionalId: adminId } });
      check.equal(countAfter, countBefore);

      // Intervalo adjacente 17h50–18h20 por 3 meses é permitido sem conflito
      const adjacentThreeMonthSeries = await request('/sessions/series', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: idPatientB,
          professionalId: adminId,
          startsAt: '2026-12-01T17:50:00-03:00',
          endsAt: '2026-12-01T18:20:00-03:00',
          timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC',
          repeatMonths: 3,
        },
      });
      check.equal(adjacentThreeMonthSeries.status, 201);
      check.equal(adjacentThreeMonthSeries.data.repeatMonths, 3);
      check.ok(adjacentThreeMonthSeries.data.items.length >= 12);
    });
  } finally {
    await prisma.session.deleteMany({
      where: { professionalId: { in: [adminId, idPartner] } },
    });
    await prisma.sessionSeries.deleteMany({
      where: { professionalId: { in: [adminId, idPartner] } },
    });
    await prisma.package.deleteMany({
      where: { id: idPackageA },
    });
    await prisma.patient.deleteMany({
      where: { id: { in: [idPatientA, idPatientB] } },
    });
    await prisma.account.deleteMany({
      where: { professionalId: { in: [adminId, idPartner] } },
    });
    await prisma.professional.deleteMany({
      where: { id: { in: [adminId, idPartner] } },
    });
    await app.close();
  }
});
