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
const { ServicoRegrasAgenda } = require('../dist/agenda/agenda-regras.service');
const { ServicoConflitosAgenda } = require('../dist/agenda/agenda-conflitos.service');

testar('frequência e status (US07): distingue os 4 status, registra autoria da mudança, protege escopo e retorna na consulta', async (teste) => {
  const aplicacao = await NestFactory.create(ModuloAplicacao, { logger: false });
  aplicacao.setGlobalPrefix('api/v1');
  await aplicacao.listen(0, '127.0.0.1');
  const prisma = aplicacao.get(ServicoPrisma);
  const enderecoBase = `http://127.0.0.1:${aplicacao.getHttpServer().address().port}/api/v1`;

  const sufixo = gerarUuid();
  const senha = 'SenhaFicticia123!';
  const hashSenha = await argon2.hash(senha, { type: argon2.argon2id });
  const idAdministradora = gerarUuid();
  const idParceiraA = gerarUuid();
  const idParceiraB = gerarUuid();
  const idPaciente = gerarUuid();
  const dataFutura = (dia, horario) => `${new Date().getUTCFullYear() + 2}-12-${dia}T${horario}:00-03:00`;

  const enderecoEmail = (perfil) => `${perfil}-status-${sufixo}@example.test`;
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
  let tokenParceiraA;
  let tokenParceiraB;
  let idAtendimentoParceiraA;
  let idAtendimentoAdministradora;

  try {
    await prisma.professional.createMany({
      data: [
        { id: idAdministradora, name: 'Paula Administradora', role: 'ADMIN' },
        { id: idParceiraA, name: 'Beatriz Parceira A', role: 'PARTNER' },
        { id: idParceiraB, name: 'Carla Parceira B', role: 'PARTNER' },
      ],
    });
    await prisma.account.createMany({
      data: [
        { email: enderecoEmail('admin'), passwordHash: hashSenha, professionalId: idAdministradora },
        { email: enderecoEmail('parceira-a'), passwordHash: hashSenha, professionalId: idParceiraA },
        { email: enderecoEmail('parceira-b'), passwordHash: hashSenha, professionalId: idParceiraB },
      ],
    });
    await prisma.patient.create({
      data: { id: idPaciente, name: 'Paciente Frequência' },
    });

    tokenAdministradora = (await requisitar('/auth/login', { method: 'POST', body: { email: enderecoEmail('admin'), password: senha } })).data.accessToken;
    tokenParceiraA = (await requisitar('/auth/login', { method: 'POST', body: { email: enderecoEmail('parceira-a'), password: senha } })).data.accessToken;
    tokenParceiraB = (await requisitar('/auth/login', { method: 'POST', body: { email: enderecoEmail('parceira-b'), password: senha } })).data.accessToken;

    await teste.test('cria sessões iniciando como CONFIRMED com registro de quem criou', async () => {
      const atendimentoParceira = await requisitar('/sessions', {
        method: 'POST',
        token: tokenParceiraA,
        body: {
          patientId: idPaciente,
          professionalId: idParceiraA,
          startsAt: '2026-12-10T09:00:00-03:00',
          endsAt: '2026-12-10T09:40:00-03:00',
          timeZone: 'America/Fortaleza',
        },
      });
      verificar.equal(atendimentoParceira.status, 201);
      verificar.equal(atendimentoParceira.data.status, 'CONFIRMED');
      verificar.equal(atendimentoParceira.data.statusUpdatedById, idParceiraA);
      verificar.ok(atendimentoParceira.data.statusUpdatedAt);
      idAtendimentoParceiraA = atendimentoParceira.data.id;

      const atendimentoAdministradora = await requisitar('/sessions', {
        method: 'POST',
        token: tokenAdministradora,
        body: {
          patientId: idPaciente,
          professionalId: idAdministradora,
          startsAt: '2026-12-10T10:00:00-03:00',
          endsAt: '2026-12-10T10:40:00-03:00',
          timeZone: 'America/Fortaleza',
        },
      });
      verificar.equal(atendimentoAdministradora.status, 201);
      verificar.equal(atendimentoAdministradora.data.status, 'CONFIRMED');
      verificar.equal(atendimentoAdministradora.data.statusUpdatedById, idAdministradora);
      idAtendimentoAdministradora = atendimentoAdministradora.data.id;
    });

    await teste.test('distingue CONFIRMED, COMPLETED, MISSED e CANCELLED, registra quem fez cada mudança, bloqueia alterações posteriores e retorna na consulta', async () => {
      // Rejeita status desconhecido com 400 VALIDATION_ERROR
      const statusInvalido = await requisitar(`/sessions/${idAtendimentoParceiraA}/status`, {
        method: 'PATCH',
        token: tokenParceiraA,
        body: { status: 'UNKNOWN_STATUS' },
      });
      verificar.equal(statusInvalido.status, 400);
      verificar.equal(statusInvalido.data.error.code, 'VALIDATION_ERROR');

      // Cria mais duas sessões para a Parceira A para testar os 3 desfechos finais (COMPLETED, MISSED e CANCELLED)
      const atendimentoParaFalta = (
        await requisitar('/sessions', {
          method: 'POST',
          token: tokenParceiraA,
          body: {
            patientId: idPaciente,
            professionalId: idParceiraA,
            startsAt: '2026-12-10T11:00:00-03:00',
            endsAt: '2026-12-10T11:40:00-03:00',
            timeZone: 'America/Fortaleza',
          },
        })
      ).data;

      const atendimentoParaCancelamento = (
        await requisitar('/sessions', {
          method: 'POST',
          token: tokenParceiraA,
          body: {
            patientId: idPaciente,
            professionalId: idParceiraA,
            startsAt: '2026-12-10T14:00:00-03:00',
            endsAt: '2026-12-10T14:40:00-03:00',
            timeZone: 'America/Fortaleza',
          },
        })
      ).data;

      // 1) Sessão 1: Parceira A marca como COMPLETED (Realizado) -> fica bloqueada
      const realizado = await requisitar(`/sessions/${idAtendimentoParceiraA}/status`, {
        method: 'PATCH',
        token: tokenParceiraA,
        body: { status: 'COMPLETED' },
      });
      verificar.equal(realizado.status, 200);
      verificar.equal(realizado.data.status, 'COMPLETED');
      verificar.equal(realizado.data.statusUpdatedById, idParceiraA);

      // 2) Sessão 2: Administradora marca como MISSED (Faltou) -> registra que foi a Administradora e fica bloqueada
      const faltaRegistradaPelaAdministradora = await requisitar(`/sessions/${atendimentoParaFalta.id}/status`, {
        method: 'PATCH',
        token: tokenAdministradora,
        body: { status: 'MISSED' },
      });
      verificar.equal(faltaRegistradaPelaAdministradora.status, 200);
      verificar.equal(faltaRegistradaPelaAdministradora.data.status, 'MISSED');
      verificar.equal(faltaRegistradaPelaAdministradora.data.statusUpdatedById, idAdministradora);

      // 3) Sessão 3: Parceira A marca como CANCELLED (Desmarcado) -> fica bloqueada
      const canceladoPelaParceira = await requisitar(`/sessions/${atendimentoParaCancelamento.id}/status`, {
        method: 'PATCH',
        token: tokenParceiraA,
        body: { status: 'CANCELLED' },
      });
      verificar.equal(canceladoPelaParceira.status, 200);
      verificar.equal(canceladoPelaParceira.data.status, 'CANCELLED');
      verificar.equal(canceladoPelaParceira.data.statusUpdatedById, idParceiraA);

      // 4) Verifica que NENHUMA das 3 sessões finalizadas (COMPLETED, MISSED, CANCELLED) pode ter status alterado, ser cancelada ou remarcada
      for (const idAtendimentoEncerrado of [idAtendimentoParceiraA, atendimentoParaFalta.id, atendimentoParaCancelamento.id]) {
        for (const proximoStatus of ['CONFIRMED', 'COMPLETED', 'MISSED', 'CANCELLED']) {
          const alteracaoStatusBloqueada = await requisitar(`/sessions/${idAtendimentoEncerrado}/status`, {
            method: 'PATCH',
            token: tokenAdministradora,
            body: { status: proximoStatus },
          });
          verificar.equal(alteracaoStatusBloqueada.status, 400);
          verificar.equal(alteracaoStatusBloqueada.data.error.code, 'VALIDATION_ERROR');
        }
        const cancelamentoBloqueado = await requisitar(`/sessions/${idAtendimentoEncerrado}/cancel`, {
          method: 'POST',
          token: tokenAdministradora,
        });
        verificar.equal(cancelamentoBloqueado.status, 400);

        const remarcacaoBloqueada = await requisitar(`/sessions/${idAtendimentoEncerrado}`, {
          method: 'PATCH',
          token: tokenAdministradora,
          body: {
            startsAt: '2026-12-10T16:00:00-03:00',
            endsAt: '2026-12-10T16:40:00-03:00',
          },
        });
        verificar.equal(remarcacaoBloqueada.status, 400);
      }

      // 5) Verifica que os 3 status persistem e voltam na consulta da agenda (GET /sessions)
      const listaAgenda = await requisitar('/sessions?date=2026-12-10&timeZone=America/Fortaleza', {
        token: tokenParceiraA,
      });
      verificar.equal(listaAgenda.status, 200);
      verificar.equal(listaAgenda.data.items.length, 3);
      verificar.deepEqual(
        listaAgenda.data.items.map((sessao) => [sessao.id, sessao.status, sessao.statusUpdatedById]),
        [
          [idAtendimentoParceiraA, 'COMPLETED', idParceiraA],
          [atendimentoParaFalta.id, 'MISSED', idAdministradora],
          [atendimentoParaCancelamento.id, 'CANCELLED', idParceiraA],
        ],
      );

      // 6) Verifica a trilha de auditoria (GET /sessions/:id/status-history)
      const historico = await requisitar(`/sessions/${atendimentoParaFalta.id}/status-history`, {
        token: tokenParceiraA,
      });
      verificar.equal(historico.status, 200);
      verificar.equal(historico.data.items.length, 2);
      verificar.deepEqual(
        historico.data.items.map((alteracao) => [alteracao.previousStatus, alteracao.newStatus, alteracao.changedById]),
        [
          [null, 'CONFIRMED', idParceiraA],
          ['CONFIRMED', 'MISSED', idAdministradora],
        ],
      );
    });

    await teste.test('mudanças simultâneas não sobrescrevem um atendimento encerrado nem duplicam a auditoria', async () => {
      const criada = await requisitar('/sessions', {
        method: 'POST', token: tokenAdministradora,
        body: { patientId: idPaciente, professionalId: idAdministradora, startsAt: dataFutura('11', '10:00'),
          endsAt: dataFutura('11', '10:40'), timeZone: 'America/Fortaleza' },
      });
      verificar.equal(criada.status, 201);
      const regras = aplicacao.get(ServicoRegrasAgenda);
      const buscarOriginal = regras.buscarAtendimentoAutorizado;
      let leituras = 0;
      let liberar;
      const barreira = new Promise((resolver) => { liberar = resolver; });
      regras.buscarAtendimentoAutorizado = async function (...argumentos) {
        const sessao = await buscarOriginal.apply(this, argumentos);
        if (argumentos[1] === criada.data.id) {
          leituras++;
          if (leituras === 2) liberar();
          await barreira;
        }
        return sessao;
      };
      try {
        const respostas = await Promise.all(['COMPLETED', 'CANCELLED'].map((status) =>
          requisitar(`/sessions/${criada.data.id}/status`, { method: 'PATCH', token: tokenAdministradora, body: { status } })));
        verificar.deepEqual(respostas.map((resposta) => resposta.status).sort(), [200, 409]);
        const historico = await prisma.sessionStatusChange.findMany({ where: { sessionId: criada.data.id }, orderBy: { changedAt: 'asc' } });
        verificar.equal(historico.length, 2);
        verificar.equal(historico[1].previousStatus, 'CONFIRMED');
        verificar.equal(historico[1].newStatus, respostas.find((resposta) => resposta.status === 200).data.status);
      } finally {
        regras.buscarAtendimentoAutorizado = buscarOriginal;
      }
    });

    await teste.test('remarcação não altera atendimento encerrado durante a operação', async () => {
      const criada = await requisitar('/sessions', { method: 'POST', token: tokenAdministradora,
        body: { patientId: idPaciente, professionalId: idAdministradora, startsAt: dataFutura('11', '11:00'),
          endsAt: dataFutura('11', '11:40'), timeZone: 'America/Fortaleza' } });
      verificar.equal(criada.status, 201);
      const regras = aplicacao.get(ServicoRegrasAgenda);
      const buscarOriginal = regras.buscarAtendimentoAutorizado;
      let avisarLeitura, continuar;
      const leitura = new Promise((resolver) => { avisarLeitura = resolver; });
      const espera = new Promise((resolver) => { continuar = resolver; });
      let pausou = false;
      regras.buscarAtendimentoAutorizado = async function (...argumentos) {
        const sessao = await buscarOriginal.apply(this, argumentos);
        if (argumentos[1] === criada.data.id && !pausou) {
          pausou = true;
          avisarLeitura();
          await espera;
        }
        return sessao;
      };
      try {
        const remarcacao = requisitar(`/sessions/${criada.data.id}`, { method: 'PATCH', token: tokenAdministradora,
          body: { startsAt: dataFutura('11', '12:00'), endsAt: dataFutura('11', '12:40') } });
        await leitura;
        const encerramento = await requisitar(`/sessions/${criada.data.id}/status`, { method: 'PATCH', token: tokenAdministradora, body: { status: 'COMPLETED' } });
        continuar();
        verificar.equal(encerramento.status, 200);
        verificar.equal((await remarcacao).status, 409);
        const resultado = await prisma.session.findUnique({ where: { id: criada.data.id } });
        verificar.equal(resultado.status, 'COMPLETED');
        verificar.equal(resultado.startsAt.toISOString(), criada.data.startsAt);
      } finally {
        continuar();
        regras.buscarAtendimentoAutorizado = buscarOriginal;
      }
    });

    await teste.test('remarcação de série é revertida se uma ocorrência for encerrada em paralelo', async () => {
      const criada = await requisitar('/sessions/series', { method: 'POST', token: tokenAdministradora,
        body: { patientId: idPaciente, professionalId: idAdministradora, startsAt: dataFutura('15', '10:00'),
          endsAt: dataFutura('15', '10:40'), timeZone: 'America/Fortaleza', repeatMonths: 1 } });
      verificar.equal(criada.status, 201);
      const conflitos = aplicacao.get(ServicoConflitosAgenda);
      const verificarOriginal = conflitos.verificarConflitos;
      let avisarVerificacao, continuar;
      const verificacao = new Promise((resolver) => { avisarVerificacao = resolver; });
      const espera = new Promise((resolver) => { continuar = resolver; });
      let pausou = false;
      conflitos.verificarConflitos = async function (...argumentos) {
        await verificarOriginal.apply(this, argumentos);
        if (argumentos[1].length > 1 && !pausou) {
          pausou = true;
          avisarVerificacao();
          await espera;
        }
      };
      try {
        const remarcacao = requisitar(`/sessions/${criada.data.items[0].id}`, { method: 'PATCH', token: tokenAdministradora,
          body: { startsAt: dataFutura('15', '11:00'), endsAt: dataFutura('15', '11:40'), scope: 'THIS_AND_FUTURE' } });
        await verificacao;
        const encerramento = await requisitar(`/sessions/${criada.data.items[1].id}/status`, { method: 'PATCH', token: tokenAdministradora, body: { status: 'COMPLETED' } });
        continuar();
        verificar.equal(encerramento.status, 200);
        verificar.equal((await remarcacao).status, 409);
        const sessoes = await prisma.session.findMany({ where: { seriesId: criada.data.seriesId }, orderBy: { startsAt: 'asc' } });
        verificar.deepEqual(sessoes.map((sessao) => sessao.startsAt.toISOString()), criada.data.items.map((sessao) => sessao.startsAt));
        verificar.equal(sessoes[1].status, 'COMPLETED');
      } finally {
        continuar();
        conflitos.verificarConflitos = verificarOriginal;
      }
    });

    await teste.test('cancelamento de série é revertido se uma ocorrência for encerrada em paralelo', async () => {
      const criada = await requisitar('/sessions/series', { method: 'POST', token: tokenAdministradora,
        body: { patientId: idPaciente, professionalId: idAdministradora, startsAt: dataFutura('15', '12:00'),
          endsAt: dataFutura('15', '12:40'), timeZone: 'America/Fortaleza', repeatMonths: 1 } });
      verificar.equal(criada.status, 201);
      const executarOriginal = prisma.$transaction;
      let avisarTransacao, continuar;
      const transacaoIniciada = new Promise((resolver) => { avisarTransacao = resolver; });
      const espera = new Promise((resolver) => { continuar = resolver; });
      let pausou = false;
      prisma.$transaction = async function (...argumentos) {
        if (!pausou) {
          pausou = true;
          avisarTransacao();
          await espera;
        }
        return executarOriginal.apply(this, argumentos);
      };
      try {
        const cancelamento = requisitar(`/sessions/${criada.data.items[0].id}/cancel`, { method: 'POST', token: tokenAdministradora,
          body: { scope: 'THIS_AND_FUTURE' } });
        await transacaoIniciada;
        const encerramento = await requisitar(`/sessions/${criada.data.items[1].id}/status`, { method: 'PATCH', token: tokenAdministradora, body: { status: 'COMPLETED' } });
        continuar();
        verificar.equal(encerramento.status, 200);
        verificar.equal((await cancelamento).status, 409);
        const sessoes = await prisma.session.findMany({ where: { seriesId: criada.data.seriesId }, orderBy: { startsAt: 'asc' } });
        verificar.equal(sessoes[1].status, 'COMPLETED');
        verificar.ok(sessoes.filter((_, indice) => indice !== 1).every((sessao) => sessao.status === 'CONFIRMED'));
      } finally {
        continuar();
        prisma.$transaction = executarOriginal;
      }
    });

    await teste.test('só usuárias autorizadas atualizam a sessão; parceira não modifica nem consulta histórico da agenda de outra profissional', async () => {
      // Sem token -> 401
      const semAutenticacao = await requisitar(`/sessions/${idAtendimentoParceiraA}/status`, {
        method: 'PATCH',
        body: { status: 'MISSED' },
      });
      verificar.equal(semAutenticacao.status, 401);

      // Parceira A tenta alterar sessão da Administradora -> 403 FORBIDDEN
      const parceiraNaAgendaAdministradora = await requisitar(`/sessions/${idAtendimentoAdministradora}/status`, {
        method: 'PATCH',
        token: tokenParceiraA,
        body: { status: 'COMPLETED' },
      });
      verificar.equal(parceiraNaAgendaAdministradora.status, 403);
      verificar.equal(parceiraNaAgendaAdministradora.data.error.code, 'FORBIDDEN');

      // Parceira B tenta alterar sessão da Parceira A -> 403 FORBIDDEN
      const parceiraBNaAgendaDaParceiraA = await requisitar(`/sessions/${idAtendimentoParceiraA}/status`, {
        method: 'PATCH',
        token: tokenParceiraB,
        body: { status: 'CANCELLED' },
      });
      verificar.equal(parceiraBNaAgendaDaParceiraA.status, 403);
      verificar.equal(parceiraBNaAgendaDaParceiraA.data.error.code, 'FORBIDDEN');

      // Parceira B tenta consultar histórico de mudança de status da Parceira A -> 403 FORBIDDEN
      const historicoParaParceiraB = await requisitar(`/sessions/${idAtendimentoParceiraA}/status-history`, {
        token: tokenParceiraB,
      });
      verificar.equal(historicoParaParceiraB.status, 403);

      // Confirma no banco que a sessão da Administradora permaneceu CONFIRMED e a da Parceira A permaneceu COMPLETED
      const administradoraNoBanco = await prisma.session.findUnique({ where: { id: idAtendimentoAdministradora } });
      const parceiraANoBanco = await prisma.session.findUnique({ where: { id: idAtendimentoParceiraA } });
      verificar.equal(administradoraNoBanco.status, 'CONFIRMED');
      verificar.equal(parceiraANoBanco.status, 'COMPLETED');
    });
  } finally {
    await prisma.session.deleteMany({
      where: { professionalId: { in: [idAdministradora, idParceiraA, idParceiraB] } },
    });
    await prisma.sessionSeries.deleteMany({ where: { professionalId: { in: [idAdministradora, idParceiraA, idParceiraB] } } });
    await prisma.patient.deleteMany({
      where: { id: idPaciente },
    });
    await prisma.account.deleteMany({
      where: { professionalId: { in: [idAdministradora, idParceiraA, idParceiraB] } },
    });
    await prisma.professional.deleteMany({
      where: { id: { in: [idAdministradora, idParceiraA, idParceiraB] } },
    });
    await aplicacao.close();
  }
});
