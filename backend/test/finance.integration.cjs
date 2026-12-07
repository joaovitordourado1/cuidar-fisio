const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const argon2 = require('argon2');
const { NestFactory } = require('@nestjs/core');
const testUrl = process.env.DATABASE_URL_TEST;
if (!testUrl) throw new Error('Defina DATABASE_URL_TEST para o banco local isolado cuidar_test.');
process.env.DATABASE_URL = testUrl;
process.env.JWT_SECRET = process.env.JWT_SECRET || 'segredo-integracao-cuidar-fisio-32-bytes-0001';

const { AppModule } = require('../dist/app.module');
const { PrismaService } = require('../dist/prisma/prisma.service');

test('financeiro manual: títulos, liquidações parciais, estornos auditados, concorrência e autorização', async (t) => {
  let app, prisma;
  const adminId = randomUUID();
  const partnerId = randomUUID();
  const patientId = randomUUID();
  const packageId = randomUUID();
  const homeSessionId = randomUUID();
  const suffix = randomUUID();
  const password = 'SenhaFicticia123!';
  let adminToken, partnerToken;
  const createdEntryIds = [];

  async function req(path, { method = 'GET', token, body, headers = {} } = {}) {
    const base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`;
    const res = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: res.status, data: await res.json() };
  }

  try {
    app = await NestFactory.create(AppModule, { logger: false });
    app.setGlobalPrefix('api/v1');
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);

    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    await prisma.professional.createMany({
      data: [
        { id: adminId, name: 'Admin Financeiro', role: 'USER', clinicId: adminId },
        { id: partnerId, name: 'Parceira Financeiro', role: 'PARTNER', clinicId: adminId },
      ],
    });
    const adminUsername = `adm_fin_${suffix.slice(0, 8)}`;
    const partnerUsername = `par_fin_${suffix.slice(0, 8)}`;
    await prisma.account.createMany({
      data: [
        { username: adminUsername, email: `admin-fin-${suffix}@example.test`, passwordHash, professionalId: adminId, active: true },
        { username: partnerUsername, email: `partner-fin-${suffix}@example.test`, passwordHash, professionalId: partnerId, active: true },
      ],
    });
    await prisma.patient.create({ data: { id: patientId, clinicId: adminId, name: 'Paciente Financeiro Fictício' } });
    await prisma.package.create({ data: { id: packageId, patientId, totalSessions: 10, coverageType: 'PRIVATE' } });
    await prisma.session.create({
      data: {
        id: homeSessionId,
        patientId,
        professionalId: partnerId,
        packageId,
        startsAt: new Date('2026-04-10T12:00:00Z'),
        endsAt: new Date('2026-04-10T12:50:00Z'),
        timeZone: 'America/Fortaleza',
        serviceLocation: 'HOME',
        status: 'COMPLETED',
      },
    });

    adminToken = (await req('/auth/login', { method: 'POST', body: { username: adminUsername, password } })).data.accessToken;
    partnerToken = (await req('/auth/login', { method: 'POST', body: { username: partnerUsername, password } })).data.accessToken;

    let receivableId;
    let clinicTransferId;
    let payableId;
    let firstSettlementId;

    await t.test('parceira é bloqueada em todas as rotas financeiras com 403', async () => {
      assert.equal((await req('/finance', { token: partnerToken })).status, 403);
      assert.equal((await req('/finance/entries', { token: partnerToken })).status, 403);
      assert.equal((await req('/finance/reports/reconciliation?month=2026-04', { token: partnerToken })).status, 403);
      assert.equal((await req('/finance/entries', { method: 'POST', token: partnerToken, body: {} })).status, 403);
    });

    await t.test('cria títulos em centavos inteiros com idempotência e vínculos opcionais', async () => {
      const idemKey = `entry-${suffix}`;
      const body = {
        direction: 'RECEIVABLE',
        category: 'PATIENT_BILLING',
        description: 'Sessão domiciliar fictícia',
        counterparty: 'Paciente Financeiro Fictício',
        competenceMonth: '2026-04',
        dueDate: '2026-04-15',
        amountCents: 20000,
        patientId,
        packageId,
        sessionId: homeSessionId,
      };
      const first = await req('/finance/entries', { method: 'POST', token: adminToken, body, headers: { 'Idempotency-Key': idemKey } });
      assert.equal(first.status, 201);
      assert.equal(first.data.amountCents, 20000);
      assert.equal(first.data.remainingCents, 20000);
      assert.equal(first.data.status, 'OPEN');
      assert.equal(first.data.serviceLocation, 'HOME');
      receivableId = first.data.id;
      createdEntryIds.push(receivableId);

      // Mesma chave de idempotência devolve o mesmo título sem duplicar
      const repeated = await req('/finance/entries', { method: 'POST', token: adminToken, body, headers: { 'Idempotency-Key': idemKey } });
      assert.equal(repeated.data.id, receivableId);

      // Valor decimal/negativo é rejeitado
      const invalidAmount = await req('/finance/entries', { method: 'POST', token: adminToken, body: { ...body, amountCents: 150.5 } });
      assert.equal(invalidAmount.status, 400);

      // Repasse da clínica (RECEIVABLE / CLINIC_TRANSFER) e pagamento manual à parceira (PAYABLE / PARTNER_PAYMENT)
      const transfer = await req('/finance/entries', {
        method: 'POST', token: adminToken,
        body: {
          direction: 'RECEIVABLE', category: 'CLINIC_TRANSFER', description: 'Repasse convênio abril',
          counterparty: 'Clínica Parceira Fictícia', competenceMonth: '2026-04', dueDate: '2026-05-05', amountCents: 50000,
        },
      });
      assert.equal(transfer.status, 201);
      clinicTransferId = transfer.data.id;
      createdEntryIds.push(clinicTransferId);

      const payable = await req('/finance/entries', {
        method: 'POST', token: adminToken,
        body: {
          direction: 'PAYABLE', category: 'PARTNER_PAYMENT', description: 'Pagamento manual parceira abril',
          counterparty: 'Parceira Financeiro', competenceMonth: '2026-04', dueDate: '2026-05-10', amountCents: 15000, professionalId: partnerId,
        },
      });
      assert.equal(payable.status, 201);
      payableId = payable.data.id;
      createdEntryIds.push(payableId);
    });

    await t.test('valida cobrança domiciliar (só PIX ou CASH com local explícito), liquidações parciais e concorrência', async () => {
      // Sem collectionLocation explícito em título domiciliar -> 400
      const missingLocation = await req(`/finance/entries/${receivableId}/settlements`, {
        method: 'POST', token: adminToken,
        body: { amountCents: 10000, settlementDate: '2026-04-12', paymentMethod: 'PIX' },
      });
      assert.equal(missingLocation.status, 400);

      // Cobrança domiciliar com CARD -> 400
      const invalidMethod = await req(`/finance/entries/${receivableId}/settlements`, {
        method: 'POST', token: adminToken,
        body: { amountCents: 10000, settlementDate: '2026-04-12', paymentMethod: 'CARD', collectionLocation: 'HOME' },
      });
      assert.equal(invalidMethod.status, 400);

      // Liquidação parcial válida com PIX em HOME + idempotência
      const settleKey = `settle-1-${suffix}`;
      const partial = await req(`/finance/entries/${receivableId}/settlements`, {
        method: 'POST', token: adminToken,
        headers: { 'Idempotency-Key': settleKey },
        body: { amountCents: 12000, settlementDate: '2026-04-12', paymentMethod: 'PIX', collectionLocation: 'HOME', notes: 'Parcela 1' },
      });
      assert.equal(partial.status, 201);
      assert.equal(partial.data.status, 'PARTIAL');
      assert.equal(partial.data.netSettledCents, 12000);
      assert.equal(partial.data.remainingCents, 8000);
      firstSettlementId = partial.data.settlements[0].id;

      // Repetição com mesma chave não duplica
      const partialRepeat = await req(`/finance/entries/${receivableId}/settlements`, {
        method: 'POST', token: adminToken,
        headers: { 'Idempotency-Key': settleKey },
        body: { amountCents: 12000, settlementDate: '2026-04-12', paymentMethod: 'PIX', collectionLocation: 'HOME' },
      });
      assert.equal(partialRepeat.data.settlements.length, 1);

      // Duas liquidações concorrentes tentando quitar os últimos 8000 centavos: apenas uma vence!
      const [c1, c2] = await Promise.all([
        req(`/finance/entries/${receivableId}/settlements`, {
          method: 'POST', token: adminToken,
          body: { amountCents: 8000, settlementDate: '2026-04-15', paymentMethod: 'CASH', collectionLocation: 'HOME' },
        }),
        req(`/finance/entries/${receivableId}/settlements`, {
          method: 'POST', token: adminToken,
          body: { amountCents: 8000, settlementDate: '2026-04-15', paymentMethod: 'CASH', collectionLocation: 'HOME' },
        }),
      ]);
      const statuses = [c1.status, c2.status].sort();
      assert.deepEqual(statuses, [201, 409]);
    });

    await t.test('estorno auditado preserva histórico, exige motivo e impede estorno acima do valor liquidado', async () => {
      // Sem motivo -> 400
      assert.equal((await req(`/finance/entries/${receivableId}/reversals`, {
        method: 'POST', token: adminToken,
        body: { reversedSettlementId: firstSettlementId, amountCents: 5000, settlementDate: '2026-04-16', reason: ' ' },
      })).status, 400);

      // Estorno parcial válido (5000 de 12000) reabre saldo de 0 para 5000 mantendo histórico
      const reversed = await req(`/finance/entries/${receivableId}/reversals`, {
        method: 'POST', token: adminToken,
        body: { reversedSettlementId: firstSettlementId, amountCents: 5000, settlementDate: '2026-04-16', reason: 'Ajuste de valor recebido em duplicidade' },
      });
      assert.equal(reversed.status, 201);
      assert.equal(reversed.data.status, 'PARTIAL');
      assert.equal(reversed.data.settledCents, 20000);
      assert.equal(reversed.data.reversedCents, 5000);
      assert.equal(reversed.data.netSettledCents, 15000);
      assert.equal(reversed.data.remainingCents, 5000);
      assert.equal(reversed.data.settlements.length, 3);

      // Estorno acima do restante estornável daquela liquidação (12000 - 5000 = 7000) -> 409
      assert.equal((await req(`/finance/entries/${receivableId}/reversals`, {
        method: 'POST', token: adminToken,
        body: { reversedSettlementId: firstSettlementId, amountCents: 8000, settlementDate: '2026-04-16', reason: 'Tentativa acima do valor' },
      })).status, 409);
    });

    await t.test('conciliação mensal separa produção por competência e caixa por data sem duplicar repasse', async () => {
      // Liquida repasse da clínica em maio (competência abril, caixa maio) e pagamento à parceira em maio
      assert.equal((await req(`/finance/entries/${clinicTransferId}/settlements`, {
        method: 'POST', token: adminToken,
        body: { amountCents: 50000, settlementDate: '2026-05-05', paymentMethod: 'BANK_TRANSFER' },
      })).status, 201);
      assert.equal((await req(`/finance/entries/${payableId}/settlements`, {
        method: 'POST', token: adminToken,
        body: { amountCents: 15000, settlementDate: '2026-05-10', paymentMethod: 'PIX' },
      })).status, 201);

      const april = await req('/finance/reports/reconciliation?month=2026-04', { token: adminToken });
      assert.equal(april.status, 200);
      // Competência abril: previstos 20000 + 50000 = 70000 a receber, 15000 a pagar
      assert.equal(april.data.competence.expectedReceivablesCents, 70000);
      assert.equal(april.data.competence.expectedPayablesCents, 15000);
      // Caixa abril: 12000 + 8000 recebidos - 5000 estornados = 15000 líquido (repasse de maio não entrou em abril!)
      assert.equal(april.data.cash.receivedCashCents, 20000);
      assert.equal(april.data.cash.reversedReceivablesCashCents, 5000);
      assert.equal(april.data.cash.netReceivedCashCents, 15000);
      assert.equal(april.data.cash.netPaidCashCents, 0);

      const may = await req('/finance/reports/reconciliation?month=2026-05', { token: adminToken });
      assert.equal(may.status, 200);
      assert.equal(may.data.competence.expectedReceivablesCents, 0);
      assert.equal(may.data.cash.netReceivedCashCents, 50000);
      assert.equal(may.data.cash.netPaidCashCents, 15000);
      assert.equal(may.data.cash.netCashCents, 35000);
    });
  } finally {
    if (prisma) {
      await prisma.financialSettlement.deleteMany({ where: { entryId: { in: createdEntryIds } } });
      await prisma.financialEntry.deleteMany({ where: { id: { in: createdEntryIds } } });
      await prisma.session.deleteMany({ where: { id: homeSessionId } });
      await prisma.package.deleteMany({ where: { id: packageId } });
      await prisma.patient.deleteMany({ where: { id: patientId } });
      await prisma.account.deleteMany({ where: { professionalId: { in: [adminId, partnerId] } } });
      await prisma.professional.deleteMany({ where: { id: { in: [adminId, partnerId] } } });
    }
    if (app) await app.close();
  }
});
