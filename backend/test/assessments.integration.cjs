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

test('avaliações persistem e são autorizadas por paciente', async (t) => {
  let app, prisma;
  const professionalIds = [randomUUID(), randomUUID(), randomUUID()];
  const patientIds = [randomUUID(), randomUUID(), randomUUID()];
  const visitIds = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const suffix = randomUUID();
  const password = 'SenhaFicticia123!';
  const credentials = (role) => ({ username: `${role}_ass_${suffix.slice(0, 12)}`, password });
  let adminToken, partnerToken;
  const respiratory = { type: 'RESPIRATORY', assessmentDate: '2026-01-20', complaint: 'Queixa respiratória fictícia', history: 'Histórico fictício', goals: 'Objetivo fictício', specific: { pattern: 'Padrão fictício', effort: 'Esforço fictício' } };
  const motor = { type: 'MOTOR', assessmentDate: '2026-01-10', complaint: 'Queixa motora fictícia', specific: { movement: 'Movimento fictício', balance: 'Equilíbrio fictício' } };

  async function start() {
    app = await NestFactory.create(AppModule, { logger: false });
    app.setGlobalPrefix('api/v1');
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);
  }
  async function call(patientId, { method = 'GET', token, body, query = '', resource = 'assessments' } = {}) {
    const base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`;
    const response = await fetch(`${base}/patients/${patientId}/${resource}${query}`, { method, headers: {
      ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}),
    }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, data: await response.json(), cache: response.headers.get('cache-control') };
  }
  function callEvolution(patientId, options = {}) {
    return call(patientId, { ...options, resource: options.resource ?? 'evolutions' });
  }
  async function login(role) {
    const port = app.getHttpServer().address().port;
    const response = await fetch(`http://127.0.0.1:${port}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(credentials(role)) });
    assert.equal(response.status, 200);
    return (await response.json()).accessToken;
  }

  await start();
  try {
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    await prisma.professional.createMany({ data: [
      { id: professionalIds[0], name: 'Administradora Fictícia', role: 'USER', clinicId: professionalIds[0] },
      { id: professionalIds[1], name: 'Parceira Fictícia', role: 'PARTNER', clinicId: professionalIds[0] },
      { id: professionalIds[2], name: 'Outra Profissional Fictícia', role: 'PARTNER', clinicId: professionalIds[0] },
    ] });
    await prisma.account.createMany({ data: [
      { username: credentials('admin').username, passwordHash, professionalId: professionalIds[0] },
      { username: credentials('partner').username, passwordHash, professionalId: professionalIds[1] },
    ] });
    await prisma.patient.createMany({ data: patientIds.map((id) => ({ id, clinicId: professionalIds[0], name: 'Paciente Fictício' })) });
    await prisma.patient.update({ where: { id: patientIds[0] }, data: { birthDate: new Date('1990-01-01T00:00:00Z') } });
    const visit = (id, patientId, professionalId, status) => ({ id, patientId, professionalId, status,
      startsAt: new Date('2026-02-01T12:00:00Z'), endsAt: new Date('2026-02-01T12:30:00Z'), timeZone: 'America/Fortaleza' });
    await prisma.session.createMany({ data: [
      visit(visitIds[0], patientIds[0], professionalIds[1], 'CONFIRMED'),
      visit(visitIds[1], patientIds[1], professionalIds[1], 'CANCELLED'),
      visit(visitIds[2], patientIds[2], professionalIds[2], 'COMPLETED'),
      { ...visit(visitIds[3], patientIds[0], professionalIds[2], 'COMPLETED'),
        startsAt: new Date('2026-02-01T13:00:00Z'), endsAt: new Date('2026-02-01T13:30:00Z') },
    ] });
    adminToken = await login('admin');
    partnerToken = await login('partner');

    await t.test('exige autenticação e não revela paciente fora do escopo', async () => {
      assert.equal((await call(patientIds[0])).status, 401);
      assert.equal((await call(patientIds[0], { method: 'POST', body: motor })).status, 401);
      const missing = await call(randomUUID(), { token: partnerToken });
      for (const id of [patientIds[1], patientIds[2]]) {
        const read = await call(id, { token: partnerToken });
        const write = await call(id, { method: 'POST', token: partnerToken, body: motor });
        assert.equal(read.status, 404);
        assert.deepEqual(read.data, missing.data);
        assert.equal(write.status, 404);
        assert.deepEqual(write.data, missing.data);
      }
      assert.equal(await prisma.assessment.count({ where: { patientId: { in: patientIds } } }), 0);
    });
    await t.test('valida tipo, data, campos exclusivos e impede forjar autoria', async () => {
      const invalids = [
        { ...motor, type: 'INEXISTENTE' }, { ...motor, assessmentDate: '2026-02-30' },
        { ...motor, specific: { pattern: 'Conteúdo clínico fictício sensível' } },
        { ...motor, authorId: professionalIds[0] }, { ...motor, complaint: '' },
        { ...motor, assessmentDate: '2999-01-01' }, { ...motor, assessmentDate: '1989-12-31' },
      ];
      for (const body of invalids) {
        const response = await call(patientIds[0], { method: 'POST', token: partnerToken, body });
        assert.equal(response.status, 400);
        assert.equal(response.data.error.code, 'VALIDATION_ERROR');
        assert.equal(JSON.stringify(response.data).includes('Conteúdo clínico fictício sensível'), false);
      }
      assert.equal(await prisma.assessment.count({ where: { patientId: patientIds[0] } }), 0);
    });
    await t.test('registra dois modelos e vincula a autora autenticada', async () => {
      const a = await call(patientIds[0], { method: 'POST', token: adminToken, body: respiratory });
      const b = await call(patientIds[0], { method: 'POST', token: adminToken, body: motor });
      const c = await call(patientIds[0], { method: 'POST', token: partnerToken, body: { ...motor, assessmentDate: '2026-01-15' } });
      assert.equal(a.status, 201);
      assert.equal(b.status, 201);
      assert.equal(c.status, 201);
      assert.equal(a.cache, 'no-store');
      assert.deepEqual(a.data.specific, respiratory.specific);
      assert.deepEqual(b.data.specific, motor.specific);
      assert.equal(a.data.author.id, professionalIds[0]);
      assert.equal(c.data.author.id, professionalIds[1]);
      assert.equal(c.data.patientId, patientIds[0]);
      await assert.rejects(prisma.assessment.create({ data: {
        patientId: patientIds[0], authorId: professionalIds[0], type: 'MOTOR', assessmentDate: new Date('2026-01-01T00:00:00Z'),
        complaint: 'Fictício', respiratoryPattern: 'Incompatível', motorMovement: 'Fictício',
      } }));
    });
    await t.test('histórico é ordenado, paginado e disponível para quem está no escopo', async () => {
      for (const token of [adminToken, partnerToken]) {
        const result = await call(patientIds[0], { token });
        assert.equal(result.status, 200);
        assert.equal(result.cache, 'no-store');
        assert.deepEqual(result.data.items.map((item) => item.assessmentDate), ['2026-01-20', '2026-01-15', '2026-01-10']);
        assert.ok(result.data.items.every((item) => item.patientId === patientIds[0]));
        assert.equal(Object.hasOwn(result.data.items[0], 'cpf'), false);
        const page = await call(patientIds[0], { token, query: '?page=1&limit=1' });
        assert.equal(page.data.items.length, 1);
        assert.equal(page.data.hasMore, true);
        assert.equal((await call(patientIds[0], { token, query: '?limit=51' })).status, 400);
      }
      assert.equal((await call(patientIds[1], { token: adminToken })).status, 200);
    });
    await t.test('revogação do vínculo bloqueia leitura e escrita imediatamente', async () => {
      await prisma.session.update({ where: { id: visitIds[0] }, data: { status: 'CANCELLED' } });
      assert.equal((await call(patientIds[0], { token: partnerToken })).status, 404);
      assert.equal((await call(patientIds[0], { token: partnerToken, method: 'POST', body: motor })).status, 404);
      assert.equal((await call(patientIds[0], { token: adminToken })).data.items.length, 3);
      await prisma.session.update({ where: { id: visitIds[0] }, data: { status: 'MISSED' } });
      assert.equal((await call(patientIds[0], { token: partnerToken })).status, 200);
    });
    const evolution = { sessionId: visitIds[0], evolutionDate: '2026-02-01', notes: 'Evolução clínica fictícia' };
    await t.test('evolução exige autorização, valida o vínculo e não aceita autoria informada', async () => {
      assert.equal((await callEvolution(patientIds[0])).status, 401);
      assert.equal((await callEvolution(patientIds[2], { token: partnerToken })).status, 404);
      const write = (id, token, body) => callEvolution(id, { method: 'POST', token, body });
      assert.equal((await write(patientIds[0], partnerToken, { ...evolution, notes: ' ' })).status, 400);
      assert.equal((await write(patientIds[0], partnerToken, { ...evolution, authorId: professionalIds[0] })).status, 400);
      assert.equal((await write(patientIds[0], adminToken, { ...evolution, sessionId: visitIds[2] })).status, 404);
      assert.equal((await write(patientIds[0], partnerToken, { ...evolution, sessionId: visitIds[3] })).status, 404);
      assert.equal((await write(patientIds[1], adminToken, { ...evolution, sessionId: visitIds[1] })).status, 404);
      assert.equal((await write(patientIds[0], partnerToken, evolution)).status, 404);
      await prisma.session.update({ where: { id: visitIds[0] }, data: { status: 'COMPLETED' } });
      assert.equal((await write(patientIds[0], partnerToken, { ...evolution, evolutionDate: '2999-01-01' })).status, 400);
      assert.equal((await write(patientIds[0], partnerToken, { ...evolution, evolutionDate: '1989-12-31' })).status, 400);
      const sessions = await callEvolution(patientIds[0], { token: partnerToken, resource: 'evolutions/sessions' });
      assert.equal(sessions.status, 200);
      assert.deepEqual(sessions.data.items.map((item) => item.id), [visitIds[0]]);
      assert.equal(sessions.data.items[0].status, 'COMPLETED');
      assert.equal(sessions.data.items[0].professional.id, professionalIds[1]);
      const createdItem = await write(patientIds[0], partnerToken, evolution);
      assert.equal(createdItem.status, 201);
      assert.equal(createdItem.data.author.id, professionalIds[1]);
      assert.equal(createdItem.data.sessionId, visitIds[0]);
      assert.equal(createdItem.data.patientId, patientIds[0]);
      assert.equal(createdItem.cache, 'no-store');
      assert.equal((await write(patientIds[0], adminToken, { ...evolution, evolutionDate: '2026-02-03' })).status, 201);
      const pageNumber = await callEvolution(patientIds[0], { token: adminToken, query: '?limit=1' });
      assert.equal(pageNumber.data.hasMore, true);
      assert.equal(pageNumber.data.items[0].evolutionDate, '2026-02-03');
      await prisma.session.update({ where: { id: visitIds[0] }, data: { status: 'CANCELLED' } });
      assert.equal((await callEvolution(patientIds[0], { token: partnerToken })).status, 404);
      await prisma.session.update({ where: { id: visitIds[0] }, data: { status: 'MISSED' } });
    });
    await t.test('sessões elegíveis são paginadas e filtráveis por período', async () => {
      const start = Date.parse('2025-01-01T12:00:00Z');
      await prisma.session.createMany({ data: Array.from({ length: 55 }, (_, i) => ({
        id: randomUUID(), patientId: patientIds[0], professionalId: professionalIds[0], status: 'COMPLETED', timeZone: 'America/Fortaleza',
        startsAt: new Date(start + i * 3_600_000), endsAt: new Date(start + i * 3_600_000 + 1_800_000),
      })) });
      const first = await callEvolution(patientIds[0], { token: adminToken, resource: 'evolutions/sessions', query: '?page=1&limit=50' });
      const second = await callEvolution(patientIds[0], { token: adminToken, resource: 'evolutions/sessions', query: '?page=2&limit=50' });
      assert.equal(first.data.items.length, 50);
      assert.equal(first.data.hasMore, true);
      assert.ok(second.data.items.length >= 5);
      assert.equal(second.data.hasMore, false);
      const filtered = await callEvolution(patientIds[0], { token: adminToken, resource: 'evolutions/sessions', query: '?fromDate=2025-01-01&toDate=2025-01-01' });
      assert.ok(filtered.data.items.length > 0);
      assert.ok(filtered.data.items.every((item) => item.startsAt >= '2025-01-01T03:00:00' && item.startsAt < '2025-01-02T03:00:00'));
      assert.equal((await callEvolution(patientIds[0], { token: adminToken, resource: 'evolutions/sessions', query: '?fromDate=2025-02-01&toDate=2025-01-01' })).status, 400);
    });
    await t.test('histórico permanece após reiniciar a aplicação', async () => {
      await app.close();
      await start();
      const result = await call(patientIds[0], { token: partnerToken });
      assert.equal(result.status, 200);
      assert.equal(result.data.items.length, 3);
      assert.equal(result.data.items[0].complaint, respiratory.complaint);
      const evolutions = await callEvolution(patientIds[0], { token: partnerToken });
      assert.equal(evolutions.status, 200);
      assert.deepEqual(evolutions.data.items.map((item) => item.evolutionDate), ['2026-02-03', '2026-02-01']);
      assert.equal(evolutions.data.items[1].notes, evolution.notes);
    });
    await t.test('retificação preserva original imutável, exige motivo e protege autoria e concorrência', async () => {
      const assessments = await call(patientIds[0], { token: adminToken });
      const adminAssessment = assessments.data.items.find((item) => item.author.id === professionalIds[0]);
      const partnerAssessment = assessments.data.items.find((item) => item.author.id === professionalIds[1]);
      assert.equal(adminAssessment.version, 1);
      assert.equal(adminAssessment.revisions.length, 1);

      // Parceira não pode retificar avaliação de outra profissional (403)
      const forbidden = await call(patientIds[0], {
        method: 'POST', token: partnerToken, resource: `assessments/${adminAssessment.id}/amendments`,
        body: { expectedVersion: 1, reason: 'Tentativa indevida', assessmentDate: adminAssessment.assessmentDate,
          complaint: 'Alterado', specific: adminAssessment.specific },
      });
      assert.equal(forbidden.status, 403);

      // Motivo obrigatório (400)
      const missingReason = await call(patientIds[0], {
        method: 'POST', token: partnerToken, resource: `assessments/${partnerAssessment.id}/amendments`,
        body: { expectedVersion: 1, reason: ' ', assessmentDate: partnerAssessment.assessmentDate,
          complaint: 'Alterado', specific: partnerAssessment.specific },
      });
      assert.equal(missingReason.status, 400);

      // Autora retifica sua avaliação (v1 -> v2)
      const amendedByAuthor = await call(patientIds[0], {
        method: 'POST', token: partnerToken, resource: `assessments/${partnerAssessment.id}/amendments`,
        body: { expectedVersion: 1, reason: 'Complemento de queixa', assessmentDate: partnerAssessment.assessmentDate,
          complaint: 'Queixa retificada pela autora', history: partnerAssessment.history, goals: partnerAssessment.goals,
          specific: partnerAssessment.specific },
      });
      assert.equal(amendedByAuthor.status, 201);
      assert.equal(amendedByAuthor.data.version, 2);
      assert.equal(amendedByAuthor.data.revisions.length, 2);
      assert.equal(amendedByAuthor.data.revisions[0].complaint, partnerAssessment.complaint);
      assert.equal(amendedByAuthor.data.revisions[0].reason, null);
      assert.equal(amendedByAuthor.data.revisions[1].complaint, 'Queixa retificada pela autora');
      assert.equal(amendedByAuthor.data.revisions[1].reason, 'Complemento de queixa');

      // Versão desatualizada retorna 409 CONFLICT
      const stale = await call(patientIds[0], {
        method: 'POST', token: adminToken, resource: `assessments/${partnerAssessment.id}/amendments`,
        body: { expectedVersion: 1, reason: 'Edição concorrente', assessmentDate: partnerAssessment.assessmentDate,
          complaint: 'Conflito', specific: partnerAssessment.specific },
      });
      assert.equal(stale.status, 409);

      // Administradora retifica evolução de parceira (v1 -> v2) e parceira não retifica evolução da admin (403)
      const evolutions = await callEvolution(patientIds[0], { token: adminToken });
      const adminEvolution = evolutions.data.items.find((item) => item.author.id === professionalIds[0]);
      const partnerEvolution = evolutions.data.items.find((item) => item.author.id === professionalIds[1]);
      assert.equal((await call(patientIds[0], {
        method: 'POST', token: partnerToken, resource: `evolutions/${adminEvolution.id}/amendments`,
        body: { expectedVersion: 1, reason: 'Indevido', evolutionDate: adminEvolution.evolutionDate, notes: 'Tentativa' },
      })).status, 403);
      const amendedEvolution = await call(patientIds[0], {
        method: 'POST', token: adminToken, resource: `evolutions/${partnerEvolution.id}/amendments`,
        body: { expectedVersion: 1, reason: 'Ajuste administrativo', evolutionDate: partnerEvolution.evolutionDate, notes: 'Evolução retificada' },
      });
      assert.equal(amendedEvolution.status, 201);
      assert.equal(amendedEvolution.data.version, 2);
      assert.equal(amendedEvolution.data.revisions.length, 2);
      assert.equal(amendedEvolution.data.revisions[0].notes, partnerEvolution.notes);
      assert.equal(amendedEvolution.data.revisions[1].notes, 'Evolução retificada');
      assert.equal(amendedEvolution.data.revisions[1].reason, 'Ajuste administrativo');
      assert.equal(amendedEvolution.data.revisions[1].author.id, professionalIds[0]);
    });
    await t.test('modelos versionados suportam achados, limitações, plano e medidas opcionais preservando leitura de v1', async () => {
      const structured = await call(patientIds[0], {
        method: 'POST', token: adminToken,
        body: {
          type: 'MOTOR',
          templateVersion: 2,
          assessmentDate: '2026-02-10',
          complaint: 'Queixa estruturada fictícia',
          findings: 'Achados motores fictícios',
          limitations: 'Limitação funcional fictícia',
          treatmentPlan: 'Plano terapêutico fictício',
          goals: 'Objetivo funcional fictício',
          measurements: [{ name: 'Flexão de ombro', value: '120', unit: 'graus' }],
          specific: { movement: 'Amplitude parcial', balance: 'Estável' },
        },
      });
      assert.equal(structured.status, 201);
      assert.equal(structured.data.templateVersion, 2);
      assert.equal(structured.data.findings, 'Achados motores fictícios');
      assert.equal(structured.data.limitations, 'Limitação funcional fictícia');
      assert.equal(structured.data.treatmentPlan, 'Plano terapêutico fictício');
      assert.deepEqual(structured.data.measurements, [{ name: 'Flexão de ombro', value: '120', unit: 'graus' }]);

      // Medida incompleta é rejeitada com 400
      const invalidMeasurement = await call(patientIds[0], {
        method: 'POST', token: adminToken,
        body: {
          type: 'MOTOR', assessmentDate: '2026-02-11', complaint: 'Queixa',
          measurements: [{ name: 'Força', value: '', unit: 'kg' }],
          specific: { movement: 'ok' },
        },
      });
      assert.equal(invalidMeasurement.status, 400);

      // Leitura preserva avaliações antigas v1 junto das novas v2
      const list = await call(patientIds[0], { token: adminToken });
      assert.ok(list.data.items.some((item) => item.templateVersion === 1 && Array.isArray(item.measurements)));
      assert.ok(list.data.items.some((item) => item.templateVersion === 2 && item.measurements.length === 1));
    });
    await t.test('pendências de evolução respeitam escopo e correção de status preserva evolução com divergência justificada', async () => {
      const base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`;
      const pendingSessionId = randomUUID();
      await prisma.session.create({
        data: {
          id: pendingSessionId,
          patientId: patientIds[0],
          professionalId: professionalIds[1],
          status: 'COMPLETED',
          timeZone: 'America/Fortaleza',
          startsAt: new Date('2025-03-01T12:00:00Z'),
          endsAt: new Date('2025-03-01T12:30:00Z'),
        },
      });

      // Sessão aparece como pendente no escopo da parceira e da administradora
      const partnerPending = await (await fetch(`${base}/sessions/pending-evolutions`, { headers: { authorization: `Bearer ${partnerToken}` } })).json();
      assert.ok(partnerPending.items.some((item) => item.sessionId === pendingSessionId));
      assert.ok(partnerPending.items.every((item) => item.professional.id === professionalIds[1]));

      // Parceira não acessa pendências de outra profissional (403)
      const forbiddenPending = await fetch(`${base}/sessions/pending-evolutions?professionalId=${professionalIds[0]}`, {
        headers: { authorization: `Bearer ${partnerToken}` },
      });
      assert.equal(forbiddenPending.status, 403);

      // Registrar evolução remove a sessão das pendências
      const createdEv = await callEvolution(patientIds[0], {
        method: 'POST', token: partnerToken,
        body: { sessionId: pendingSessionId, evolutionDate: '2025-03-01', notes: 'Evolução vinculada à sessão pendente' },
      });
      assert.equal(createdEv.status, 201);
      const afterPending = await (await fetch(`${base}/sessions/pending-evolutions`, { headers: { authorization: `Bearer ${partnerToken}` } })).json();
      assert.equal(afterPending.items.some((item) => item.sessionId === pendingSessionId), false);

      // Corrigir status de sessão com evolução sem justificativa retorna 400
      const noReasonCorrection = await fetch(`${base}/sessions/${pendingSessionId}/status`, {
        method: 'PATCH',
        headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'CANCELLED', scope: 'SINGLE', correction: true }),
      });
      assert.equal(noReasonCorrection.status, 400);

      // Corrigir status com justificativa preserva a evolução e registra statusDivergence
      const validCorrection = await fetch(`${base}/sessions/${pendingSessionId}/status`, {
        method: 'PATCH',
        headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'CANCELLED', scope: 'SINGLE', correction: true, reason: 'Atendimento remarcado por engano' }),
      });
      assert.equal(validCorrection.status, 200);

      const evolutionsAfter = await callEvolution(patientIds[0], { token: adminToken });
      const tracked = evolutionsAfter.data.items.find((item) => item.id === createdEv.data.id);
      assert.ok(tracked);
      assert.equal(tracked.notes, 'Evolução vinculada à sessão pendente');
      assert.equal(tracked.statusDivergence.currentStatus, 'CANCELLED');
      assert.equal(tracked.statusDivergence.reason, 'Atendimento remarcado por engano');
    });
  } finally {
    if (prisma) {
      await prisma.evolution.deleteMany({ where: { patientId: { in: patientIds } } });
      await prisma.assessment.deleteMany({ where: { patientId: { in: patientIds } } });
      await prisma.session.deleteMany({ where: { patientId: { in: patientIds } } });
      await prisma.patient.deleteMany({ where: { id: { in: patientIds } } });
      await prisma.account.deleteMany({ where: { professionalId: { in: professionalIds } } });
      await prisma.professional.deleteMany({ where: { id: { in: professionalIds } } });
    }
    if (app) await app.close();
  }
});
