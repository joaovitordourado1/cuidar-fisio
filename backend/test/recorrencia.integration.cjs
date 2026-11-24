const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
require('reflect-metadata');
const argon2 = require('argon2');

const testUrl = process.env.DATABASE_URL_TEST;
if (!testUrl) throw new Error('Defina DATABASE_URL_TEST para o banco local isolado cuidar_test.');
const parsed = new URL(testUrl);
if (!['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname) || parsed.pathname !== '/cuidar_test') {
  throw new Error('Os testes exigem o banco local isolado cuidar_test.');
}
process.env.DATABASE_URL = testUrl;

const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('../dist/app.module');
const { PrismaService } = require('../dist/prisma/prisma.service');

test('recorrência semanal (US05–US06): criação de 1 a 3 meses, preservação de histórico e relatório de conflitos', async (t) => {
  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1');
  await app.listen(0, '127.0.0.1');
  const prisma = app.get(PrismaService);
  const base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`;

  const suffix = randomUUID();
  const password = 'SenhaFicticia123!';
  const hash = await argon2.hash(password, { type: argon2.argon2id });
  const adminId = randomUUID();
  const partnerId = randomUUID();
  const patientAId = randomUUID();
  const patientBId = randomUUID();
  const packageAId = randomUUID();

  const email = (kind) => `${kind}-recorrencia-${suffix}@example.test`;
  const call = async (path, { method = 'GET', token, body } = {}) => {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, data: response.status === 204 ? null : await response.json() };
  };

  let adminToken;
  let partnerToken;
  let series1Month;

  try {
    await prisma.professional.createMany({
      data: [
        { id: adminId, name: 'Paula Administradora', role: 'ADMIN' },
        { id: partnerId, name: 'Beatriz Parceira', role: 'PARTNER' },
      ],
    });
    await prisma.account.createMany({
      data: [
        { email: email('admin'), passwordHash: hash, professionalId: adminId },
        { email: email('parceira'), passwordHash: hash, professionalId: partnerId },
      ],
    });
    await prisma.patient.createMany({
      data: [
        { id: patientAId, name: 'Paciente Série A' },
        { id: patientBId, name: 'Paciente Série B' },
      ],
    });
    await prisma.package.create({
      data: { id: packageAId, patientId: patientAId, totalSessions: 10 },
    });

    adminToken = (await call('/auth/login', { method: 'POST', body: { email: email('admin'), password } })).data.accessToken;
    partnerToken = (await call('/auth/login', { method: 'POST', body: { email: email('parceira'), password } })).data.accessToken;

    await t.test('cria série semanal de 1 mês mantendo minuto de início (17h20) e duração (30m) em todas as ocorrências', async () => {
      // Parceira não pode criar série recorrente (apenas administradora, conforme US05)
      const forbiddenPartner = await call('/sessions/series', {
        method: 'POST',
        token: partnerToken,
        body: {
          patientId: patientAId,
          professionalId: partnerId,
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:50:00-03:00',
          timeZone: 'America/Fortaleza',
          repeatMonths: 1,
        },
      });
      assert.equal(forbiddenPartner.status, 403);

      // Rejeita repeatMonths fora do intervalo 1..3
      const invalidMonths = await call('/sessions/series', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: patientAId,
          professionalId: adminId,
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:50:00-03:00',
          timeZone: 'America/Fortaleza',
          repeatMonths: 4,
        },
      });
      assert.equal(invalidMonths.status, 400);
      assert.ok(invalidMonths.data.error.details.some((d) => d.field === 'repeatMonths'));

      // Administradora cria série de 1 mês (terças-feiras de dezembro de 2026: 01, 08, 15, 22, 29 = 5 ocorrências)
      const created = await call('/sessions/series', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: patientAId,
          professionalId: adminId,
          packageId: packageAId,
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:50:00-03:00',
          timeZone: 'America/Fortaleza',
          repeatMonths: 1,
        },
      });
      assert.equal(created.status, 201);
      assert.ok(created.data.seriesId);
      assert.equal(created.data.repeatMonths, 1);
      assert.equal(created.data.items.length, 5);

      const expectedStartsUtc = [
        '2026-12-01T20:20:00.000Z',
        '2026-12-08T20:20:00.000Z',
        '2026-12-15T20:20:00.000Z',
        '2026-12-22T20:20:00.000Z',
        '2026-12-29T20:20:00.000Z',
      ];
      const expectedEndsUtc = [
        '2026-12-01T20:50:00.000Z',
        '2026-12-08T20:50:00.000Z',
        '2026-12-15T20:50:00.000Z',
        '2026-12-22T20:50:00.000Z',
        '2026-12-29T20:50:00.000Z',
      ];
      created.data.items.forEach((item, index) => {
        assert.equal(item.seriesId, created.data.seriesId);
        assert.equal(item.startsAt, expectedStartsUtc[index]);
        assert.equal(item.endsAt, expectedEndsUtc[index]);
        assert.equal(item.status, 'CONFIRMED');
      });
      series1Month = created.data;
    });

    await t.test('remarcar apenas uma ocorrência (SINGLE) não muda as outras; remarcação em série (THIS_AND_FUTURE) afeta as próximas sem reescrever atendimentos históricos', async () => {
      const [occ1, occ2, occ3, occ4, occ5] = series1Month.items;

      // 1) Marca a 1ª ocorrência (01/12) como COMPLETED (atendimento histórico já realizado)
      const completedOcc1 = await call(`/sessions/${occ1.id}/status`, {
        method: 'PATCH',
        token: adminToken,
        body: { status: 'COMPLETED' },
      });
      assert.equal(completedOcc1.status, 200);
      assert.equal(completedOcc1.data.status, 'COMPLETED');

      // 2) Remarca SOMENTE a 2ª ocorrência (08/12) para 16h10–16h40 (scope: SINGLE)
      const singleReschedule = await call(`/sessions/${occ2.id}`, {
        method: 'PATCH',
        token: adminToken,
        body: {
          startsAt: '2026-12-08T16:10:00-03:00',
          endsAt: '2026-12-08T16:40:00-03:00',
          scope: 'SINGLE',
        },
      });
      assert.equal(singleReschedule.status, 200);
      assert.equal(singleReschedule.data.startsAt, '2026-12-08T19:10:00.000Z');
      assert.equal(singleReschedule.data.endsAt, '2026-12-08T19:40:00.000Z');

      // Verifica que occ1, occ3, occ4 e occ5 permaneceram inalteradas às 17h20–17h50
      const checkAfterSingle = await prisma.session.findMany({
        where: { seriesId: series1Month.seriesId },
        orderBy: { startsAt: 'asc' },
      });
      assert.equal(checkAfterSingle[0].startsAt.toISOString(), '2026-12-01T20:20:00.000Z');
      assert.equal(checkAfterSingle[1].startsAt.toISOString(), '2026-12-08T19:10:00.000Z');
      assert.equal(checkAfterSingle[2].startsAt.toISOString(), '2026-12-15T20:20:00.000Z');
      assert.equal(checkAfterSingle[3].startsAt.toISOString(), '2026-12-22T20:20:00.000Z');
      assert.equal(checkAfterSingle[4].startsAt.toISOString(), '2026-12-29T20:20:00.000Z');

      // 3) Remarca em série a partir da 3ª ocorrência (15/12) para 18h05–18h50 (45m) com scope: THIS_AND_FUTURE
      const futureReschedule = await call(`/sessions/${occ3.id}`, {
        method: 'PATCH',
        token: adminToken,
        body: {
          startsAt: '2026-12-15T18:05:00-03:00',
          endsAt: '2026-12-15T18:50:00-03:00',
          scope: 'THIS_AND_FUTURE',
        },
      });
      assert.equal(futureReschedule.status, 200);
      assert.equal(futureReschedule.data.updatedItems.length, 3);

      // Mesmo usando scope: ALL a partir da 2ª ocorrência (08/12), a 1ª ocorrência histórica (COMPLETED em 01/12) NÃO é reescrita!
      const allReschedule = await call(`/sessions/${occ2.id}`, {
        method: 'PATCH',
        token: adminToken,
        body: {
          startsAt: '2026-12-08T17:20:00-03:00',
          endsAt: '2026-12-08T17:50:00-03:00',
          scope: 'ALL',
        },
      });
      assert.equal(allReschedule.status, 200);

      const finalSeriesState = await prisma.session.findMany({
        where: { seriesId: series1Month.seriesId },
        orderBy: { startsAt: 'asc' },
      });
      // occ1 (COMPLETED) intacta
      assert.equal(finalSeriesState[0].id, occ1.id);
      assert.equal(finalSeriesState[0].status, 'COMPLETED');
      assert.equal(finalSeriesState[0].startsAt.toISOString(), '2026-12-01T20:20:00.000Z');
      assert.equal(finalSeriesState[0].endsAt.toISOString(), '2026-12-01T20:50:00.000Z');

      // occ2..occ5 remarcadas para 17h20–17h50
      assert.equal(finalSeriesState[1].id, occ2.id);
      assert.equal(finalSeriesState[1].startsAt.toISOString(), '2026-12-08T20:20:00.000Z');
      assert.equal(finalSeriesState[2].id, occ3.id);
      assert.equal(finalSeriesState[2].startsAt.toISOString(), '2026-12-15T20:20:00.000Z');
      assert.equal(finalSeriesState[3].id, occ4.id);
      assert.equal(finalSeriesState[3].startsAt.toISOString(), '2026-12-22T20:20:00.000Z');
      assert.equal(finalSeriesState[4].id, occ5.id);
      assert.equal(finalSeriesState[4].startsAt.toISOString(), '2026-12-29T20:20:00.000Z');
    });

    await t.test('criação de série detecta e informa todas as ocorrências conflitantes sem criar duplicatas silenciosas (atomicidade)', async () => {
      const countBefore = await prisma.session.count({ where: { professionalId: adminId } });

      // Tenta criar série de 2 meses para patientBId às terças 17h40–18h10 (conflita com as 5 ocorrências de dezembro da série existente)
      const conflictingSeries = await call('/sessions/series', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: patientBId,
          professionalId: adminId,
          startsAt: '2026-12-01T17:40:00-03:00',
          endsAt: '2026-12-01T18:10:00-03:00',
          timeZone: 'America/Fortaleza',
          repeatMonths: 2,
        },
      });
      assert.equal(conflictingSeries.status, 409);
      assert.equal(conflictingSeries.data.error.code, 'SCHEDULE_CONFLICT');
      // Deve listar exatamente as 5 ocorrências conflitantes de dezembro nos detalhes do erro
      assert.equal(conflictingSeries.data.error.details.length, 5);
      for (const detail of conflictingSeries.data.error.details) {
        assert.ok(detail.field.startsWith('occurrences['));
        assert.ok(detail.startsAt);
        assert.ok(detail.endsAt);
        assert.ok(detail.conflictingSessionId);
      }

      // Garante que nenhuma sessão ou série parcial foi criada silenciosamente no banco
      const countAfter = await prisma.session.count({ where: { professionalId: adminId } });
      assert.equal(countAfter, countBefore);

      // Intervalo adjacente 17h50–18h20 por 3 meses é permitido sem conflito
      const adjacentSeries3Months = await call('/sessions/series', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: patientBId,
          professionalId: adminId,
          startsAt: '2026-12-01T17:50:00-03:00',
          endsAt: '2026-12-01T18:20:00-03:00',
          timeZone: 'America/Fortaleza',
          repeatMonths: 3,
        },
      });
      assert.equal(adjacentSeries3Months.status, 201);
      assert.equal(adjacentSeries3Months.data.repeatMonths, 3);
      assert.ok(adjacentSeries3Months.data.items.length >= 12);
    });
  } finally {
    await prisma.session.deleteMany({
      where: { professionalId: { in: [adminId, partnerId] } },
    });
    await prisma.sessionSeries.deleteMany({
      where: { professionalId: { in: [adminId, partnerId] } },
    });
    await prisma.package.deleteMany({
      where: { id: packageAId },
    });
    await prisma.patient.deleteMany({
      where: { id: { in: [patientAId, patientBId] } },
    });
    await prisma.account.deleteMany({
      where: { professionalId: { in: [adminId, partnerId] } },
    });
    await prisma.professional.deleteMany({
      where: { id: { in: [adminId, partnerId] } },
    });
    await app.close();
  }
});
