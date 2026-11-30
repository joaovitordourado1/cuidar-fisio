const { test: testar } = require('node:test');
const verificar = require('node:assert/strict');
const { randomUUID: gerarUuid } = require('node:crypto');
require('reflect-metadata');
const argon2 = require('argon2');

const urlBancoTeste = process.env.DATABASE_URL_TEST;
if (!urlBancoTeste) throw new Error('Defina DATABASE_URL_TEST para o banco local isolado cuidar_test.');
const enderecoBanco = new URL(urlBancoTeste);
if (!['localhost', '127.0.0.1', '[::1]'].includes(enderecoBanco.hostname) || enderecoBanco.pathname !== '/cuidar_test') {
  throw new Error('Os testes exigem o banco local isolado cuidar_test.');
}
process.env.DATABASE_URL = urlBancoTeste;

const { NestFactory } = require('@nestjs/core');
const { ModuloAplicacao } = require('../dist/app.module');
const { ServicoPrisma } = require('../dist/prisma/prisma.service');

testar('frequência: histórico paginado para atestado (US12), resumo semanal (US26) e totais da parceira sem valores financeiros (US23)', async (teste) => {
  const aplicacao = await NestFactory.create(ModuloAplicacao, { logger: false });
  aplicacao.setGlobalPrefix('api/v1');
  await aplicacao.listen(0, '127.0.0.1');
  const prisma = aplicacao.get(ServicoPrisma);
  const enderecoBase = `http://127.0.0.1:${aplicacao.getHttpServer().address().port}/api/v1`;

  const sufixo = gerarUuid();
  const senha = 'SenhaFicticia123!';
  const hashSenha = await argon2.hash(senha, { type: argon2.argon2id });
  const idAdministradora = gerarUuid();
  const idParceira = gerarUuid();
  const idOutraParceira = gerarUuid();
  const idPacientePrincipal = gerarUuid();
  const idPacienteSecundario = gerarUuid();

  const enderecoEmail = (perfil) => `${perfil}-relatorios-${sufixo}@example.test`;
  const requisitar = async (caminho, { method: metodo = 'GET', token, body: corpo } = {}) => {
    const resposta = await fetch(enderecoBase + caminho, {
      method: metodo,
      headers: {
        ...(corpo ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    });
    return { status: resposta.status, data: resposta.status === 204 ? null : await resposta.json() };
  };

  let tokenAdministradora;
  let tokenParceira;
  let tokenOutraParceira;

  try {
    await prisma.professional.createMany({
      data: [
        { id: idAdministradora, name: 'Paula Administradora', role: 'ADMIN' },
        { id: idParceira, name: 'Beatriz Parceira', role: 'PARTNER' },
        { id: idOutraParceira, name: 'Carla Outra Parceira', role: 'PARTNER' },
      ],
    });
    await prisma.account.createMany({
      data: [
        { email: enderecoEmail('admin'), passwordHash: hashSenha, professionalId: idAdministradora },
        { email: enderecoEmail('parceira'), passwordHash: hashSenha, professionalId: idParceira },
        { email: enderecoEmail('outra-parceira'), passwordHash: hashSenha, professionalId: idOutraParceira },
      ],
    });
    await prisma.patient.createMany({
      data: [
        { id: idPacientePrincipal, name: 'Helena Atestado' },
        { id: idPacienteSecundario, name: 'Miguel Ausente' },
      ],
    });

    tokenAdministradora = (
      await requisitar('/auth/login', {
        method: 'POST',
        body: { email: enderecoEmail('admin'), password: senha },
      })
    ).data.accessToken;
    tokenParceira = (
      await requisitar('/auth/login', {
        method: 'POST',
        body: { email: enderecoEmail('parceira'), password: senha },
      })
    ).data.accessToken;
    tokenOutraParceira = (
      await requisitar('/auth/login', {
        method: 'POST',
        body: { email: enderecoEmail('outra-parceira'), password: senha },
      })
    ).data.accessToken;

    // Semeia registros históricos diretamente no banco para simular presenças com mais de 90 dias, 180 dias e 2 anos atrás,
    // além de faltas (MISSED), desmarcações (CANCELLED) e agendamentos futuros (CONFIRMED) na semana de 2026-12-07..2026-12-11
    await prisma.session.createMany({
      data: [
        // Presença de 2 anos atrás (muito além de 90 dias)
        {
          id: gerarUuid(),
          patientId: idPacientePrincipal,
          professionalId: idAdministradora,
          startsAt: new Date('2024-05-10T11:00:00.000Z'), // 08:00 America/Fortaleza
          endsAt: new Date('2024-05-10T11:40:00.000Z'),
          timeZone: 'America/Fortaleza',
          status: 'COMPLETED',
        },
        // Presença de ~180 dias atrás (além da trava de 90 dias do Ágil)
        {
          id: gerarUuid(),
          patientId: idPacientePrincipal,
          professionalId: idAdministradora,
          startsAt: new Date('2026-05-15T11:00:00.000Z'),
          endsAt: new Date('2026-05-15T11:40:00.000Z'),
          timeZone: 'America/Fortaleza',
          status: 'COMPLETED',
        },
        // Presença na semana de referência (2027-03-09) com a Parceira
        {
          id: gerarUuid(),
          patientId: idPacientePrincipal,
          professionalId: idParceira,
          startsAt: new Date('2027-03-09T13:00:00.000Z'), // 10:00 America/Fortaleza
          endsAt: new Date('2027-03-09T13:40:00.000Z'),
          timeZone: 'America/Fortaleza',
          status: 'COMPLETED',
        },
        // Falta (MISSED) do paciente principal na mesma semana (NÃO pode entrar na lista de atestado!)
        {
          id: gerarUuid(),
          patientId: idPacientePrincipal,
          professionalId: idParceira,
          startsAt: new Date('2027-03-10T13:00:00.000Z'),
          endsAt: new Date('2027-03-10T13:40:00.000Z'),
          timeZone: 'America/Fortaleza',
          status: 'MISSED',
        },
        // Desmarcação (CANCELLED) do paciente principal (NÃO pode entrar na lista de atestado!)
        {
          id: gerarUuid(),
          patientId: idPacientePrincipal,
          professionalId: idAdministradora,
          startsAt: new Date('2027-03-11T13:00:00.000Z'),
          endsAt: new Date('2027-03-11T13:40:00.000Z'),
          timeZone: 'America/Fortaleza',
          status: 'CANCELLED',
        },
        // Agendamento futuro confirmado (CONFIRMED) do paciente principal (NÃO pode entrar na lista de atestado!)
        {
          id: gerarUuid(),
          patientId: idPacientePrincipal,
          professionalId: idAdministradora,
          startsAt: new Date('2027-03-12T13:00:00.000Z'),
          endsAt: new Date('2027-03-12T13:40:00.000Z'),
          timeZone: 'America/Fortaleza',
          status: 'CONFIRMED',
        },
        // Sessões do paciente secundário na mesma semana (1 realizado pela Admin, 1 falta com Admin, 1 desmarcação com Parceira)
        {
          id: gerarUuid(),
          patientId: idPacienteSecundario,
          professionalId: idAdministradora,
          startsAt: new Date('2027-03-08T14:00:00.000Z'),
          endsAt: new Date('2027-03-08T14:40:00.000Z'),
          timeZone: 'America/Fortaleza',
          status: 'COMPLETED',
        },
        {
          id: gerarUuid(),
          patientId: idPacienteSecundario,
          professionalId: idAdministradora,
          startsAt: new Date('2027-03-09T14:00:00.000Z'),
          endsAt: new Date('2027-03-09T14:40:00.000Z'),
          timeZone: 'America/Fortaleza',
          status: 'MISSED',
        },
        {
          id: gerarUuid(),
          patientId: idPacienteSecundario,
          professionalId: idParceira,
          startsAt: new Date('2027-03-11T15:00:00.000Z'),
          endsAt: new Date('2027-03-11T15:40:00.000Z'),
          timeZone: 'America/Fortaleza',
          status: 'CANCELLED',
        },
      ],
    });

    await teste.test('US12: histórico paginado inclui presenças antigas (> 90 dias) e exclui faltas, desmarcações e confirmados para atestado', async () => {
      // Página 1 com limit=2
      const pagina1 = await requisitar(
        `/patients/${idPacientePrincipal}/attendance-history?page=1&limit=2`,
        { token: tokenAdministradora },
      );
      verificar.equal(pagina1.status, 200);
      verificar.equal(pagina1.data.patientId, idPacientePrincipal);
      verificar.equal(pagina1.data.totalCompleted, 3);
      verificar.equal(pagina1.data.page, 1);
      verificar.equal(pagina1.data.limit, 2);
      verificar.equal(pagina1.data.hasMore, true);
      verificar.equal(pagina1.data.items.length, 2);
      verificar.ok(pagina1.data.items.every((item) => item.status === 'COMPLETED'));
      verificar.deepEqual(
        pagina1.data.items.map((item) => item.attendanceDate),
        ['2027-03-09', '2026-05-15'],
      );

      // Página 2 com limit=2 -> traz a presença de 2024 (2 anos atrás)
      const pagina2 = await requisitar(
        `/patients/${idPacientePrincipal}/attendance-history?page=2&limit=2`,
        { token: tokenAdministradora },
      );
      verificar.equal(pagina2.status, 200);
      verificar.equal(pagina2.data.hasMore, false);
      verificar.equal(pagina2.data.items.length, 1);
      verificar.equal(pagina2.data.items[0].attendanceDate, '2024-05-10');
      verificar.equal(pagina2.data.items[0].status, 'COMPLETED');

      // Filtro a partir de um dia selecionado (fromDate=2026-05-15) -> retorna apenas as presenças de 15/05/2026 em diante (2 presenças)
      const aPartirDeData = await requisitar(
        `/patients/${idPacientePrincipal}/attendance-history?fromDate=2026-05-15`,
        { token: tokenAdministradora },
      );
      verificar.equal(aPartirDeData.status, 200);
      verificar.equal(aPartirDeData.data.totalCompleted, 2);
      verificar.deepEqual(
        aPartirDeData.data.items.map((item) => item.attendanceDate),
        ['2027-03-09', '2026-05-15'],
      );

      // Filtro de um único dia específico (date=2027-03-09) -> retorna apenas a presença daquele dia
      const diaUnico = await requisitar(
        `/patients/${idPacientePrincipal}/attendance-history?date=2027-03-09`,
        { token: tokenAdministradora },
      );
      verificar.equal(diaUnico.status, 200);
      verificar.equal(diaUnico.data.totalCompleted, 1);
      verificar.equal(diaUnico.data.items[0].attendanceDate, '2027-03-09');

      // Parceira com vínculo ativo com o paciente principal pode consultar o histórico de presença para atestado
      const consultaParceiraVinculada = await requisitar(
        `/patients/${idPacientePrincipal}/attendance-history`,
        { token: tokenParceira },
      );
      verificar.equal(consultaParceiraVinculada.status, 200);
      verificar.equal(consultaParceiraVinculada.data.totalCompleted, 3);

      // Outra parceira sem vínculo com o paciente recebe 404 NOT_FOUND (não vaza existência)
      const consultaParceiraSemVinculo = await requisitar(
        `/patients/${idPacientePrincipal}/attendance-history`,
        { token: tokenOutraParceira },
      );
      verificar.equal(consultaParceiraSemVinculo.status, 404);
    });

    await teste.test('US26: resumo semanal separa realizados, faltas e desmarcações e lista pacientes ausentes na semana', async () => {
      // Semana de 2027-03-08 a 2027-03-14 (passando quarta-feira 2027-03-10)
      const resumoGeral = await requisitar(
        '/reports/weekly-summary?week=2027-03-10&timeZone=America/Fortaleza',
        { token: tokenAdministradora },
      );
      verificar.equal(resumoGeral.status, 200);
      verificar.equal(resumoGeral.data.weekStart, '2027-03-08');
      verificar.equal(resumoGeral.data.weekEnd, '2027-03-14');
      // Na semana temos: 2 COMPLETED, 2 MISSED, 2 CANCELLED, 1 CONFIRMED = 7 sessões
      verificar.deepEqual(resumoGeral.data.totals, {
        completed: 2,
        missed: 2,
        cancelled: 2,
        confirmed: 1,
        totalScheduled: 7,
      });
      verificar.equal(resumoGeral.data.absentPatients.length, 2);
      verificar.ok(
        resumoGeral.data.absentPatients.every(
          (p) => p.missedCount === 1 && p.cancelledCount === 1,
        ),
      );
    });

    await teste.test('US23: parceira consulta seus próprios totais semanais e mensais sem valores financeiros e não acessa totais de outra profissional', async () => {
      // Resumo semanal da Parceira (vê apenas as sessões dela na semana: 1 COMPLETED, 1 MISSED, 1 CANCELLED)
      const semanalParceira = await requisitar(
        '/reports/weekly-summary?week=2027-03-10&timeZone=America/Fortaleza',
        { token: tokenParceira },
      );
      verificar.equal(semanalParceira.status, 200);
      verificar.equal(semanalParceira.data.scope.professionalId, idParceira);
      verificar.deepEqual(semanalParceira.data.totals, {
        completed: 1,
        missed: 1,
        cancelled: 1,
        confirmed: 0,
        totalScheduled: 3,
      });

      // Resumo mensal da Parceira em 2027-03
      const mensalParceira = await requisitar(
        '/reports/monthly-summary?month=2027-03&timeZone=America/Fortaleza',
        { token: tokenParceira },
      );
      verificar.equal(mensalParceira.status, 200);
      verificar.equal(mensalParceira.data.month, '2027-03');
      verificar.equal(mensalParceira.data.scope.professionalId, idParceira);
      verificar.deepEqual(mensalParceira.data.totals, {
        completed: 1,
        missed: 1,
        cancelled: 1,
        confirmed: 0,
        totalScheduled: 3,
      });

      // Confirma que não há nenhum campo financeiro nos payloads de resumo semanal ou mensal
      const chavesProibidas = ['revenue', 'amount', 'price', 'value', 'commission', 'paid', 'cash', 'repasses'];
      for (const chave of chavesProibidas) {
        verificar.equal(chave in semanalParceira.data, false);
        verificar.equal(chave in semanalParceira.data.totals, false);
        verificar.equal(chave in mensalParceira.data, false);
        verificar.equal(chave in mensalParceira.data.totals, false);
      }

      // Parceira tentando consultar totais da Administradora recebe 403 FORBIDDEN
      const tentativaVerAdminSemanal = await requisitar(
        `/reports/weekly-summary?week=2027-03-10&professionalId=${idAdministradora}`,
        { token: tokenParceira },
      );
      verificar.equal(tentativaVerAdminSemanal.status, 403);

      const tentativaVerAdminMensal = await requisitar(
        `/reports/monthly-summary?month=2027-03&professionalId=${idAdministradora}`,
        { token: tokenParceira },
      );
      verificar.equal(tentativaVerAdminMensal.status, 403);
    });
  } finally {
    await prisma.session.deleteMany({
      where: { professionalId: { in: [idAdministradora, idParceira, idOutraParceira] } },
    });
    await prisma.patient.deleteMany({
      where: { id: { in: [idPacientePrincipal, idPacienteSecundario] } },
    });
    await prisma.account.deleteMany({
      where: { professionalId: { in: [idAdministradora, idParceira, idOutraParceira] } },
    });
    await prisma.professional.deleteMany({
      where: { id: { in: [idAdministradora, idParceira, idOutraParceira] } },
    });
    await aplicacao.close();
  }
});
