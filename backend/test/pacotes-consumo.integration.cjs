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

testar('pacotes e consumo de sessões (US08–US09): saldo, falta em convênio, desmarcação, idempotência, correção e separação financeira', async (teste) => {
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
  const idPacienteConvenio = gerarUuid();
  const idPacienteParticular = gerarUuid();

  const enderecoEmail = (perfil) => `${perfil}-pacotes-${sufixo}@example.test`;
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
  let pacoteConvenio;
  let pacoteParticular;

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
        { id: idPacienteConvenio, name: 'Helena Convênio' },
        { id: idPacienteParticular, name: 'Miguel Particular' },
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

    await teste.test('cria pacotes (convênio e particular) e garante que saldo de sessões não inclui estado financeiro', async () => {
      // Parceira não pode criar pacote
      const proibidoParceira = await requisitar('/packages', {
        method: 'POST',
        token: tokenParceira,
        body: {
          patientId: idPacienteConvenio,
          totalSessions: 10,
          coverageType: 'HEALTH_PLAN',
        },
      });
      verificar.equal(proibidoParceira.status, 403);

      // Rejeita campos financeiros (paid, amount, price, etc.)
      const comCampoFinanceiro = await requisitar('/packages', {
        method: 'POST',
        token: tokenAdministradora,
        body: {
          patientId: idPacienteConvenio,
          totalSessions: 10,
          coverageType: 'HEALTH_PLAN',
          paid: true,
        },
      });
      verificar.equal(comCampoFinanceiro.status, 400);
      verificar.equal(comCampoFinanceiro.data.error.code, 'VALIDATION_ERROR');

      const criadoConvenio = await requisitar('/packages', {
        method: 'POST',
        token: tokenAdministradora,
        body: {
          patientId: idPacienteConvenio,
          totalSessions: 10,
          coverageType: 'HEALTH_PLAN',
        },
      });
      verificar.equal(criadoConvenio.status, 201);
      verificar.equal(criadoConvenio.data.totalSessions, 10);
      verificar.equal(criadoConvenio.data.usedSessions, 0);
      verificar.equal(criadoConvenio.data.remainingSessions, 10);
      verificar.equal(criadoConvenio.data.coverageType, 'HEALTH_PLAN');
      verificar.equal('paid' in criadoConvenio.data, false);
      pacoteConvenio = criadoConvenio.data;

      const criadoParticular = await requisitar('/packages', {
        method: 'POST',
        token: tokenAdministradora,
        body: {
          patientId: idPacienteParticular,
          totalSessions: 10,
          coverageType: 'PRIVATE',
        },
      });
      verificar.equal(criadoParticular.status, 201);
      verificar.equal(criadoParticular.data.coverageType, 'PRIVATE');
      pacoteParticular = criadoParticular.data;
    });

    await teste.test('atendimento realizado abate 1 sessão; falta em convênio abate sem virar presença; desmarcação prévia não conta', async () => {
      // Cria 3 sessões no pacote de Convênio (10 sessões)
      const s1 = (
        await requisitar('/sessions', {
          method: 'POST',
          token: tokenAdministradora,
          body: {
            patientId: idPacienteConvenio,
            professionalId: idAdministradora,
            packageId: pacoteConvenio.id,
            startsAt: '2026-12-14T08:00:00-03:00',
            endsAt: '2026-12-14T08:40:00-03:00',
            timeZone: 'America/Fortaleza',
          },
        })
      ).data;

      const s2 = (
        await requisitar('/sessions', {
          method: 'POST',
          token: tokenAdministradora,
          body: {
            patientId: idPacienteConvenio,
            professionalId: idAdministradora,
            packageId: pacoteConvenio.id,
            startsAt: '2026-12-15T08:00:00-03:00',
            endsAt: '2026-12-15T08:40:00-03:00',
            timeZone: 'America/Fortaleza',
          },
        })
      ).data;

      const s3 = (
        await requisitar('/sessions', {
          method: 'POST',
          token: tokenAdministradora,
          body: {
            patientId: idPacienteConvenio,
            professionalId: idAdministradora,
            packageId: pacoteConvenio.id,
            startsAt: '2026-12-16T08:00:00-03:00',
            endsAt: '2026-12-16T08:40:00-03:00',
            timeZone: 'America/Fortaleza',
          },
        })
      ).data;

      // 1) s1 marcada como COMPLETED (Realizado) -> abate 1 sessão por presença
      const r1 = await requisitar(`/sessions/${s1.id}/status`, {
        method: 'PATCH',
        token: tokenAdministradora,
        body: { status: 'COMPLETED' },
      });
      verificar.equal(r1.status, 200);
      verificar.equal(r1.data.status, 'COMPLETED');

      // 2) s2 marcada como MISSED (Faltou) em Convênio -> abate 1 sessão como falta faturável no convênio, MAS o status da sessão permanece MISSED (não vira presença!)
      const r2 = await requisitar(`/sessions/${s2.id}/status`, {
        method: 'PATCH',
        token: tokenAdministradora,
        body: { status: 'MISSED' },
      });
      verificar.equal(r2.status, 200);
      verificar.equal(r2.data.status, 'MISSED');

      // 3) s3 marcada como CANCELLED (Desmarcação prévia) -> NÃO abate sessão
      const r3 = await requisitar(`/sessions/${s3.id}/status`, {
        method: 'PATCH',
        token: tokenAdministradora,
        body: { status: 'CANCELLED' },
      });
      verificar.equal(r3.status, 200);
      verificar.equal(r3.data.status, 'CANCELLED');

      // Consulta o pacote de Convênio: 2 sessões consumidas (1 presença + 1 falta convênio), 8 restantes
      const resumoConvenio = await requisitar(`/packages/${pacoteConvenio.id}`, {
        token: tokenAdministradora,
      });
      verificar.equal(resumoConvenio.status, 200);
      verificar.equal(resumoConvenio.data.totalSessions, 10);
      verificar.equal(resumoConvenio.data.usedSessions, 2);
      verificar.equal(resumoConvenio.data.remainingSessions, 8);
      verificar.equal(resumoConvenio.data.completedSessionsCount, 1);
      verificar.equal(resumoConvenio.data.healthPlanBillableAbsencesCount, 1);
      verificar.deepEqual(
        resumoConvenio.data.consumptions.map((c) => [c.sessionId, c.sessionStatus, c.reason]),
        [
          [s1.id, 'COMPLETED', 'COMPLETED_ATTENDANCE'],
          [s2.id, 'MISSED', 'UNNOTIFIED_HEALTH_PLAN_ABSENCE'],
        ],
      );

      // Em pacote Particular, falta (MISSED) não consome sessão automaticamente
      const sp1 = (
        await requisitar('/sessions', {
          method: 'POST',
          token: tokenAdministradora,
          body: {
            patientId: idPacienteParticular,
            professionalId: idAdministradora,
            packageId: pacoteParticular.id,
            startsAt: '2026-12-14T10:00:00-03:00',
            endsAt: '2026-12-14T10:40:00-03:00',
            timeZone: 'America/Fortaleza',
          },
        })
      ).data;
      await requisitar(`/sessions/${sp1.id}/status`, {
        method: 'PATCH',
        token: tokenAdministradora,
        body: { status: 'MISSED' },
      });
      const resumoParticular = await requisitar(`/packages/${pacoteParticular.id}`, {
        token: tokenAdministradora,
      });
      verificar.equal(resumoParticular.data.usedSessions, 0);
      verificar.equal(resumoParticular.data.remainingSessions, 10);
    });

    await teste.test('salvar o mesmo status não duplica o débito e correção administrativa aplica o ajuste uma única vez mantendo o saldo consistente', async () => {
      // Cria uma nova sessão no pacote de convênio (que atualmente tem usedSessions = 2)
      const sessao = (
        await requisitar('/sessions', {
          method: 'POST',
          token: tokenAdministradora,
          body: {
            patientId: idPacienteConvenio,
            professionalId: idAdministradora,
            packageId: pacoteConvenio.id,
            startsAt: '2026-12-17T08:00:00-03:00',
            endsAt: '2026-12-17T08:40:00-03:00',
            timeZone: 'America/Fortaleza',
          },
        })
      ).data;

      // Salvar CONFIRMED novamente sobre uma sessão CONFIRMED não gera débito
      const confirmarDeNovo = await requisitar(`/sessions/${sessao.id}/status`, {
        method: 'PATCH',
        token: tokenAdministradora,
        body: { status: 'CONFIRMED' },
      });
      verificar.equal(confirmarDeNovo.status, 200);

      // Dispara 2 requisições concorrentes marcando COMPLETED na mesma sessão -> apenas 1 débito pode existir
      const concorrentes = await Promise.all([
        requisitar(`/sessions/${sessao.id}/status`, {
          method: 'PATCH',
          token: tokenAdministradora,
          body: { status: 'COMPLETED' },
        }),
        requisitar(`/sessions/${sessao.id}/status`, {
          method: 'PATCH',
          token: tokenAdministradora,
          body: { status: 'COMPLETED' },
        }),
      ]);
      verificar.ok(concorrentes.some((r) => r.status === 200));

      // Salvar o mesmo status COMPLETED via rota de correção (idempotência) -> retorna 200 e mantém usedSessions = 3
      const repetirMesmoStatus = await requisitar(`/sessions/${sessao.id}/status/correction`, {
        method: 'PATCH',
        token: tokenAdministradora,
        body: { status: 'COMPLETED' },
      });
      verificar.equal(repetirMesmoStatus.status, 200);

      let pacoteAtual = (await requisitar(`/packages/${pacoteConvenio.id}`, { token: tokenAdministradora })).data;
      verificar.equal(pacoteAtual.usedSessions, 3);
      verificar.equal(pacoteAtual.completedSessionsCount, 2);
      verificar.equal(pacoteAtual.healthPlanBillableAbsencesCount, 1);

      // Correção 1: Administradora corrige de COMPLETED para MISSED no convênio -> continua consumindo 1 sessão, mas muda o motivo para falta faturável
      const corrigirParaFalta = await requisitar(`/sessions/${sessao.id}/status/correction`, {
        method: 'PATCH',
        token: tokenAdministradora,
        body: { status: 'MISSED' },
      });
      verificar.equal(corrigirParaFalta.status, 200);
      verificar.equal(corrigirParaFalta.data.status, 'MISSED');

      pacoteAtual = (await requisitar(`/packages/${pacoteConvenio.id}`, { token: tokenAdministradora })).data;
      verificar.equal(pacoteAtual.usedSessions, 3);
      verificar.equal(pacoteAtual.completedSessionsCount, 1);
      verificar.equal(pacoteAtual.healthPlanBillableAbsencesCount, 2);

      // Correção 2: Administradora corrige de MISSED para CANCELLED (desmarcação prévia avisada) -> estorna o débito, voltando usedSessions para 2 e remainingSessions para 8
      const corrigirParaDesmarcado = await requisitar(`/sessions/${sessao.id}/status/correction`, {
        method: 'PATCH',
        token: tokenAdministradora,
        body: { status: 'CANCELLED' },
      });
      verificar.equal(corrigirParaDesmarcado.status, 200);
      verificar.equal(corrigirParaDesmarcado.data.status, 'CANCELLED');

      pacoteAtual = (await requisitar(`/packages/${pacoteConvenio.id}`, { token: tokenAdministradora })).data;
      verificar.equal(pacoteAtual.usedSessions, 2);
      verificar.equal(pacoteAtual.remainingSessions, 8);
      verificar.equal(pacoteAtual.completedSessionsCount, 1);
      verificar.equal(pacoteAtual.healthPlanBillableAbsencesCount, 1);
    });
  } finally {
    await prisma.packageConsumption.deleteMany({
      where: { package: { patientId: { in: [idPacienteConvenio, idPacienteParticular] } } },
    });
    await prisma.session.deleteMany({
      where: { professionalId: { in: [idAdministradora, idParceira] } },
    });
    await prisma.package.deleteMany({
      where: { patientId: { in: [idPacienteConvenio, idPacienteParticular] } },
    });
    await prisma.patient.deleteMany({
      where: { id: { in: [idPacienteConvenio, idPacienteParticular] } },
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
