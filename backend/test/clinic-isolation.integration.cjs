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

test('isolamento independente entre clínicas (USER A vs USER B: parceiros, pacientes, agenda, prontuário, relatórios e financeiro)', async (t) => {
  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1');
  await app.listen(0, '127.0.0.1');
  const prisma = app.get(PrismaService);
  const base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`;

  const suffix = randomUUID().slice(0, 8);
  const nameSuffix = suffix.replace(/-/g, '').replace(/\d/g, (digit) => 'abcdefghij'[Number(digit)]);
  const adminProfessionalId = randomUUID();
  const createdProfessionalIds = [adminProfessionalId];
  const createdPatientIds = [];
  const password = 'SenhaForte123!';
  const sharedCpf = '52998224725';

  const call = async (path, { method = 'GET', token, body } = {}) => {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, data: response.status === 204 ? null : await response.json() };
  };

  try {
    const hash = await argon2.hash(password, { type: argon2.argon2id });
    await prisma.professional.create({
      data: { id: adminProfessionalId, name: 'Admin Multi-Clínica', role: 'ADMIN', clinicId: null },
    });
    await prisma.account.create({
      data: { username: `adm_mc_${suffix}`, passwordHash: hash, professionalId: adminProfessionalId },
    });

    const adminToken = (
      await call('/auth/login', { method: 'POST', body: { username: `adm_mc_${suffix}`, password } })
    ).data.accessToken;

    // 1. ADMIN cria duas clínicas independentes (USER A e USER B)
    const clinicA = await call('/users', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Clínica Alpha', username: `clinica_a_${suffix}`, password, role: 'USER' },
    });
    assert.equal(clinicA.status, 201);
    assert.equal(clinicA.data.clinicId, clinicA.data.professionalId);
    createdProfessionalIds.push(clinicA.data.professionalId);

    const clinicB = await call('/users', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Clínica Beta', username: `clinica_b_${suffix}`, password, role: 'USER' },
    });
    assert.equal(clinicB.status, 201);
    assert.equal(clinicB.data.clinicId, clinicB.data.professionalId);
    createdProfessionalIds.push(clinicB.data.professionalId);

    // ADMIN não pode criar PARTNER sem informar clinicId
    const partnerWithoutClinic = await call('/users', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Parceiro Sem Clínica', username: `par_sem_${suffix}`, password, role: 'PARTNER' },
    });
    assert.equal(partnerWithoutClinic.status, 400);

    // ADMIN pode criar PARTNER vinculando explicitamente à Clínica B
    const partnerB = await call('/users', {
      method: 'POST',
      token: adminToken,
      body: {
        name: 'Parceiro Beta',
        username: `par_b_${suffix}`,
        password,
        role: 'PARTNER',
        clinicId: clinicB.data.professionalId,
      },
    });
    assert.equal(partnerB.status, 201);
    assert.equal(partnerB.data.clinicId, clinicB.data.professionalId);
    assert.equal(partnerB.data.clinicName, 'Clínica Beta');
    createdProfessionalIds.push(partnerB.data.professionalId);

    const tokenA = (
      await call('/auth/login', { method: 'POST', body: { username: `clinica_a_${suffix}`, password } })
    ).data.accessToken;
    const tokenB = (
      await call('/auth/login', { method: 'POST', body: { username: `clinica_b_${suffix}`, password } })
    ).data.accessToken;
    const tokenPartnerB = (
      await call('/auth/login', { method: 'POST', body: { username: `par_b_${suffix}`, password } })
    ).data.accessToken;

    // USER A cria seu próprio parceiro (vinculado automaticamente à Clínica A)
    const partnerA = await call('/users', {
      method: 'POST',
      token: tokenA,
      body: { name: 'Parceiro Alpha', username: `par_a_${suffix}`, password, role: 'PARTNER' },
    });
    assert.equal(partnerA.status, 201);
    assert.equal(partnerA.data.clinicId, clinicA.data.professionalId);
    createdProfessionalIds.push(partnerA.data.professionalId);

    const tokenPartnerA = (
      await call('/auth/login', { method: 'POST', body: { username: `par_a_${suffix}`, password } })
    ).data.accessToken;

    await t.test('parceiros e catálogo de profissionais ficam isolados por clínica', async () => {
      const usersA = await call('/users', { token: tokenA });
      assert.equal(usersA.status, 200);
      assert.deepEqual(
        usersA.data.items.map((item) => item.id),
        [partnerA.data.id],
      );

      const usersB = await call('/users', { token: tokenB });
      assert.equal(usersB.status, 200);
      assert.deepEqual(
        usersB.data.items.map((item) => item.id),
        [partnerB.data.id],
      );

      // USER A não pode editar nem desativar parceiro da Clínica B
      assert.equal(
        (await call(`/users/${partnerB.data.id}`, { method: 'PATCH', token: tokenA, body: { name: 'Invadido' } })).status,
        404,
      );
      assert.equal(
        (await call(`/users/${partnerB.data.id}/status`, { method: 'PATCH', token: tokenA, body: { active: false } })).status,
        404,
      );

      // Catálogo /professionals retorna apenas profissionais da própria clínica
      const profsA = await call('/professionals', { token: tokenA });
      assert.equal(profsA.status, 200);
      assert.deepEqual(
        profsA.data.items.map((p) => p.id).sort(),
        [clinicA.data.professionalId, partnerA.data.professionalId].sort(),
      );

      const profsB = await call('/professionals', { token: tokenB });
      assert.equal(profsB.status, 200);
      assert.deepEqual(
        profsB.data.items.map((p) => p.id).sort(),
        [clinicB.data.professionalId, partnerB.data.professionalId].sort(),
      );
    });

    let patientAId;
    let patientBId;

    await t.test('pacientes e unicidade de CPF ficam isolados por clínica', async () => {
      const createdA = await call('/patients', {
        method: 'POST',
        token: tokenA,
        body: {
          name: `Paciente Alpha ${nameSuffix}`,
          birthDate: '1990-05-10',
          cpf: sharedCpf,
          phone: '(85) 99999-0001',
          address: 'Rua Alpha, 10',
          guardian: null,
        },
      });
      assert.equal(createdA.status, 201);
      patientAId = createdA.data.id;
      createdPatientIds.push(patientAId);

      // Mesma clínica rejeita CPF duplicado (409)
      const dupInA = await call('/patients', {
        method: 'POST',
        token: tokenA,
        body: {
          name: `Duplicado Alpha ${nameSuffix}`,
          birthDate: '1990-05-10',
          cpf: sharedCpf,
          phone: '(85) 99999-0002',
          address: 'Rua Alpha, 11',
          guardian: null,
        },
      });
      assert.equal(dupInA.status, 409);

      // Clínica B pode cadastrar paciente com o mesmo CPF sem colisão nem vazamento
      const createdB = await call('/patients', {
        method: 'POST',
        token: tokenB,
        body: {
          name: `Paciente Beta ${nameSuffix}`,
          birthDate: '1990-05-10',
          cpf: sharedCpf,
          phone: '(85) 99999-0003',
          address: 'Rua Beta, 20',
          guardian: null,
        },
      });
      assert.equal(createdB.status, 201);
      patientBId = createdB.data.id;
      createdPatientIds.push(patientBId);

      // Listagem, busca, consulta e edição são isoladas
      const listA = await call('/patients', { token: tokenA });
      assert.deepEqual(listA.data.items.map((p) => p.id), [patientAId]);

      const listPartnerA = await call('/patients', { token: tokenPartnerA });
      assert.deepEqual(listPartnerA.data.items.map((p) => p.id), [patientAId]);

      const searchA = await call('/patients/search', { method: 'POST', token: tokenA, body: { q: `Beta ${nameSuffix}` } });
      assert.equal(searchA.status, 200);
      assert.deepEqual(searchA.data.items, []);

      assert.equal((await call(`/patients/${patientBId}`, { token: tokenA })).status, 404);
      assert.equal((await call(`/patients/${patientBId}`, { token: tokenPartnerA })).status, 404);
      assert.equal(
        (await call(`/patients/${patientBId}`, { method: 'PATCH', token: tokenA, body: { phone: '85988887777' } })).status,
        404,
      );
    });

    await t.test('pacotes, agenda, prontuário, relatórios e financeiro não vazam entre clínicas', async () => {
      const pkgA = await call('/packages', {
        method: 'POST',
        token: tokenA,
        body: { patientId: patientAId, totalSessions: 8, coverageType: 'PRIVATE' },
      });
      assert.equal(pkgA.status, 201);

      // Clínica B não vê nem cria pacote para paciente da Clínica A
      assert.deepEqual((await call('/packages', { token: tokenB })).data.items, []);
      assert.equal((await call(`/packages/${pkgA.data.id}`, { token: tokenB })).status, 404);
      assert.equal(
        (await call('/packages', {
          method: 'POST',
          token: tokenB,
          body: { patientId: patientAId, totalSessions: 5, coverageType: 'PRIVATE' },
        })).status,
        400,
      );

      // Clínica A agenda atendimento; Clínica B não pode agendar usando paciente/profissional da Clínica A
      const startsAt = '2027-03-10T13:00:00-03:00';
      const endsAt = '2027-03-10T13:50:00-03:00';
      const sessionA = await call('/sessions', {
        method: 'POST',
        token: tokenA,
        body: {
          patientId: patientAId,
          professionalId: partnerA.data.professionalId,
          packageId: pkgA.data.id,
          startsAt,
          endsAt,
          timeZone: 'America/Fortaleza',
          serviceLocation: 'CLINIC',
        },
      });
      assert.equal(sessionA.status, 201);

      const crossSession = await call('/sessions', {
        method: 'POST',
        token: tokenB,
        body: {
          patientId: patientAId,
          professionalId: partnerB.data.professionalId,
          startsAt: '2027-03-10T14:00:00-03:00',
          endsAt: '2027-03-10T14:50:00-03:00',
          timeZone: 'America/Fortaleza',
          serviceLocation: 'CLINIC',
        },
      });
      assert.equal(crossSession.status, 400);

      // Clínica B não enxerga a sessão da Clínica A na agenda nem nos relatórios
      const sessionsB = await call('/sessions?week=2027-03-10&timeZone=America/Fortaleza', { token: tokenB });
      assert.equal(sessionsB.status, 200);
      assert.deepEqual(sessionsB.data.items, []);

      const weeklyB = await call('/reports/weekly-summary?week=2027-03-10&timeZone=America/Fortaleza', { token: tokenB });
      assert.equal(weeklyB.status, 200);
      assert.equal(weeklyB.data.totals.totalScheduled, 0);

      const monthlyB = await call('/reports/monthly-summary?month=2027-03&timeZone=America/Fortaleza', { token: tokenB });
      assert.equal(monthlyB.status, 200);
      assert.equal(monthlyB.data.totals.totalScheduled, 0);

      // Clínica B não consegue cancelar ou consultar histórico da sessão da Clínica A
      assert.equal((await call(`/sessions/${sessionA.data.id}/status-history`, { token: tokenB })).status, 404);
      assert.equal((await call(`/sessions/${sessionA.data.id}/cancel`, { method: 'POST', token: tokenB })).status, 404);

      // Avaliação e histórico do Paciente A ficam inacessíveis para Clínica B e Parceiro B
      const assessmentA = await call(`/patients/${patientAId}/assessments`, {
        method: 'POST',
        token: tokenA,
        body: {
          type: 'MOTOR',
          assessmentDate: '2026-12-01',
          complaint: 'Queixa privada Alpha',
          specific: { movement: 'Restrito' },
        },
      });
      assert.equal(assessmentA.status, 201);
      assert.equal((await call(`/patients/${patientAId}/assessments`, { token: tokenB })).status, 404);
      assert.equal((await call(`/patients/${patientAId}/assessments`, { token: tokenPartnerB })).status, 404);
      assert.equal((await call(`/patients/${patientAId}/attendance-history`, { token: tokenB })).status, 404);

      // Financeiro isolado entre Clínica A e Clínica B (inclusive mesma idempotencyKey!)
      const entryA = await call('/finance/entries', {
        method: 'POST',
        token: tokenA,
        body: {
          direction: 'RECEIVABLE',
          category: 'PATIENT_BILLING',
          description: 'Mensalidade Alpha',
          counterparty: 'Paciente Alpha',
          competenceMonth: '2026-12',
          dueDate: '2026-12-15',
          amountCents: 30000,
          patientId: patientAId,
          idempotencyKey: `idem-shared-${suffix}`,
        },
      });
      assert.equal(entryA.status, 201);

      const entryB = await call('/finance/entries', {
        method: 'POST',
        token: tokenB,
        body: {
          direction: 'RECEIVABLE',
          category: 'PATIENT_BILLING',
          description: 'Mensalidade Beta',
          counterparty: 'Paciente Beta',
          competenceMonth: '2026-12',
          dueDate: '2026-12-15',
          amountCents: 15000,
          patientId: patientBId,
          idempotencyKey: `idem-shared-${suffix}`,
        },
      });
      assert.equal(entryB.status, 201);
      assert.notEqual(entryB.data.id, entryA.data.id);

      const listFinA = await call('/finance/entries?competenceMonth=2026-12', { token: tokenA });
      assert.deepEqual(listFinA.data.items.map((e) => e.id), [entryA.data.id]);

      const listFinB = await call('/finance/entries?competenceMonth=2026-12', { token: tokenB });
      assert.deepEqual(listFinB.data.items.map((e) => e.id), [entryB.data.id]);

      const recB = await call('/finance?month=2026-12', { token: tokenB });
      assert.equal(recB.status, 200);
      assert.equal(recB.data.competence.expectedReceivablesCents, 15000);

      // Clínica B não pode liquidar título da Clínica A
      const settleCross = await call(`/finance/entries/${entryA.data.id}/settlements`, {
        method: 'POST',
        token: tokenB,
        body: { amountCents: 10000, settlementDate: '2026-12-15', paymentMethod: 'PIX' },
      });
      assert.equal(settleCross.status, 404);
    });
  } finally {
    await prisma.financialSettlement.deleteMany({
      where: { entry: { clinicId: { in: createdProfessionalIds } } },
    });
    await prisma.financialEntry.deleteMany({
      where: { clinicId: { in: createdProfessionalIds } },
    });
    await prisma.evolutionRevision.deleteMany({
      where: { evolution: { patientId: { in: createdPatientIds } } },
    });
    await prisma.evolution.deleteMany({
      where: { patientId: { in: createdPatientIds } },
    });
    await prisma.assessmentRevision.deleteMany({
      where: { assessment: { patientId: { in: createdPatientIds } } },
    });
    await prisma.assessment.deleteMany({
      where: { patientId: { in: createdPatientIds } },
    });
    await prisma.sessionPackageChange.deleteMany({
      where: { session: { patientId: { in: createdPatientIds } } },
    });
    await prisma.sessionStatusChange.deleteMany({
      where: { session: { patientId: { in: createdPatientIds } } },
    });
    await prisma.packageConsumption.deleteMany({
      where: { session: { patientId: { in: createdPatientIds } } },
    });
    await prisma.session.deleteMany({
      where: { patientId: { in: createdPatientIds } },
    });
    await prisma.sessionSeries.deleteMany({
      where: { patientId: { in: createdPatientIds } },
    });
    await prisma.package.deleteMany({
      where: { patientId: { in: createdPatientIds } },
    });
    await prisma.patient.deleteMany({
      where: { id: { in: createdPatientIds } },
    });
    await prisma.account.deleteMany({
      where: { professionalId: { in: createdProfessionalIds } },
    });
    await prisma.professional.deleteMany({
      where: { id: { in: createdProfessionalIds } },
    });
    await app.close();
  }
});
