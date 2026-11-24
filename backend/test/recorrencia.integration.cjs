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

testar('recorrência semanal (US05–US06): criação de 1 a 3 meses, preservação de histórico e relatório de conflitos', async (teste) => {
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
  const idPacienteA = gerarUuid();
  const idPacienteB = gerarUuid();
  const idPacoteA = gerarUuid();

  const enderecoEmail = (perfil) => `${perfil}-recorrencia-${sufixo}@example.test`;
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
  let serieUmMes;

  try {
    await prisma.professional.createMany({
      data: [
        { id: idAdministradora, name: 'Paula Administradora', role: 'ADMIN' },
        { id: idParceira, name: 'Beatriz Parceira', role: 'PARTNER' },
      ],
    });
    await prisma.account.createMany({
      data: [
        { email: enderecoEmail('admin'), passwordHash: hashSenha, professionalId: idAdministradora },
        { email: enderecoEmail('parceira'), passwordHash: hashSenha, professionalId: idParceira },
      ],
    });
    await prisma.patient.createMany({
      data: [
        { id: idPacienteA, name: 'Paciente Série A' },
        { id: idPacienteB, name: 'Paciente Série B' },
      ],
    });
    await prisma.package.create({
      data: { id: idPacoteA, patientId: idPacienteA, totalSessions: 10 },
    });

    tokenAdministradora = (await requisitar('/auth/login', { method: 'POST', body: { email: enderecoEmail('admin'), password: senha } })).data.accessToken;
    tokenParceira = (await requisitar('/auth/login', { method: 'POST', body: { email: enderecoEmail('parceira'), password: senha } })).data.accessToken;

    await teste.test('cria série semanal de 1 mês mantendo minuto de início (17h20) e duração (30m) em todas as ocorrências', async () => {
      // Parceira não pode criar série recorrente (apenas administradora, conforme US05)
      const parceiraBloqueada = await requisitar('/sessions/series', {
        method: 'POST',
        token: tokenParceira,
        body: {
          patientId: idPacienteA,
          professionalId: idParceira,
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:50:00-03:00',
          timeZone: 'America/Fortaleza',
          repeatMonths: 1,
        },
      });
      verificar.equal(parceiraBloqueada.status, 403);

      // Rejeita repeatMonths fora do intervalo 1..3
      const mesesInvalidos = await requisitar('/sessions/series', {
        method: 'POST',
        token: tokenAdministradora,
        body: {
          patientId: idPacienteA,
          professionalId: idAdministradora,
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:50:00-03:00',
          timeZone: 'America/Fortaleza',
          repeatMonths: 4,
        },
      });
      verificar.equal(mesesInvalidos.status, 400);
      verificar.ok(mesesInvalidos.data.error.details.some((detalhe) => detalhe.field === 'repeatMonths'));

      // Administradora cria série de 1 mês (terças-feiras de dezembro de 2026: 01, 08, 15, 22, 29 = 5 ocorrências)
      const criado = await requisitar('/sessions/series', {
        method: 'POST',
        token: tokenAdministradora,
        body: {
          patientId: idPacienteA,
          professionalId: idAdministradora,
          packageId: idPacoteA,
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:50:00-03:00',
          timeZone: 'America/Fortaleza',
          repeatMonths: 1,
        },
      });
      verificar.equal(criado.status, 201);
      verificar.ok(criado.data.seriesId);
      verificar.equal(criado.data.repeatMonths, 1);
      verificar.equal(criado.data.items.length, 5);

      const iniciosEsperadosUtc = [
        '2026-12-01T20:20:00.000Z',
        '2026-12-08T20:20:00.000Z',
        '2026-12-15T20:20:00.000Z',
        '2026-12-22T20:20:00.000Z',
        '2026-12-29T20:20:00.000Z',
      ];
      const finsEsperadosUtc = [
        '2026-12-01T20:50:00.000Z',
        '2026-12-08T20:50:00.000Z',
        '2026-12-15T20:50:00.000Z',
        '2026-12-22T20:50:00.000Z',
        '2026-12-29T20:50:00.000Z',
      ];
      criado.data.items.forEach((item, indice) => {
        verificar.equal(item.seriesId, criado.data.seriesId);
        verificar.equal(item.startsAt, iniciosEsperadosUtc[indice]);
        verificar.equal(item.endsAt, finsEsperadosUtc[indice]);
        verificar.equal(item.status, 'CONFIRMED');
      });
      serieUmMes = criado.data;
    });

    await teste.test('remarcar apenas uma ocorrência (SINGLE) não muda as outras; remarcação em série (THIS_AND_FUTURE) afeta as próximas sem reescrever atendimentos históricos', async () => {
      const [ocorrencia1, ocorrencia2, ocorrencia3, ocorrencia4, ocorrencia5] = serieUmMes.items;

      // 1) Marca a 1ª ocorrência (01/12) como COMPLETED (atendimento histórico já realizado)
      const primeiraOcorrenciaRealizada = await requisitar(`/sessions/${ocorrencia1.id}/status`, {
        method: 'PATCH',
        token: tokenAdministradora,
        body: { status: 'COMPLETED' },
      });
      verificar.equal(primeiraOcorrenciaRealizada.status, 200);
      verificar.equal(primeiraOcorrenciaRealizada.data.status, 'COMPLETED');

      // 2) Remarca SOMENTE a 2ª ocorrência (08/12) para 16h10–16h40 (scope: SINGLE)
      const remarcacaoIndividual = await requisitar(`/sessions/${ocorrencia2.id}`, {
        method: 'PATCH',
        token: tokenAdministradora,
        body: {
          startsAt: '2026-12-08T16:10:00-03:00',
          endsAt: '2026-12-08T16:40:00-03:00',
          scope: 'SINGLE',
        },
      });
      verificar.equal(remarcacaoIndividual.status, 200);
      verificar.equal(remarcacaoIndividual.data.startsAt, '2026-12-08T19:10:00.000Z');
      verificar.equal(remarcacaoIndividual.data.endsAt, '2026-12-08T19:40:00.000Z');

      // Verifica que occ1, occ3, occ4 e occ5 permaneceram inalteradas às 17h20–17h50
      const verificacaoAposIndividual = await prisma.session.findMany({
        where: { seriesId: serieUmMes.seriesId },
        orderBy: { startsAt: 'asc' },
      });
      verificar.equal(verificacaoAposIndividual[0].startsAt.toISOString(), '2026-12-01T20:20:00.000Z');
      verificar.equal(verificacaoAposIndividual[1].startsAt.toISOString(), '2026-12-08T19:10:00.000Z');
      verificar.equal(verificacaoAposIndividual[2].startsAt.toISOString(), '2026-12-15T20:20:00.000Z');
      verificar.equal(verificacaoAposIndividual[3].startsAt.toISOString(), '2026-12-22T20:20:00.000Z');
      verificar.equal(verificacaoAposIndividual[4].startsAt.toISOString(), '2026-12-29T20:20:00.000Z');

      // 3) Remarca em série a partir da 3ª ocorrência (15/12) para 18h05–18h50 (45m) com scope: THIS_AND_FUTURE
      const remarcacaoFutura = await requisitar(`/sessions/${ocorrencia3.id}`, {
        method: 'PATCH',
        token: tokenAdministradora,
        body: {
          startsAt: '2026-12-15T18:05:00-03:00',
          endsAt: '2026-12-15T18:50:00-03:00',
          scope: 'THIS_AND_FUTURE',
        },
      });
      verificar.equal(remarcacaoFutura.status, 200);
      verificar.equal(remarcacaoFutura.data.updatedItems.length, 3);

      // Mesmo usando scope: ALL a partir da 2ª ocorrência (08/12), a 1ª ocorrência histórica (COMPLETED em 01/12) NÃO é reescrita!
      const remarcacaoCompleta = await requisitar(`/sessions/${ocorrencia2.id}`, {
        method: 'PATCH',
        token: tokenAdministradora,
        body: {
          startsAt: '2026-12-08T17:20:00-03:00',
          endsAt: '2026-12-08T17:50:00-03:00',
          scope: 'ALL',
        },
      });
      verificar.equal(remarcacaoCompleta.status, 200);

      const estadoFinalDaSerie = await prisma.session.findMany({
        where: { seriesId: serieUmMes.seriesId },
        orderBy: { startsAt: 'asc' },
      });
      // occ1 (COMPLETED) intacta
      verificar.equal(estadoFinalDaSerie[0].id, ocorrencia1.id);
      verificar.equal(estadoFinalDaSerie[0].status, 'COMPLETED');
      verificar.equal(estadoFinalDaSerie[0].startsAt.toISOString(), '2026-12-01T20:20:00.000Z');
      verificar.equal(estadoFinalDaSerie[0].endsAt.toISOString(), '2026-12-01T20:50:00.000Z');

      // occ2..occ5 remarcadas para 17h20–17h50
      verificar.equal(estadoFinalDaSerie[1].id, ocorrencia2.id);
      verificar.equal(estadoFinalDaSerie[1].startsAt.toISOString(), '2026-12-08T20:20:00.000Z');
      verificar.equal(estadoFinalDaSerie[2].id, ocorrencia3.id);
      verificar.equal(estadoFinalDaSerie[2].startsAt.toISOString(), '2026-12-15T20:20:00.000Z');
      verificar.equal(estadoFinalDaSerie[3].id, ocorrencia4.id);
      verificar.equal(estadoFinalDaSerie[3].startsAt.toISOString(), '2026-12-22T20:20:00.000Z');
      verificar.equal(estadoFinalDaSerie[4].id, ocorrencia5.id);
      verificar.equal(estadoFinalDaSerie[4].startsAt.toISOString(), '2026-12-29T20:20:00.000Z');
    });

    await teste.test('criação de série detecta e informa todas as ocorrências conflitantes sem criar duplicatas silenciosas (atomicidade)', async () => {
      const quantidadeAntes = await prisma.session.count({ where: { professionalId: idAdministradora } });

      // Tenta criar série de 2 meses para patientBId às terças 17h40–18h10 (conflita com as 5 ocorrências de dezembro da série existente)
      const serieComConflito = await requisitar('/sessions/series', {
        method: 'POST',
        token: tokenAdministradora,
        body: {
          patientId: idPacienteB,
          professionalId: idAdministradora,
          startsAt: '2026-12-01T17:40:00-03:00',
          endsAt: '2026-12-01T18:10:00-03:00',
          timeZone: 'America/Fortaleza',
          repeatMonths: 2,
        },
      });
      verificar.equal(serieComConflito.status, 409);
      verificar.equal(serieComConflito.data.error.code, 'SCHEDULE_CONFLICT');
      // Deve listar exatamente as 5 ocorrências conflitantes de dezembro nos detalhes do erro
      verificar.equal(serieComConflito.data.error.details.length, 5);
      for (const detalhe of serieComConflito.data.error.details) {
        verificar.ok(detalhe.field.startsWith('occurrences['));
        verificar.ok(detalhe.startsAt);
        verificar.ok(detalhe.endsAt);
        verificar.ok(detalhe.conflictingSessionId);
      }

      // Garante que nenhuma sessão ou série parcial foi criada silenciosamente no banco
      const quantidadeDepois = await prisma.session.count({ where: { professionalId: idAdministradora } });
      verificar.equal(quantidadeDepois, quantidadeAntes);

      // Intervalo adjacente 17h50–18h20 por 3 meses é permitido sem conflito
      const serieAdjacenteTresMeses = await requisitar('/sessions/series', {
        method: 'POST',
        token: tokenAdministradora,
        body: {
          patientId: idPacienteB,
          professionalId: idAdministradora,
          startsAt: '2026-12-01T17:50:00-03:00',
          endsAt: '2026-12-01T18:20:00-03:00',
          timeZone: 'America/Fortaleza',
          repeatMonths: 3,
        },
      });
      verificar.equal(serieAdjacenteTresMeses.status, 201);
      verificar.equal(serieAdjacenteTresMeses.data.repeatMonths, 3);
      verificar.ok(serieAdjacenteTresMeses.data.items.length >= 12);
    });
  } finally {
    await prisma.session.deleteMany({
      where: { professionalId: { in: [idAdministradora, idParceira] } },
    });
    await prisma.sessionSeries.deleteMany({
      where: { professionalId: { in: [idAdministradora, idParceira] } },
    });
    await prisma.package.deleteMany({
      where: { id: idPacoteA },
    });
    await prisma.patient.deleteMany({
      where: { id: { in: [idPacienteA, idPacienteB] } },
    });
    await prisma.account.deleteMany({
      where: { professionalId: { in: [idAdministradora, idParceira] } },
    });
    await prisma.professional.deleteMany({
      where: { id: { in: [idAdministradora, idParceira] } },
    });
    await aplicacao.close();
  }
});
