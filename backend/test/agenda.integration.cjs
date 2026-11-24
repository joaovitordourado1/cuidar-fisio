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

test('agenda: consulta por semana e data, agendamento com duração variável, conflitos concorrentes e cancelamento', async (t) => {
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
  const otherPartnerId = randomUUID();
  const patientAId = randomUUID();
  const patientBId = randomUUID();
  const packageAId = randomUUID();
  const packageBId = randomUUID();

  const email = (kind) => `${kind}-agenda-${suffix}@example.test`;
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
  let primarySessionId;

  try {
    await prisma.professional.createMany({
      data: [
        { id: adminId, name: 'Paula Administradora', role: 'ADMIN' },
        { id: partnerId, name: 'Beatriz Parceira', role: 'PARTNER' },
        { id: otherPartnerId, name: 'Outra Parceira', role: 'PARTNER' },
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
        { id: patientAId, name: 'Helena Fictícia' },
        { id: patientBId, name: 'Miguel Fictício' },
      ],
    });
    await prisma.package.createMany({
      data: [
        { id: packageAId, patientId: patientAId, totalSessions: 10 },
        { id: packageBId, patientId: patientBId, totalSessions: 10 },
      ],
    });

    const adminLogin = await call('/auth/login', { method: 'POST', body: { email: email('admin'), password } });
    const partnerLogin = await call('/auth/login', { method: 'POST', body: { email: email('parceira'), password } });
    assert.equal(adminLogin.status, 200);
    assert.equal(partnerLogin.status, 200);
    adminToken = adminLogin.data.accessToken;
    partnerToken = partnerLogin.data.accessToken;

    await t.test('cria sessão de 30 minutos (17h20–17h50) e rejeita intervalos inválidos', async () => {
      const invalidReversed = await call('/sessions', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: patientAId,
          professionalId: adminId,
          packageId: packageAId,
          startsAt: '2026-12-01T17:50:00-03:00',
          endsAt: '2026-12-01T17:20:00-03:00',
          timeZone: 'America/Fortaleza',
        },
      });
      assert.equal(invalidReversed.status, 400);
      assert.equal(invalidReversed.data.error.code, 'VALIDATION_ERROR');
      assert.ok(invalidReversed.data.error.details.some((d) => d.field === 'endsAt'));

      const invalidEqual = await call('/sessions', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: patientAId,
          professionalId: adminId,
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:20:00-03:00',
          timeZone: 'America/Fortaleza',
        },
      });
      assert.equal(invalidEqual.status, 400);
      assert.equal(invalidEqual.data.error.code, 'VALIDATION_ERROR');

      const invalidPast = await call('/sessions', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: patientAId,
          professionalId: adminId,
          startsAt: '2020-01-10T10:00:00-03:00',
          endsAt: '2020-01-10T10:30:00-03:00',
          timeZone: 'America/Fortaleza',
        },
      });
      assert.equal(invalidPast.status, 400);
      assert.equal(invalidPast.data.error.code, 'VALIDATION_ERROR');
      assert.ok(invalidPast.data.error.details.some((d) => d.field === 'startsAt'));

      const invalidPackageOwner = await call('/sessions', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: patientAId,
          professionalId: adminId,
          packageId: packageBId,
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:50:00-03:00',
          timeZone: 'America/Fortaleza',
        },
      });
      assert.equal(invalidPackageOwner.status, 400);
      assert.ok(invalidPackageOwner.data.error.details.some((d) => d.field === 'packageId'));

      const created = await call('/sessions', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: patientAId,
          professionalId: adminId,
          packageId: packageAId,
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:50:00-03:00',
          timeZone: 'America/Fortaleza',
        },
      });
      assert.equal(created.status, 201);
      assert.equal(created.data.startsAt, '2026-12-01T20:20:00.000Z');
      assert.equal(created.data.endsAt, '2026-12-01T20:50:00.000Z');
      assert.equal(created.data.status, 'CONFIRMED');
      primarySessionId = created.data.id;
    });

    await t.test('intervalo semiaberto [início, fim): 17h40–18h10 conflita (409) e 17h50–18h20 é permitido (201)', async () => {
      const overlapping = await call('/sessions', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: patientBId,
          professionalId: adminId,
          startsAt: '2026-12-01T17:40:00-03:00',
          endsAt: '2026-12-01T18:10:00-03:00',
          timeZone: 'America/Fortaleza',
        },
      });
      assert.equal(overlapping.status, 409);
      assert.equal(overlapping.data.error.code, 'SCHEDULE_CONFLICT');

      const adjacentAfter = await call('/sessions', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: patientBId,
          professionalId: adminId,
          startsAt: '2026-12-01T17:50:00-03:00',
          endsAt: '2026-12-01T18:20:00-03:00',
          timeZone: 'America/Fortaleza',
        },
      });
      assert.equal(adjacentAfter.status, 201);
      assert.equal(adjacentAfter.data.startsAt, '2026-12-01T20:50:00.000Z');
      assert.equal(adjacentAfter.data.endsAt, '2026-12-01T21:20:00.000Z');

      // Outra profissional pode ocupar o mesmo horário 17h20–17h50 sem conflito
      const partnerSameTime = await call('/sessions', {
        method: 'POST',
        token: partnerToken,
        body: {
          patientId: patientBId,
          professionalId: partnerId,
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:50:00-03:00',
          timeZone: 'America/Fortaleza',
        },
      });
      assert.equal(partnerSameTime.status, 201);
    });

    await t.test('sessão pode ser remarcada para 17h20–17h50 e bloqueia remarcação para intervalo ocupado', async () => {
      // Remarca a sessão principal das 17h20–17h50 para 16h00–16h45
      const movedOut = await call(`/sessions/${primarySessionId}`, {
        method: 'PATCH',
        token: adminToken,
        body: {
          startsAt: '2026-12-01T16:00:00-03:00',
          endsAt: '2026-12-01T16:45:00-03:00',
        },
      });
      assert.equal(movedOut.status, 200);
      assert.equal(movedOut.data.startsAt, '2026-12-01T19:00:00.000Z');
      assert.equal(movedOut.data.endsAt, '2026-12-01T19:45:00.000Z');

      // Tenta remarcar para 17h40–18h10 (conflita com a sessão das 17h50–18h20)
      const moveConflict = await call(`/sessions/${primarySessionId}`, {
        method: 'PATCH',
        token: adminToken,
        body: {
          startsAt: '2026-12-01T17:40:00-03:00',
          endsAt: '2026-12-01T18:10:00-03:00',
        },
      });
      assert.equal(moveConflict.status, 409);
      assert.equal(moveConflict.data.error.code, 'SCHEDULE_CONFLICT');

      // Remarca de volta para 17h20–17h50 (adjacente às 17h50–18h20)
      const movedBack = await call(`/sessions/${primarySessionId}`, {
        method: 'PATCH',
        token: adminToken,
        body: {
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:50:00-03:00',
        },
      });
      assert.equal(movedBack.status, 200);
      assert.equal(movedBack.data.startsAt, '2026-12-01T20:20:00.000Z');
      assert.equal(movedBack.data.endsAt, '2026-12-01T20:50:00.000Z');
    });

    await t.test('consulta por semana, data e intervalo retorna apenas sessões autorizadas para o perfil', async () => {
      // Consulta por período semiaberto [from, to) como Parceira: vê apenas a própria agenda
      const partnerRange = await call(
        '/sessions?from=2026-12-01T00:00:00-03:00&to=2026-12-02T00:00:00-03:00',
        { token: partnerToken },
      );
      assert.equal(partnerRange.status, 200);
      assert.equal(partnerRange.data.items.length, 1);
      assert.ok(partnerRange.data.items.every((s) => s.professionalId === partnerId));

      // Consulta por data (date=2026-12-01) como Parceira
      const partnerDay = await call('/sessions?date=2026-12-01&timeZone=America/Fortaleza', {
        token: partnerToken,
      });
      assert.equal(partnerDay.status, 200);
      assert.equal(partnerDay.data.items.length, 1);
      assert.equal(partnerDay.data.items[0].professionalId, partnerId);

      // Consulta por semana (week=2026-12-03) como Administradora: vê todas as sessões da semana
      const adminWeek = await call('/sessions?week=2026-12-03&timeZone=America/Fortaleza', {
        token: adminToken,
      });
      assert.equal(adminWeek.status, 200);
      const createdIds = adminWeek.data.items.filter((s) =>
        [adminId, partnerId].includes(s.professionalId),
      );
      assert.equal(createdIds.length, 3);

      // Parceira não pode consultar nem agendar nem alterar sessão de outra profissional
      const partnerSpyingAdmin = await call(
        `/sessions?date=2026-12-01&professionalId=${adminId}`,
        { token: partnerToken },
      );
      assert.equal(partnerSpyingAdmin.status, 403);
      assert.equal(partnerSpyingAdmin.data.error.code, 'FORBIDDEN');

      const partnerCreatingForAdmin = await call('/sessions', {
        method: 'POST',
        token: partnerToken,
        body: {
          patientId: patientAId,
          professionalId: adminId,
          startsAt: '2026-12-02T09:00:00-03:00',
          endsAt: '2026-12-02T09:30:00-03:00',
          timeZone: 'America/Fortaleza',
        },
      });
      assert.equal(partnerCreatingForAdmin.status, 403);

      const partnerEditingAdminSession = await call(`/sessions/${primarySessionId}`, {
        method: 'PATCH',
        token: partnerToken,
        body: {
          startsAt: '2026-12-02T10:00:00-03:00',
          endsAt: '2026-12-02T10:30:00-03:00',
        },
      });
      assert.equal(partnerEditingAdminSession.status, 403);
    });

    await t.test('protege contra gravações concorrentes no mesmo horário ou em intervalos sobrepostos', async () => {
      const concurrentRequests = Array.from({ length: 6 }, (_, index) =>
        call('/sessions', {
          method: 'POST',
          token: adminToken,
          body: {
            patientId: index % 2 === 0 ? patientAId : patientBId,
            professionalId: adminId,
            startsAt: index % 2 === 0 ? '2026-12-03T17:20:00-03:00' : '2026-12-03T17:40:00-03:00',
            endsAt: index % 2 === 0 ? '2026-12-03T17:50:00-03:00' : '2026-12-03T18:10:00-03:00',
            timeZone: 'America/Fortaleza',
          },
        }),
      );
      const responses = await Promise.all(concurrentRequests);
      const createdCount = responses.filter((r) => r.status === 201).length;
      const conflictCount = responses.filter(
        (r) => r.status === 409 && r.data.error.code === 'SCHEDULE_CONFLICT',
      ).length;

      assert.equal(createdCount, 1);
      assert.equal(conflictCount, 5);
    });

    await t.test('cancelar libera o intervalo para novo agendamento sem apagar o histórico', async () => {
      // Cancela a sessão de 2026-12-01 17h20–17h50 da administradora
      const cancelled = await call(`/sessions/${primarySessionId}/status`, {
        method: 'PATCH',
        token: adminToken,
        body: { status: 'CANCELLED' },
      });
      assert.equal(cancelled.status, 200);
      assert.equal(cancelled.data.status, 'CANCELLED');

      // O intervalo 17h20–17h50 agora está livre para novo agendamento
      const replacement = await call('/sessions', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: patientBId,
          professionalId: adminId,
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:50:00-03:00',
          timeZone: 'America/Fortaleza',
        },
      });
      assert.equal(replacement.status, 201);

      // Ambas as sessões (a cancelada no histórico e a nova) permanecem armazenadas e visíveis na consulta do dia
      const dayHistory = await call(
        `/sessions?date=2026-12-01&timeZone=America/Fortaleza&professionalId=${adminId}`,
        { token: adminToken },
      );
      assert.equal(dayHistory.status, 200);
      const cancelledInHistory = dayHistory.data.items.find((s) => s.id === primarySessionId);
      const replacementInHistory = dayHistory.data.items.find((s) => s.id === replacement.data.id);
      assert.ok(cancelledInHistory);
      assert.equal(cancelledInHistory.status, 'CANCELLED');
      assert.ok(replacementInHistory);
      assert.equal(replacementInHistory.status, 'CONFIRMED');

      // Reativar uma sessão cancelada para um horário já ocupado por outra sessão deve retornar 409
      const reactivateConflict = await call(`/sessions/${primarySessionId}/status`, {
        method: 'PATCH',
        token: adminToken,
        body: { status: 'CONFIRMED' },
      });
      assert.equal(reactivateConflict.status, 409);
      assert.equal(reactivateConflict.data.error.code, 'SCHEDULE_CONFLICT');
    });
  } finally {
    await prisma.session.deleteMany({
      where: { professionalId: { in: [adminId, partnerId, otherPartnerId] } },
    });
    await prisma.package.deleteMany({
      where: { id: { in: [packageAId, packageBId] } },
    });
    await prisma.patient.deleteMany({
      where: { id: { in: [patientAId, patientBId] } },
    });
    await prisma.account.deleteMany({
      where: { professionalId: { in: [adminId, partnerId, otherPartnerId] } },
    });
    await prisma.professional.deleteMany({
      where: { id: { in: [adminId, partnerId, otherPartnerId] } },
    });
    await app.close();
  }
});
