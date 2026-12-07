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

test('pacotes e consumo de sessões (US08–US09): saldo, falta em convênio, desmarcação, idempotência, correção e separação financeira', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-30T12:00:00Z') });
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
  const healthPlanPatientId = generateUuid();
  const privatePatientId = generateUuid();

  const username = (role) => `${role}_pkg_${suffix.slice(0, 12)}`;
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
  let healthPlanPackage;
  let privatePackage;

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
        { id: healthPlanPatientId, clinicId: adminId, name: 'Helena Convênio' },
        { id: privatePatientId, clinicId: adminId, name: 'Miguel Particular' },
      ],
    });

    adminToken = await extendTestJwt(
      app,
      prisma,
      (
        await request('/auth/login', {
          method: 'POST',
          body: { username: username('admin'), password: password },
        })
      ).data.accessToken,
    );
    tokenPartner = await extendTestJwt(
      app,
      prisma,
      (
        await request('/auth/login', {
          method: 'POST',
          body: { username: username('parceira'), password: password },
        })
      ).data.accessToken,
    );

    await t.test('cria pacotes (convênio e particular) e garante que saldo de sessões não inclui estado financeiro', async () => {
      // Parceira não pode criar pacote
      const forbiddenPartner = await request('/packages', {
        method: 'POST',
        token: tokenPartner,
        body: {
          patientId: healthPlanPatientId,
          totalSessions: 10,
          coverageType: 'HEALTH_PLAN',
        },
      });
      check.equal(forbiddenPartner.status, 403);

      // Rejeita campos financeiros (paid, amount, price, etc.)
      const withFieldFinance = await request('/packages', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: healthPlanPatientId,
          totalSessions: 10,
          coverageType: 'HEALTH_PLAN',
          paid: true,
        },
      });
      check.equal(withFieldFinance.status, 400);
      check.equal(withFieldFinance.data.error.code, 'VALIDATION_ERROR');

      const createdHealthPlan = await request('/packages', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: healthPlanPatientId,
          totalSessions: 10,
          coverageType: 'HEALTH_PLAN',
        },
      });
      check.equal(createdHealthPlan.status, 201);
      check.equal(createdHealthPlan.data.totalSessions, 10);
      check.equal(createdHealthPlan.data.usedSessions, 0);
      check.equal(createdHealthPlan.data.remainingSessions, 10);
      check.equal(createdHealthPlan.data.coverageType, 'HEALTH_PLAN');
      check.equal('paid' in createdHealthPlan.data, false);
      healthPlanPackage = createdHealthPlan.data;

      const createdPrivate = await request('/packages', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId: privatePatientId,
          totalSessions: 10,
          coverageType: 'PRIVATE',
        },
      });
      check.equal(createdPrivate.status, 201);
      check.equal(createdPrivate.data.coverageType, 'PRIVATE');
      privatePackage = createdPrivate.data;
    });

    await t.test('atendimento realizado abate 1 sessão; falta em convênio abate sem virar presença; desmarcação prévia não conta', async () => {
      // Cria 3 sessões no pacote de Convênio (10 sessões)
      const s1 = (
        await request('/sessions', {
          method: 'POST',
          token: adminToken,
          body: {
            patientId: healthPlanPatientId,
            professionalId: adminId,
            packageId: healthPlanPackage.id,
            startsAt: '2026-12-14T08:00:00-03:00',
            endsAt: '2026-12-14T08:40:00-03:00',
            timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC',
          },
        })
      ).data;

      const s2 = (
        await request('/sessions', {
          method: 'POST',
          token: adminToken,
          body: {
            patientId: healthPlanPatientId,
            professionalId: adminId,
            packageId: healthPlanPackage.id,
            startsAt: '2026-12-15T08:00:00-03:00',
            endsAt: '2026-12-15T08:40:00-03:00',
            timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC',
          },
        })
      ).data;

      const s3 = (
        await request('/sessions', {
          method: 'POST',
          token: adminToken,
          body: {
            patientId: healthPlanPatientId,
            professionalId: adminId,
            packageId: healthPlanPackage.id,
            startsAt: '2026-12-16T08:00:00-03:00',
            endsAt: '2026-12-16T08:40:00-03:00',
            timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC',
          },
        })
      ).data;

      for (const status of ['COMPLETED', 'MISSED']) {
        const early = await request(`/sessions/${s1.id}/status`, { method: 'PATCH', token: adminToken, body: { status } });
        check.equal(early.status, 400);
      }
      const before = await request(`/packages/${healthPlanPackage.id}`, { token: adminToken });
      check.equal(before.data.usedSessions, 0);
      t.mock.timers.setTime(Date.parse('2026-12-16T12:00:00Z'));
      adminToken = await extendTestJwt(
        app,
        prisma,
        (await request('/auth/login', { method: 'POST', body: { username: username('admin'), password } })).data.accessToken,
      );

      // 1) s1 marcada como COMPLETED (Realizado) -> abate 1 sessão por presença
      const r1 = await request(`/sessions/${s1.id}/status`, {
        method: 'PATCH',
        token: adminToken,
        body: { status: 'COMPLETED' },
      });
      check.equal(r1.status, 200);
      check.equal(r1.data.status, 'COMPLETED');

      // 2) s2 marcada como MISSED (Faltou) em Convênio -> abate 1 sessão como falta faturável no convênio, MAS o status da sessão permanece MISSED (não vira presença!)
      t.mock.timers.setTime(Date.parse('2026-12-16T12:00:01Z'));
      const r2 = await request(`/sessions/${s2.id}/status`, {
        method: 'PATCH',
        token: adminToken,
        body: { status: 'MISSED' },
      });
      check.equal(r2.status, 200);
      check.equal(r2.data.status, 'MISSED');

      // 3) s3 marcada como CANCELLED (Desmarcação prévia) -> NÃO abate sessão
      const r3 = await request(`/sessions/${s3.id}/status`, {
        method: 'PATCH',
        token: adminToken,
        body: { status: 'CANCELLED' },
      });
      check.equal(r3.status, 200);
      check.equal(r3.data.status, 'CANCELLED');

      // Consulta o pacote de Convênio: 2 sessões consumidas (1 presença + 1 falta convênio), 8 restantes
      const healthPlanSummary = await request(`/packages/${healthPlanPackage.id}`, {
        token: adminToken,
      });
      check.equal(healthPlanSummary.status, 200);
      check.equal(healthPlanSummary.data.totalSessions, 10);
      check.equal(healthPlanSummary.data.usedSessions, 2);
      check.equal(healthPlanSummary.data.remainingSessions, 8);
      check.equal(healthPlanSummary.data.completedSessionsCount, 1);
      check.equal(healthPlanSummary.data.healthPlanBillableAbsencesCount, 1);
      check.deepEqual(
        healthPlanSummary.data.consumptions.map((c) => [c.sessionId, c.sessionStatus, c.reason]),
        [
          [s1.id, 'COMPLETED', 'COMPLETED_ATTENDANCE'],
          [s2.id, 'MISSED', 'UNNOTIFIED_HEALTH_PLAN_ABSENCE'],
        ],
      );

      // Em pacote Particular, falta (MISSED) não consome sessão automaticamente
      t.mock.timers.setTime(Date.parse('2026-11-30T12:00:00Z'));
      const sp1 = (
        await request('/sessions', {
          method: 'POST',
          token: adminToken,
          body: {
            patientId: privatePatientId,
            professionalId: adminId,
            packageId: privatePackage.id,
            startsAt: '2026-12-14T10:00:00-03:00',
            endsAt: '2026-12-14T10:40:00-03:00',
            timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC',
          },
        })
      ).data;
      t.mock.timers.setTime(Date.parse('2026-12-14T13:40:00Z'));
      await request(`/sessions/${sp1.id}/status`, {
        method: 'PATCH',
        token: adminToken,
        body: { status: 'MISSED' },
      });
      const privateSummary = await request(`/packages/${privatePackage.id}`, {
        token: adminToken,
      });
      check.equal(privateSummary.data.usedSessions, 0);
      check.equal(privateSummary.data.remainingSessions, 10);
    });

    await t.test('salvar o mesmo status não duplica o débito e correção administrativa aplica o ajuste uma única vez mantendo o saldo consistente', async () => {
      // Cria uma nova sessão no pacote de convênio (que atualmente tem usedSessions = 2)
      t.mock.timers.setTime(Date.parse('2026-11-30T12:00:00Z'));
      const session = (
        await request('/sessions', {
          method: 'POST',
          token: adminToken,
          body: {
            patientId: healthPlanPatientId,
            professionalId: adminId,
            packageId: healthPlanPackage.id,
            startsAt: '2026-12-17T08:00:00-03:00',
            endsAt: '2026-12-17T08:40:00-03:00',
            timeZone: 'America/Fortaleza', serviceLocation: 'CLINIC',
          },
        })
      ).data;

      // Salvar CONFIRMED novamente sobre uma sessão CONFIRMED não gera débito
      const confirmAgain = await request(`/sessions/${session.id}/status`, {
        method: 'PATCH',
        token: adminToken,
        body: { status: 'CONFIRMED' },
      });
      check.equal(confirmAgain.status, 200);

      t.mock.timers.setTime(Date.parse('2026-12-17T11:40:00Z'));
      adminToken = await extendTestJwt(
        app,
        prisma,
        (await request('/auth/login', { method: 'POST', body: { username: username('admin'), password } })).data.accessToken,
      );
      // Dispara 2 requisições concorrentes marcando COMPLETED na mesma sessão -> apenas 1 débito pode existir
      const concurrentRequests = await Promise.all([
        request(`/sessions/${session.id}/status`, {
          method: 'PATCH',
          token: adminToken,
          body: { status: 'COMPLETED' },
        }),
        request(`/sessions/${session.id}/status`, {
          method: 'PATCH',
          token: adminToken,
          body: { status: 'COMPLETED' },
        }),
      ]);
      check.ok(concurrentRequests.some((r) => r.status === 200));

      // Salvar o mesmo status COMPLETED via rota de correção (idempotência) -> retorna 200 e mantém usedSessions = 3
      const repeatSameStatus = await request(`/sessions/${session.id}/status/correction`, {
        method: 'PATCH',
        token: adminToken,
        body: { status: 'COMPLETED' },
      });
      check.equal(repeatSameStatus.status, 200);

      let packageCurrent = (await request(`/packages/${healthPlanPackage.id}`, { token: adminToken })).data;
      check.equal(packageCurrent.usedSessions, 3);
      check.equal(packageCurrent.completedSessionsCount, 2);
      check.equal(packageCurrent.healthPlanBillableAbsencesCount, 1);

      // Correção 1: Administradora corrige de COMPLETED para MISSED no convênio -> continua consumindo 1 sessão, mas muda o motivo para falta faturável
      const correctToMissed = await request(`/sessions/${session.id}/status/correction`, {
        method: 'PATCH',
        token: adminToken,
        body: { status: 'MISSED' },
      });
      check.equal(correctToMissed.status, 200);
      check.equal(correctToMissed.data.status, 'MISSED');

      packageCurrent = (await request(`/packages/${healthPlanPackage.id}`, { token: adminToken })).data;
      check.equal(packageCurrent.usedSessions, 3);
      check.equal(packageCurrent.completedSessionsCount, 1);
      check.equal(packageCurrent.healthPlanBillableAbsencesCount, 2);

      // Correção 2: Administradora corrige de MISSED para CANCELLED (desmarcação prévia avisada) -> estorna o débito, voltando usedSessions para 2 e remainingSessions para 8
      const correctToCancelled = await request(`/sessions/${session.id}/status/correction`, {
        method: 'PATCH',
        token: adminToken,
        body: { status: 'CANCELLED' },
      });
      check.equal(correctToCancelled.status, 200);
      check.equal(correctToCancelled.data.status, 'CANCELLED');

      packageCurrent = (await request(`/packages/${healthPlanPackage.id}`, { token: adminToken })).data;
      check.equal(packageCurrent.usedSessions, 2);
      check.equal(packageCurrent.remainingSessions, 8);
      check.equal(packageCurrent.completedSessionsCount, 1);
      check.equal(packageCurrent.healthPlanBillableAbsencesCount, 1);
    });
    await t.test('reassociação explícita protege permissões, saldo e auditoria', async () => {
      t.mock.timers.setTime(Date.parse('2027-01-10T12:00:00Z'));
      adminToken = await extendTestJwt(
        app,
        prisma,
        (await request('/auth/login', { method: 'POST', body: { username: username('admin'), password } })).data.accessToken,
      );
      tokenPartner = await extendTestJwt(
        app,
        prisma,
        (await request('/auth/login', { method: 'POST', body: { username: username('parceira'), password } })).data.accessToken,
      );
      const target = await prisma.package.create({ data: { patientId: healthPlanPatientId, totalSessions: 1, coverageType: 'PRIVATE' } });
      const session = await prisma.session.create({ data: { patientId: healthPlanPatientId, professionalId: idPartner,
        startsAt: new Date('2027-01-09T12:00:00Z'), endsAt: new Date('2027-01-09T12:30:00Z'), timeZone: 'America/Fortaleza', status: 'CONFIRMED' } });
      const change = (token, body) => request(`/sessions/${session.id}/package`, { method: 'PATCH', token, body });
      check.equal((await change(tokenPartner, { packageId: privatePackage.id })).status, 400);
      check.equal((await change(tokenPartner, { packageId: target.id })).status, 200);
      check.equal((await request(`/sessions/${session.id}/status`, { method: 'PATCH', token: tokenPartner, body: { status: 'COMPLETED' } })).status, 200);
      check.equal((await change(tokenPartner, { packageId: null, reason: 'Correção fictícia' })).status, 403);
      check.equal((await change(adminToken, { packageId: null })).status, 400);
      check.equal((await change(adminToken, { packageId: null, reason: 'Correção fictícia' })).status, 200);
      check.equal((await prisma.packageConsumption.count({ where: { sessionId: session.id } })), 0);
      const history = await request(`/sessions/${session.id}/package-history`, { token: adminToken });
      check.equal(history.status, 200);
      check.equal(history.data.items.length, 2);
      check.ok(history.data.items.some((item) => item.reason === 'Correção fictícia' && item.newPackageId === null));
      check.equal((await change(adminToken, { packageId: target.id, reason: 'Restabelecer vínculo' })).status, 200);
      check.equal(await prisma.packageConsumption.count({ where: { sessionId: session.id } }), 1);
      const second = await prisma.session.create({ data: { patientId: healthPlanPatientId, professionalId: adminId,
        startsAt: new Date('2027-01-09T13:00:00Z'), endsAt: new Date('2027-01-09T13:30:00Z'), timeZone: 'America/Fortaleza', status: 'COMPLETED' } });
      check.equal((await request(`/sessions/${second.id}/package-history`, { token: tokenPartner })).status, 403);
      check.equal((await request(`/sessions/${second.id}/package`, { method: 'PATCH', token: tokenPartner, body: { packageId: null } })).status, 403);
      const rejected = await request(`/sessions/${second.id}/package`, { method: 'PATCH', token: adminToken,
        body: { packageId: target.id, reason: 'Teste fictício de saldo' } });
      check.equal(rejected.status, 400);
      check.equal((await prisma.session.findUniqueOrThrow({ where: { id: second.id } })).packageId, null);
      check.equal(await prisma.sessionPackageChange.count({ where: { sessionId: second.id } }), 0);
      const limited = await prisma.package.create({ data: { patientId: healthPlanPatientId, totalSessions: 1, coverageType: 'PRIVATE' } });
      const pair = await Promise.all(['14', '15'].map((hour) => prisma.session.create({ data: {
        patientId: healthPlanPatientId, professionalId: adminId, packageId: limited.id,
        startsAt: new Date(`2027-01-09T${hour}:00:00Z`), endsAt: new Date(`2027-01-09T${hour}:30:00Z`), timeZone: 'America/Fortaleza', status: 'CONFIRMED' } })));
      const responses = await Promise.all(pair.map((item) => request(`/sessions/${item.id}/status`, { method: 'PATCH', token: adminToken, body: { status: 'COMPLETED' } })));
      check.deepEqual(responses.map((item) => item.status).sort(), [200, 400]);
      check.equal(await prisma.packageConsumption.count({ where: { packageId: limited.id } }), 1);
      check.equal(await prisma.session.count({ where: { id: { in: pair.map((item) => item.id) }, status: 'COMPLETED' } }), 1);
    });
  } finally {
    await prisma.sessionPackageChange.deleteMany({ where: { session: { professionalId: { in: [adminId, idPartner] } } } });
    await prisma.packageConsumption.deleteMany({
      where: { package: { patientId: { in: [healthPlanPatientId, privatePatientId] } } },
    });
    await prisma.session.deleteMany({
      where: { professionalId: { in: [adminId, idPartner] } },
    });
    await prisma.package.deleteMany({
      where: { patientId: { in: [healthPlanPatientId, privatePatientId] } },
    });
    await prisma.patient.deleteMany({
      where: { id: { in: [healthPlanPatientId, privatePatientId] } },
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
