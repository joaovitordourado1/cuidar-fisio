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

test('frequência: histórico paginado para atestado (US12), resumo semanal (US26) e totais da parceira sem valores financeiros (US23)', async (t) => {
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
  const idPatientPrimary = generateUuid();
  const secondaryPatientId = generateUuid();

  const username = (role) => `${role}_rel_${suffix.slice(0, 12)}`;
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
  let otherPartnerToken;

  try {
    await prisma.professional.createMany({
      data: [
        { id: adminId, name: 'Paula Administradora', role: 'USER', clinicId: adminId },
        { id: idPartner, name: 'Beatriz Parceira', role: 'PARTNER', clinicId: adminId },
        { id: otherPartnerId, name: 'Carla Outra Parceira', role: 'PARTNER', clinicId: adminId },
      ],
    });
    await prisma.account.createMany({
      data: [
        { username: username('admin'), passwordHash: hashPassword, professionalId: adminId },
        { username: username('parceira'), passwordHash: hashPassword, professionalId: idPartner },
        { username: username('outra_parceira'), passwordHash: hashPassword, professionalId: otherPartnerId },
      ],
    });
    await prisma.patient.createMany({
      data: [
        { id: idPatientPrimary, clinicId: adminId, name: 'Helena Atestado' },
        { id: secondaryPatientId, clinicId: adminId, name: 'Miguel Ausente' },
      ],
    });

    adminToken = (
      await request('/auth/login', {
        method: 'POST',
        body: { username: username('admin'), password: password },
      })
    ).data.accessToken;
    tokenPartner = (
      await request('/auth/login', {
        method: 'POST',
        body: { username: username('parceira'), password: password },
      })
    ).data.accessToken;
    otherPartnerToken = (
      await request('/auth/login', {
        method: 'POST',
        body: { username: username('outra_parceira'), password: password },
      })
    ).data.accessToken;

    // Semeia registros históricos diretamente no banco para simular presenças com mais de 90 dias, 180 dias e 2 anos atrás,
    // além de faltas (MISSED), desmarcações (CANCELLED) e agendamentos futuros (CONFIRMED) na semana de 2026-12-07..2026-12-11
    await prisma.session.createMany({
      data: [
        // Presença de 2 anos atrás (muito além de 90 dias)
        {
          id: generateUuid(),
          patientId: idPatientPrimary,
          professionalId: adminId,
          startsAt: new Date('2024-05-10T11:00:00.000Z'), // 08:00 America/Fortaleza
          endsAt: new Date('2024-05-10T11:40:00.000Z'),
          timeZone: 'America/Fortaleza',
          status: 'COMPLETED',
        },
        // Presença de ~180 dias atrás (além da trava de 90 dias do Ágil)
        {
          id: generateUuid(),
          patientId: idPatientPrimary,
          professionalId: adminId,
          startsAt: new Date('2026-05-15T11:00:00.000Z'),
          endsAt: new Date('2026-05-15T11:40:00.000Z'),
          timeZone: 'America/Fortaleza',
          status: 'COMPLETED',
        },
        // Presença na semana de referência (2027-03-09) com a Parceira
        {
          id: generateUuid(),
          patientId: idPatientPrimary,
          professionalId: idPartner,
          startsAt: new Date('2027-03-09T13:00:00.000Z'), // 10:00 America/Fortaleza
          endsAt: new Date('2027-03-09T13:40:00.000Z'),
          timeZone: 'America/Fortaleza',
          status: 'COMPLETED',
        },
        // Falta (MISSED) do paciente principal na mesma semana (NÃO pode entrar na lista de atestado!)
        {
          id: generateUuid(),
          patientId: idPatientPrimary,
          professionalId: idPartner,
          startsAt: new Date('2027-03-10T13:00:00.000Z'),
          endsAt: new Date('2027-03-10T13:40:00.000Z'),
          timeZone: 'America/Fortaleza',
          status: 'MISSED',
        },
        // Desmarcação (CANCELLED) do paciente principal (NÃO pode entrar na lista de atestado!)
        {
          id: generateUuid(),
          patientId: idPatientPrimary,
          professionalId: adminId,
          startsAt: new Date('2027-03-11T13:00:00.000Z'),
          endsAt: new Date('2027-03-11T13:40:00.000Z'),
          timeZone: 'America/Fortaleza',
          status: 'CANCELLED',
        },
        // Agendamento futuro confirmado (CONFIRMED) do paciente principal (NÃO pode entrar na lista de atestado!)
        {
          id: generateUuid(),
          patientId: idPatientPrimary,
          professionalId: adminId,
          startsAt: new Date('2027-03-12T13:00:00.000Z'),
          endsAt: new Date('2027-03-12T13:40:00.000Z'),
          timeZone: 'America/Fortaleza',
          status: 'CONFIRMED',
        },
        // Sessões do paciente secundário na mesma semana (1 realizado pela Admin, 1 falta com Admin, 1 desmarcação com Parceira)
        {
          id: generateUuid(),
          patientId: secondaryPatientId,
          professionalId: adminId,
          startsAt: new Date('2027-03-08T14:00:00.000Z'),
          endsAt: new Date('2027-03-08T14:40:00.000Z'),
          timeZone: 'America/Fortaleza',
          status: 'COMPLETED',
        },
        {
          id: generateUuid(),
          patientId: secondaryPatientId,
          professionalId: adminId,
          startsAt: new Date('2027-03-09T14:00:00.000Z'),
          endsAt: new Date('2027-03-09T14:40:00.000Z'),
          timeZone: 'America/Fortaleza',
          status: 'MISSED',
        },
        {
          id: generateUuid(),
          patientId: secondaryPatientId,
          professionalId: idPartner,
          startsAt: new Date('2027-03-11T15:00:00.000Z'),
          endsAt: new Date('2027-03-11T15:40:00.000Z'),
          timeZone: 'America/Fortaleza',
          status: 'CANCELLED',
        },
      ],
    });

    await t.test('US12: histórico paginado inclui presenças antigas (> 90 dias) e exclui faltas, desmarcações e confirmados para atestado', async () => {
      // Página 1 com limit=2
      const page1 = await request(
        `/patients/${idPatientPrimary}/attendance-history?page=1&limit=2`,
        { token: adminToken },
      );
      check.equal(page1.status, 200);
      check.equal(page1.data.patientId, idPatientPrimary);
      check.equal(page1.data.totalCompleted, 3);
      check.equal(page1.data.page, 1);
      check.equal(page1.data.limit, 2);
      check.equal(page1.data.hasMore, true);
      check.equal(page1.data.items.length, 2);
      check.ok(page1.data.items.every((item) => item.status === 'COMPLETED'));
      check.deepEqual(
        page1.data.items.map((item) => item.attendanceDate),
        ['2027-03-09', '2026-05-15'],
      );

      // Página 2 com limit=2 -> traz a presença de 2024 (2 anos atrás)
      const page2 = await request(
        `/patients/${idPatientPrimary}/attendance-history?page=2&limit=2`,
        { token: adminToken },
      );
      check.equal(page2.status, 200);
      check.equal(page2.data.hasMore, false);
      check.equal(page2.data.items.length, 1);
      check.equal(page2.data.items[0].attendanceDate, '2024-05-10');
      check.equal(page2.data.items[0].status, 'COMPLETED');

      // Filtro a partir de um dia selecionado (fromDate=2026-05-15) -> retorna apenas as presenças de 15/05/2026 em diante (2 presenças)
      const fromDate = await request(
        `/patients/${idPatientPrimary}/attendance-history?fromDate=2026-05-15`,
        { token: adminToken },
      );
      check.equal(fromDate.status, 200);
      check.equal(fromDate.data.totalCompleted, 2);
      check.deepEqual(
        fromDate.data.items.map((item) => item.attendanceDate),
        ['2027-03-09', '2026-05-15'],
      );

      // Filtro de um único dia específico (date=2027-03-09) -> retorna apenas a presença daquele dia
      const singleDay = await request(
        `/patients/${idPatientPrimary}/attendance-history?date=2027-03-09`,
        { token: adminToken },
      );
      check.equal(singleDay.status, 200);
      check.equal(singleDay.data.totalCompleted, 1);
      check.equal(singleDay.data.items[0].attendanceDate, '2027-03-09');

      // Parceira com vínculo ativo com o paciente principal pode consultar o histórico de presença para atestado
      const linkedPartnerQuery = await request(
        `/patients/${idPatientPrimary}/attendance-history`,
        { token: tokenPartner },
      );
      check.equal(linkedPartnerQuery.status, 200);
      check.equal(linkedPartnerQuery.data.totalCompleted, 3);

      // Outra parceira sem vínculo com o paciente recebe 404 NOT_FOUND (não vaza existência)
      const queryPartnerWithoutRelationship = await request(
        `/patients/${idPatientPrimary}/attendance-history`,
        { token: otherPartnerToken },
      );
      check.equal(queryPartnerWithoutRelationship.status, 404);
    });

    await t.test('histórico completo paginado de sessões por paciente filtra por período, status e escopo', async () => {
      // Administradora vê todas as 6 sessões do paciente principal (3 COMPLETED, 1 MISSED, 1 CANCELLED, 1 CONFIRMED)
      const firstPage = await request(
        `/patients/${idPatientPrimary}/sessions?page=1&limit=4`,
        { token: adminToken },
      );
      check.equal(firstPage.status, 200);
      check.equal(firstPage.data.totalSessions, 6);
      check.equal(firstPage.data.items.length, 4);
      check.equal(firstPage.data.hasMore, true);

      const secondPage = await request(
        `/patients/${idPatientPrimary}/sessions?page=2&limit=4`,
        { token: adminToken },
      );
      check.equal(secondPage.status, 200);
      check.equal(secondPage.data.items.length, 2);
      check.equal(secondPage.data.hasMore, false);

      // Filtro por status MISSED
      const missedOnly = await request(
        `/patients/${idPatientPrimary}/sessions?status=MISSED`,
        { token: adminToken },
      );
      check.equal(missedOnly.status, 200);
      check.equal(missedOnly.data.totalSessions, 1);
      check.equal(missedOnly.data.items[0].status, 'MISSED');

      // Filtro por período (fromDate e toDate)
      const periodOnly = await request(
        `/patients/${idPatientPrimary}/sessions?fromDate=2027-03-08&toDate=2027-03-11`,
        { token: adminToken },
      );
      check.equal(periodOnly.status, 200);
      check.ok(periodOnly.data.items.every((item) => item.sessionDate >= '2027-03-08' && item.sessionDate <= '2027-03-11'));

      // Parceira vê apenas suas próprias sessões do paciente autorizado
      const partnerSessions = await request(
        `/patients/${idPatientPrimary}/sessions`,
        { token: tokenPartner },
      );
      check.equal(partnerSessions.status, 200);
      check.ok(partnerSessions.data.totalSessions > 0);
      check.ok(partnerSessions.data.items.every((item) => item.professional.id === idPartner));

      // Parceira sem vínculo recebe 404
      const forbiddenPartner = await request(
        `/patients/${idPatientPrimary}/sessions`,
        { token: otherPartnerToken },
      );
      check.equal(forbiddenPartner.status, 404);

      // Status inválido retorna 400
      const invalidStatus = await request(
        `/patients/${idPatientPrimary}/sessions?status=INVALID`,
        { token: adminToken },
      );
      check.equal(invalidStatus.status, 400);
    });

    await t.test('US26: resumo semanal separa realizados, faltas e desmarcações e lista pacientes ausentes na semana', async () => {
      // Semana de 2027-03-08 a 2027-03-14 (passando quarta-feira 2027-03-10)
      const overallSummary = await request(
        '/reports/weekly-summary?week=2027-03-10&timeZone=America/Fortaleza',
        { token: adminToken },
      );
      check.equal(overallSummary.status, 200);
      check.equal(overallSummary.data.weekStart, '2027-03-08');
      check.equal(overallSummary.data.weekEnd, '2027-03-14');
      // Na semana temos: 2 COMPLETED, 2 MISSED, 2 CANCELLED, 1 CONFIRMED = 7 sessões
      check.deepEqual(overallSummary.data.totals, {
        completed: 2,
        missed: 2,
        cancelled: 2,
        confirmed: 1,
        totalScheduled: 7,
      });
      check.equal(overallSummary.data.absentPatients.length, 2);
      check.ok(
        overallSummary.data.absentPatients.every(
          (p) => p.missedCount === 1 && p.cancelledCount === 1,
        ),
      );
    });

    await t.test('US23: parceira consulta seus próprios totais semanais e mensais sem valores financeiros e não acessa totais de outra profissional', async () => {
      // Resumo semanal da Parceira (vê apenas as sessões dela na semana: 1 COMPLETED, 1 MISSED, 1 CANCELLED)
      const weeklyPartner = await request(
        '/reports/weekly-summary?week=2027-03-10&timeZone=America/Fortaleza',
        { token: tokenPartner },
      );
      check.equal(weeklyPartner.status, 200);
      check.equal(weeklyPartner.data.scope.professionalId, idPartner);
      check.deepEqual(weeklyPartner.data.totals, {
        completed: 1,
        missed: 1,
        cancelled: 1,
        confirmed: 0,
        totalScheduled: 3,
      });

      // Resumo mensal da Parceira em 2027-03
      const monthlyPartner = await request(
        '/reports/monthly-summary?month=2027-03&timeZone=America/Fortaleza',
        { token: tokenPartner },
      );
      check.equal(monthlyPartner.status, 200);
      check.equal(monthlyPartner.data.month, '2027-03');
      check.equal(monthlyPartner.data.scope.professionalId, idPartner);
      check.deepEqual(monthlyPartner.data.totals, {
        completed: 1,
        missed: 1,
        cancelled: 1,
        confirmed: 0,
        totalScheduled: 3,
      });

      // Confirma que não há nenhum campo financeiro nos payloads de resumo semanal ou mensal
      const forbiddenKeys = ['revenue', 'amount', 'price', 'value', 'commission', 'paid', 'cash', 'repasses'];
      for (const key of forbiddenKeys) {
        check.equal(key in weeklyPartner.data, false);
        check.equal(key in weeklyPartner.data.totals, false);
        check.equal(key in monthlyPartner.data, false);
        check.equal(key in monthlyPartner.data.totals, false);
      }

      // Parceira tentando consultar totais da Administradora recebe 403 FORBIDDEN
      const attemptAdminWeekly = await request(
        `/reports/weekly-summary?week=2027-03-10&professionalId=${adminId}`,
        { token: tokenPartner },
      );
      check.equal(attemptAdminWeekly.status, 403);

      const attemptAdminMonthly = await request(
        `/reports/monthly-summary?month=2027-03&professionalId=${adminId}`,
        { token: tokenPartner },
      );
      check.equal(attemptAdminMonthly.status, 403);
    });
  } finally {
    await prisma.session.deleteMany({
      where: { professionalId: { in: [adminId, idPartner, otherPartnerId] } },
    });
    await prisma.patient.deleteMany({
      where: { id: { in: [idPatientPrimary, secondaryPatientId] } },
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
