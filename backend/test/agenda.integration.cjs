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

testar('agenda: consulta por semana e data, agendamento com duração variável, conflitos concorrentes e cancelamento', async (teste) => {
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
  const idPacienteA = gerarUuid();
  const idPacienteB = gerarUuid();
  const idPacoteA = gerarUuid();
  const idPacoteB = gerarUuid();

  const enderecoEmail = (perfil) => `${perfil}-agenda-${sufixo}@example.test`;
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
  let idAtendimentoPrincipal;

  try {
    await prisma.professional.createMany({
      data: [
        { id: idAdministradora, name: 'Paula Administradora', role: 'ADMIN' },
        { id: idParceira, name: 'Beatriz Parceira', role: 'PARTNER' },
        { id: idOutraParceira, name: 'Outra Parceira', role: 'PARTNER' },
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
        { id: idPacienteA, name: 'Helena Fictícia' },
        { id: idPacienteB, name: 'Miguel Fictício' },
      ],
    });
    await prisma.package.createMany({
      data: [
        { id: idPacoteA, patientId: idPacienteA, totalSessions: 10 },
        { id: idPacoteB, patientId: idPacienteB, totalSessions: 10 },
      ],
    });

    const loginAdministradora = await requisitar('/auth/login', { method: 'POST', body: { email: enderecoEmail('admin'), password: senha } });
    const loginParceira = await requisitar('/auth/login', { method: 'POST', body: { email: enderecoEmail('parceira'), password: senha } });
    verificar.equal(loginAdministradora.status, 200);
    verificar.equal(loginParceira.status, 200);
    tokenAdministradora = loginAdministradora.data.accessToken;
    tokenParceira = loginParceira.data.accessToken;

    await teste.test('cria sessão de 30 minutos (17h20–17h50) e rejeita intervalos inválidos', async () => {
      const intervaloInvertido = await requisitar('/sessions', {
        method: 'POST',
        token: tokenAdministradora,
        body: {
          patientId: idPacienteA,
          professionalId: idAdministradora,
          packageId: idPacoteA,
          startsAt: '2026-12-01T17:50:00-03:00',
          endsAt: '2026-12-01T17:20:00-03:00',
          timeZone: 'America/Fortaleza',
        },
      });
      verificar.equal(intervaloInvertido.status, 400);
      verificar.equal(intervaloInvertido.data.error.code, 'VALIDATION_ERROR');
      verificar.ok(intervaloInvertido.data.error.details.some((detalhe) => detalhe.field === 'endsAt'));

      const intervaloIgualInvalido = await requisitar('/sessions', {
        method: 'POST',
        token: tokenAdministradora,
        body: {
          patientId: idPacienteA,
          professionalId: idAdministradora,
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:20:00-03:00',
          timeZone: 'America/Fortaleza',
        },
      });
      verificar.equal(intervaloIgualInvalido.status, 400);
      verificar.equal(intervaloIgualInvalido.data.error.code, 'VALIDATION_ERROR');

      const dataPassadaInvalida = await requisitar('/sessions', {
        method: 'POST',
        token: tokenAdministradora,
        body: {
          patientId: idPacienteA,
          professionalId: idAdministradora,
          startsAt: '2020-01-10T10:00:00-03:00',
          endsAt: '2020-01-10T10:30:00-03:00',
          timeZone: 'America/Fortaleza',
        },
      });
      verificar.equal(dataPassadaInvalida.status, 400);
      verificar.equal(dataPassadaInvalida.data.error.code, 'VALIDATION_ERROR');
      verificar.ok(dataPassadaInvalida.data.error.details.some((detalhe) => detalhe.field === 'startsAt'));

      const pacoteDeOutroPaciente = await requisitar('/sessions', {
        method: 'POST',
        token: tokenAdministradora,
        body: {
          patientId: idPacienteA,
          professionalId: idAdministradora,
          packageId: idPacoteB,
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:50:00-03:00',
          timeZone: 'America/Fortaleza',
        },
      });
      verificar.equal(pacoteDeOutroPaciente.status, 400);
      verificar.ok(pacoteDeOutroPaciente.data.error.details.some((detalhe) => detalhe.field === 'packageId'));

      const criado = await requisitar('/sessions', {
        method: 'POST',
        token: tokenAdministradora,
        body: {
          patientId: idPacienteA,
          professionalId: idAdministradora,
          packageId: idPacoteA,
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:50:00-03:00',
          timeZone: 'America/Fortaleza',
        },
      });
      verificar.equal(criado.status, 201);
      verificar.equal(criado.data.startsAt, '2026-12-01T20:20:00.000Z');
      verificar.equal(criado.data.endsAt, '2026-12-01T20:50:00.000Z');
      verificar.equal(criado.data.status, 'CONFIRMED');
      idAtendimentoPrincipal = criado.data.id;
    });

    await teste.test('intervalo semiaberto [início, fim): 17h40–18h10 conflita (409) e 17h50–18h20 é permitido (201)', async () => {
      const sobreposto = await requisitar('/sessions', {
        method: 'POST',
        token: tokenAdministradora,
        body: {
          patientId: idPacienteB,
          professionalId: idAdministradora,
          startsAt: '2026-12-01T17:40:00-03:00',
          endsAt: '2026-12-01T18:10:00-03:00',
          timeZone: 'America/Fortaleza',
        },
      });
      verificar.equal(sobreposto.status, 409);
      verificar.equal(sobreposto.data.error.code, 'SCHEDULE_CONFLICT');

      const adjacentePosterior = await requisitar('/sessions', {
        method: 'POST',
        token: tokenAdministradora,
        body: {
          patientId: idPacienteB,
          professionalId: idAdministradora,
          startsAt: '2026-12-01T17:50:00-03:00',
          endsAt: '2026-12-01T18:20:00-03:00',
          timeZone: 'America/Fortaleza',
        },
      });
      verificar.equal(adjacentePosterior.status, 201);
      verificar.equal(adjacentePosterior.data.startsAt, '2026-12-01T20:50:00.000Z');
      verificar.equal(adjacentePosterior.data.endsAt, '2026-12-01T21:20:00.000Z');

      // Outra profissional pode ocupar o mesmo horário 17h20–17h50 sem conflito
      const parceiraNoMesmoHorario = await requisitar('/sessions', {
        method: 'POST',
        token: tokenParceira,
        body: {
          patientId: idPacienteB,
          professionalId: idParceira,
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:50:00-03:00',
          timeZone: 'America/Fortaleza',
        },
      });
      verificar.equal(parceiraNoMesmoHorario.status, 201);
    });

    await teste.test('sessão pode ser remarcada para 17h20–17h50 e bloqueia remarcação para intervalo ocupado', async () => {
      // Remarca a sessão principal das 17h20–17h50 para 16h00–16h45
      const remarcadoParaFora = await requisitar(`/sessions/${idAtendimentoPrincipal}`, {
        method: 'PATCH',
        token: tokenAdministradora,
        body: {
          startsAt: '2026-12-01T16:00:00-03:00',
          endsAt: '2026-12-01T16:45:00-03:00',
        },
      });
      verificar.equal(remarcadoParaFora.status, 200);
      verificar.equal(remarcadoParaFora.data.startsAt, '2026-12-01T19:00:00.000Z');
      verificar.equal(remarcadoParaFora.data.endsAt, '2026-12-01T19:45:00.000Z');

      // Tenta remarcar para 17h40–18h10 (conflita com a sessão das 17h50–18h20)
      const conflitoNaRemarcacao = await requisitar(`/sessions/${idAtendimentoPrincipal}`, {
        method: 'PATCH',
        token: tokenAdministradora,
        body: {
          startsAt: '2026-12-01T17:40:00-03:00',
          endsAt: '2026-12-01T18:10:00-03:00',
        },
      });
      verificar.equal(conflitoNaRemarcacao.status, 409);
      verificar.equal(conflitoNaRemarcacao.data.error.code, 'SCHEDULE_CONFLICT');

      // Remarca de volta para 17h20–17h50 (adjacente às 17h50–18h20)
      const remarcadoDeVolta = await requisitar(`/sessions/${idAtendimentoPrincipal}`, {
        method: 'PATCH',
        token: tokenAdministradora,
        body: {
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:50:00-03:00',
        },
      });
      verificar.equal(remarcadoDeVolta.status, 200);
      verificar.equal(remarcadoDeVolta.data.startsAt, '2026-12-01T20:20:00.000Z');
      verificar.equal(remarcadoDeVolta.data.endsAt, '2026-12-01T20:50:00.000Z');
    });

    await teste.test('consulta por semana, data e intervalo retorna apenas sessões autorizadas para o perfil', async () => {
      // Consulta por período semiaberto [from, to) como Parceira: vê apenas a própria agenda
      const intervaloDaParceira = await requisitar(
        '/sessions?from=2026-12-01T00:00:00-03:00&to=2026-12-02T00:00:00-03:00',
        { token: tokenParceira },
      );
      verificar.equal(intervaloDaParceira.status, 200);
      verificar.equal(intervaloDaParceira.data.items.length, 1);
      verificar.ok(intervaloDaParceira.data.items.every((sessao) => sessao.professionalId === idParceira));

      // Consulta por data (date=2026-12-01) como Parceira
      const diaDaParceira = await requisitar('/sessions?date=2026-12-01&timeZone=America/Fortaleza', {
        token: tokenParceira,
      });
      verificar.equal(diaDaParceira.status, 200);
      verificar.equal(diaDaParceira.data.items.length, 1);
      verificar.equal(diaDaParceira.data.items[0].professionalId, idParceira);

      // Consulta por semana (week=2026-12-03) como Administradora: vê todas as sessões da semana
      const semanaAdministradora = await requisitar('/sessions?week=2026-12-03&timeZone=America/Fortaleza', {
        token: tokenAdministradora,
      });
      verificar.equal(semanaAdministradora.status, 200);
      const idsCriados = semanaAdministradora.data.items.filter((sessao) =>
        [idAdministradora, idParceira].includes(sessao.professionalId),
      );
      verificar.equal(idsCriados.length, 3);

      // Parceira não pode consultar nem agendar nem alterar sessão de outra profissional
      const parceiraConsultandoAdministradora = await requisitar(
        `/sessions?date=2026-12-01&professionalId=${idAdministradora}`,
        { token: tokenParceira },
      );
      verificar.equal(parceiraConsultandoAdministradora.status, 403);
      verificar.equal(parceiraConsultandoAdministradora.data.error.code, 'FORBIDDEN');

      const parceiraCriandoParaAdministradora = await requisitar('/sessions', {
        method: 'POST',
        token: tokenParceira,
        body: {
          patientId: idPacienteA,
          professionalId: idAdministradora,
          startsAt: '2026-12-02T09:00:00-03:00',
          endsAt: '2026-12-02T09:30:00-03:00',
          timeZone: 'America/Fortaleza',
        },
      });
      verificar.equal(parceiraCriandoParaAdministradora.status, 403);

      const parceiraEditandoAtendimentoDaAdministradora = await requisitar(`/sessions/${idAtendimentoPrincipal}`, {
        method: 'PATCH',
        token: tokenParceira,
        body: {
          startsAt: '2026-12-02T10:00:00-03:00',
          endsAt: '2026-12-02T10:30:00-03:00',
        },
      });
      verificar.equal(parceiraEditandoAtendimentoDaAdministradora.status, 403);
    });

    await teste.test('protege contra gravações concorrentes no mesmo horário ou em intervalos sobrepostos', async () => {
      const requisicoesConcorrentes = Array.from({ length: 6 }, (_, indice) =>
        requisitar('/sessions', {
          method: 'POST',
          token: tokenAdministradora,
          body: {
            patientId: indice % 2 === 0 ? idPacienteA : idPacienteB,
            professionalId: idAdministradora,
            startsAt: indice % 2 === 0 ? '2026-12-03T17:20:00-03:00' : '2026-12-03T17:40:00-03:00',
            endsAt: indice % 2 === 0 ? '2026-12-03T17:50:00-03:00' : '2026-12-03T18:10:00-03:00',
            timeZone: 'America/Fortaleza',
          },
        }),
      );
      const respostas = await Promise.all(requisicoesConcorrentes);
      const quantidadeCriados = respostas.filter((resposta) => resposta.status === 201).length;
      const quantidadeConflitos = respostas.filter(
        (resposta) => resposta.status === 409 && resposta.data.error.code === 'SCHEDULE_CONFLICT',
      ).length;

      verificar.equal(quantidadeCriados, 1);
      verificar.equal(quantidadeConflitos, 5);
    });

    await teste.test('cancelar libera o intervalo para novo agendamento sem apagar o histórico', async () => {
      // Cancela a sessão de 2026-12-01 17h20–17h50 da administradora
      const cancelado = await requisitar(`/sessions/${idAtendimentoPrincipal}/status`, {
        method: 'PATCH',
        token: tokenAdministradora,
        body: { status: 'CANCELLED' },
      });
      verificar.equal(cancelado.status, 200);
      verificar.equal(cancelado.data.status, 'CANCELLED');

      // O intervalo 17h20–17h50 agora está livre para novo agendamento
      const substituto = await requisitar('/sessions', {
        method: 'POST',
        token: tokenAdministradora,
        body: {
          patientId: idPacienteB,
          professionalId: idAdministradora,
          startsAt: '2026-12-01T17:20:00-03:00',
          endsAt: '2026-12-01T17:50:00-03:00',
          timeZone: 'America/Fortaleza',
        },
      });
      verificar.equal(substituto.status, 201);

      // Ambas as sessões (a cancelada no histórico e a nova) permanecem armazenadas e visíveis na consulta do dia
      const historicoDoDia = await requisitar(
        `/sessions?date=2026-12-01&timeZone=America/Fortaleza&professionalId=${idAdministradora}`,
        { token: tokenAdministradora },
      );
      verificar.equal(historicoDoDia.status, 200);
      const canceladoNoHistorico = historicoDoDia.data.items.find((sessao) => sessao.id === idAtendimentoPrincipal);
      const substitutoNoHistorico = historicoDoDia.data.items.find((sessao) => sessao.id === substituto.data.id);
      verificar.ok(canceladoNoHistorico);
      verificar.equal(canceladoNoHistorico.status, 'CANCELLED');
      verificar.ok(substitutoNoHistorico);
      verificar.equal(substitutoNoHistorico.status, 'CONFIRMED');

      // Sessão cancelada (Desmarcado) também fica bloqueada contra novas alterações de status
      const reativacaoBloqueada = await requisitar(`/sessions/${idAtendimentoPrincipal}/status`, {
        method: 'PATCH',
        token: tokenAdministradora,
        body: { status: 'CONFIRMED' },
      });
      verificar.equal(reativacaoBloqueada.status, 400);
      verificar.equal(reativacaoBloqueada.data.error.code, 'VALIDATION_ERROR');
    });
  } finally {
    await prisma.session.deleteMany({
      where: { professionalId: { in: [idAdministradora, idParceira, idOutraParceira] } },
    });
    await prisma.package.deleteMany({
      where: { id: { in: [idPacoteA, idPacoteB] } },
    });
    await prisma.patient.deleteMany({
      where: { id: { in: [idPacienteA, idPacienteB] } },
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
