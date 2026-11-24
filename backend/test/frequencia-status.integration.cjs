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

test('frequência e status (US07): distingue os 4 status, registra autoria da mudança, protege escopo e retorna na consulta', async (t) => {
  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1');
  await app.listen(0, '127.0.0.1');
  const prisma = app.get(PrismaService);
  const base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`;

  const suffix = randomUUID();
  const password = 'SenhaFicticia123!';
  const hash = await argon2.hash(password, { type: argon2.argon2id });
  const adminId = randomUUID();
  const partnerAId = randomUUID();
  const partnerBId = randomUUID();
  const patientId = randomUUID();

  const email = (kind) => `${kind}-status-${suffix}@example.test`;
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
  let partnerAToken;
  let partnerBToken;
  let partnerASessionId;
  let adminSessionId;

  try {
    await prisma.professional.createMany({
      data: [
        { id: adminId, name: 'Paula Administradora', role: 'ADMIN' },
        { id: partnerAId, name: 'Beatriz Parceira A', role: 'PARTNER' },
        { id: partnerBId, name: 'Carla Parceira B', role: 'PARTNER' },
      ],
    });
    await prisma.account.createMany({
      data: [
        { email: email('admin'), passwordHash: hash, professionalId: adminId },
        { email: email('parceira-a'), passwordHash: hash, professionalId: partnerAId },
        { email: email('parceira-b'), passwordHash: hash, professionalId: partnerBId },
      ],
    });
    await prisma.patient.create({
      data: { id: patientId, name: 'Paciente Frequência' },
    });

    adminToken = (await call('/auth/login', { method: 'POST', body: { email: email('admin'), password } })).data.accessToken;
    partnerAToken = (await call('/auth/login', { method: 'POST', body: { email: email('parceira-a'), password } })).data.accessToken;
    partnerBToken = (await call('/auth/login', { method: 'POST', body: { email: email('parceira-b'), password } })).data.accessToken;

    await t.test('cria sessões iniciando como CONFIRMED com registro de quem criou', async () => {
      const partnerSession = await call('/sessions', {
        method: 'POST',
        token: partnerAToken,
        body: {
          patientId,
          professionalId: partnerAId,
          startsAt: '2026-12-10T09:00:00-03:00',
          endsAt: '2026-12-10T09:40:00-03:00',
          timeZone: 'America/Fortaleza',
        },
      });
      assert.equal(partnerSession.status, 201);
      assert.equal(partnerSession.data.status, 'CONFIRMED');
      assert.equal(partnerSession.data.statusUpdatedById, partnerAId);
      assert.ok(partnerSession.data.statusUpdatedAt);
      partnerASessionId = partnerSession.data.id;

      const adminSession = await call('/sessions', {
        method: 'POST',
        token: adminToken,
        body: {
          patientId,
          professionalId: adminId,
          startsAt: '2026-12-10T10:00:00-03:00',
          endsAt: '2026-12-10T10:40:00-03:00',
          timeZone: 'America/Fortaleza',
        },
      });
      assert.equal(adminSession.status, 201);
      assert.equal(adminSession.data.status, 'CONFIRMED');
      assert.equal(adminSession.data.statusUpdatedById, adminId);
      adminSessionId = adminSession.data.id;
    });

    await t.test('distingue CONFIRMED, COMPLETED, MISSED e CANCELLED, registra quem fez cada mudança, bloqueia alterações posteriores e retorna na consulta', async () => {
      // Rejeita status desconhecido com 400 VALIDATION_ERROR
      const invalidStatus = await call(`/sessions/${partnerASessionId}/status`, {
        method: 'PATCH',
        token: partnerAToken,
        body: { status: 'UNKNOWN_STATUS' },
      });
      assert.equal(invalidStatus.status, 400);
      assert.equal(invalidStatus.data.error.code, 'VALIDATION_ERROR');

      // Cria mais duas sessões para a Parceira A para testar os 3 desfechos finais (COMPLETED, MISSED e CANCELLED)
      const sessionForMissed = (
        await call('/sessions', {
          method: 'POST',
          token: partnerAToken,
          body: {
            patientId,
            professionalId: partnerAId,
            startsAt: '2026-12-10T11:00:00-03:00',
            endsAt: '2026-12-10T11:40:00-03:00',
            timeZone: 'America/Fortaleza',
          },
        })
      ).data;

      const sessionForCancelled = (
        await call('/sessions', {
          method: 'POST',
          token: partnerAToken,
          body: {
            patientId,
            professionalId: partnerAId,
            startsAt: '2026-12-10T14:00:00-03:00',
            endsAt: '2026-12-10T14:40:00-03:00',
            timeZone: 'America/Fortaleza',
          },
        })
      ).data;

      // 1) Sessão 1: Parceira A marca como COMPLETED (Realizado) -> fica bloqueada
      const completed = await call(`/sessions/${partnerASessionId}/status`, {
        method: 'PATCH',
        token: partnerAToken,
        body: { status: 'COMPLETED' },
      });
      assert.equal(completed.status, 200);
      assert.equal(completed.data.status, 'COMPLETED');
      assert.equal(completed.data.statusUpdatedById, partnerAId);

      // 2) Sessão 2: Administradora marca como MISSED (Faltou) -> registra que foi a Administradora e fica bloqueada
      const missedByAdmin = await call(`/sessions/${sessionForMissed.id}/status`, {
        method: 'PATCH',
        token: adminToken,
        body: { status: 'MISSED' },
      });
      assert.equal(missedByAdmin.status, 200);
      assert.equal(missedByAdmin.data.status, 'MISSED');
      assert.equal(missedByAdmin.data.statusUpdatedById, adminId);

      // 3) Sessão 3: Parceira A marca como CANCELLED (Desmarcado) -> fica bloqueada
      const cancelledByPartner = await call(`/sessions/${sessionForCancelled.id}/status`, {
        method: 'PATCH',
        token: partnerAToken,
        body: { status: 'CANCELLED' },
      });
      assert.equal(cancelledByPartner.status, 200);
      assert.equal(cancelledByPartner.data.status, 'CANCELLED');
      assert.equal(cancelledByPartner.data.statusUpdatedById, partnerAId);

      // 4) Verifica que NENHUMA das 3 sessões finalizadas (COMPLETED, MISSED, CANCELLED) pode ter status alterado, ser cancelada ou remarcada
      for (const finalSessionId of [partnerASessionId, sessionForMissed.id, sessionForCancelled.id]) {
        for (const nextStatus of ['CONFIRMED', 'COMPLETED', 'MISSED', 'CANCELLED']) {
          const lockedStatus = await call(`/sessions/${finalSessionId}/status`, {
            method: 'PATCH',
            token: adminToken,
            body: { status: nextStatus },
          });
          assert.equal(lockedStatus.status, 400);
          assert.equal(lockedStatus.data.error.code, 'VALIDATION_ERROR');
        }
        const lockedCancel = await call(`/sessions/${finalSessionId}/cancel`, {
          method: 'POST',
          token: adminToken,
        });
        assert.equal(lockedCancel.status, 400);

        const lockedReschedule = await call(`/sessions/${finalSessionId}`, {
          method: 'PATCH',
          token: adminToken,
          body: {
            startsAt: '2026-12-10T16:00:00-03:00',
            endsAt: '2026-12-10T16:40:00-03:00',
          },
        });
        assert.equal(lockedReschedule.status, 400);
      }

      // 5) Verifica que os 3 status persistem e voltam na consulta da agenda (GET /sessions)
      const agendaList = await call('/sessions?date=2026-12-10&timeZone=America/Fortaleza', {
        token: partnerAToken,
      });
      assert.equal(agendaList.status, 200);
      assert.equal(agendaList.data.items.length, 3);
      assert.deepEqual(
        agendaList.data.items.map((s) => [s.id, s.status, s.statusUpdatedById]),
        [
          [partnerASessionId, 'COMPLETED', partnerAId],
          [sessionForMissed.id, 'MISSED', adminId],
          [sessionForCancelled.id, 'CANCELLED', partnerAId],
        ],
      );

      // 6) Verifica a trilha de auditoria (GET /sessions/:id/status-history)
      const history = await call(`/sessions/${sessionForMissed.id}/status-history`, {
        token: partnerAToken,
      });
      assert.equal(history.status, 200);
      assert.equal(history.data.items.length, 2);
      assert.deepEqual(
        history.data.items.map((h) => [h.previousStatus, h.newStatus, h.changedById]),
        [
          [null, 'CONFIRMED', partnerAId],
          ['CONFIRMED', 'MISSED', adminId],
        ],
      );
    });

    await t.test('só usuárias autorizadas atualizam a sessão; parceira não modifica nem consulta histórico da agenda de outra profissional', async () => {
      // Sem token -> 401
      const unauth = await call(`/sessions/${partnerASessionId}/status`, {
        method: 'PATCH',
        body: { status: 'MISSED' },
      });
      assert.equal(unauth.status, 401);

      // Parceira A tenta alterar sessão da Administradora -> 403 FORBIDDEN
      const partnerOnAdmin = await call(`/sessions/${adminSessionId}/status`, {
        method: 'PATCH',
        token: partnerAToken,
        body: { status: 'COMPLETED' },
      });
      assert.equal(partnerOnAdmin.status, 403);
      assert.equal(partnerOnAdmin.data.error.code, 'FORBIDDEN');

      // Parceira B tenta alterar sessão da Parceira A -> 403 FORBIDDEN
      const partnerBOnPartnerA = await call(`/sessions/${partnerASessionId}/status`, {
        method: 'PATCH',
        token: partnerBToken,
        body: { status: 'CANCELLED' },
      });
      assert.equal(partnerBOnPartnerA.status, 403);
      assert.equal(partnerBOnPartnerA.data.error.code, 'FORBIDDEN');

      // Parceira B tenta consultar histórico de mudança de status da Parceira A -> 403 FORBIDDEN
      const partnerBHistory = await call(`/sessions/${partnerASessionId}/status-history`, {
        token: partnerBToken,
      });
      assert.equal(partnerBHistory.status, 403);

      // Confirma no banco que a sessão da Administradora permaneceu CONFIRMED e a da Parceira A permaneceu COMPLETED
      const adminInDb = await prisma.session.findUnique({ where: { id: adminSessionId } });
      const partnerAInDb = await prisma.session.findUnique({ where: { id: partnerASessionId } });
      assert.equal(adminInDb.status, 'CONFIRMED');
      assert.equal(partnerAInDb.status, 'COMPLETED');
    });
  } finally {
    await prisma.session.deleteMany({
      where: { professionalId: { in: [adminId, partnerAId, partnerBId] } },
    });
    await prisma.patient.deleteMany({
      where: { id: patientId },
    });
    await prisma.account.deleteMany({
      where: { professionalId: { in: [adminId, partnerAId, partnerBId] } },
    });
    await prisma.professional.deleteMany({
      where: { id: { in: [adminId, partnerAId, partnerBId] } },
    });
    await app.close();
  }
});
