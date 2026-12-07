const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, randomInt } = require('node:crypto');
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
const { validatePatient } = require('../dist/patients/patient.validation');

function fakeCpf() {
  const digits = String(randomInt(100000000, 999999999)).split('').map(Number);
  for (let index = 9; index <= 10; index++) {
    const sum = digits.reduce((total, digit, i) => total + digit * (index + 1 - i), 0);
    digits.push(((sum * 10) % 11) % 10);
  }
  return digits.join('');
}
const example = () => ({ name: 'Paciente Fictício', birthDate: '1990-01-01', cpf: fakeCpf(), phone: '(85) 99999-9999', address: 'Rua Fictícia, 100', guardian: null });

test('responsável é obrigatório antes dos 18 anos na data local', () => {
  const now = new Date('2026-11-24T12:00:00Z');
  const data = example();
  assert.doesNotThrow(() => validatePatient({ ...data, birthDate: '2008-11-24' }, now));
  assert.throws(() => validatePatient({ ...data, birthDate: '2008-11-25' }, now), (error) =>
    error.getResponse().error.details.some((detail) => detail.field === 'guardian'));
  assert.doesNotThrow(() => validatePatient({ ...data, birthDate: '2008-11-25', guardian: 'Responsável Fictício' }, now));
  assert.throws(() => validatePatient({ ...data, birthDate: '2026-11-25' }, now));
});

test('pacientes persistem e só são acessíveis aos perfis permitidos', async (t) => {
  let app;
  let prisma;
  const ids = [randomUUID(), randomUUID()];
  const patientIds = [];
  const suffix = randomUUID();
  const nameSuffix = suffix.replace(/-/g, '').replace(/\d/g, (digit) => 'abcdefghij'[Number(digit)]);
  const password = 'SenhaFicticia123!';
  const credentials = (who) => ({ username: `${who}_pat_${suffix.slice(0, 12)}`, password });
  let adminToken, partnerToken, patientId;

  async function start() {
    app = await NestFactory.create(AppModule, { logger: false });
    app.setGlobalPrefix('api/v1');
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);
  }
  async function call(path, { method = 'GET', token, body } = {}) {
    const port = app.getHttpServer().address().port;
    const response = await fetch(`http://127.0.0.1:${port}/api/v1${path}`, { method, headers: {
      ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}),
    }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, data: await response.json(), cache: response.headers.get('cache-control') };
  }
  const login = async (who) => (await call('/auth/login', { method: 'POST', body: credentials(who) })).data.accessToken;

  await start();
  try {
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    await prisma.professional.createMany({ data: [
      { id: ids[0], name: 'Administradora Fictícia', role: 'USER', clinicId: ids[0] },
      { id: ids[1], name: 'Parceira Fictícia', role: 'PARTNER', clinicId: ids[0] },
    ] });
    await prisma.account.createMany({ data: [
      { username: credentials('admin').username, passwordHash, professionalId: ids[0] },
      { username: credentials('partner').username, passwordHash, professionalId: ids[1] },
    ] });
    adminToken = await login('admin');
    partnerToken = await login('partner');
    assert.ok(adminToken && partnerToken);

    await t.test('sem sessão é bloqueado; criação é restrita à administradora', async () => {
      assert.equal((await call('/patients')).status, 401);
      assert.equal((await call('/patients/search', { method: 'POST', body: { q: 'Paciente' } })).status, 401);
      assert.equal((await call('/patients', { method: 'POST', body: example() })).status, 401);
      assert.equal((await call('/patients', { method: 'POST', token: partnerToken, body: example() })).status, 403);
    });
    await t.test('valida campos, datas e responsável sem refletir dados inválidos', async () => {
      const invalid = { name: '', birthDate: '2024-02-30', cpf: '123.456.789-00', phone: '123', address: '', guardian: null };
      const response = await call('/patients', { method: 'POST', token: adminToken, body: invalid });
      assert.equal(response.status, 400);
      assert.deepEqual(response.data.error.details.map((x) => x.field).sort(), ['address', 'birthDate', 'cpf', 'name', 'phone']);
      assert.equal(JSON.stringify(response.data).includes(invalid.cpf), false);
      const child = await call('/patients', { method: 'POST', token: adminToken, body: { ...example(), birthDate: '2015-01-01' } });
      assert.equal(child.status, 400);
      assert.ok(child.data.error.details.some((x) => x.field === 'guardian'));
      const malformed = await call('/patients', { method: 'POST', token: adminToken, body: { ...example(), name: 'Pessoa123', phone: '(85)) 99999-9999' } });
      assert.equal(malformed.status, 400);
      assert.deepEqual(malformed.data.error.details.map((x) => x.field).sort(), ['name', 'phone']);
      const unknown = await call('/patients', { method: 'POST', token: adminToken, body: { ...example(), financial: 'valor sensível fictício' } });
      assert.equal(unknown.status, 400);
      assert.equal(JSON.stringify(unknown.data).includes('valor sensível fictício'), false);
    });
    let initial;
    await t.test('cria cadastro, normaliza CPF e telefone e impede duplicidade', async () => {
      initial = { ...example(), name: `Paciente Fictício ${nameSuffix}`, guardian: 'Responsável Fictício' };
      const formattedCpf = `${initial.cpf.slice(0, 3)}.${initial.cpf.slice(3, 6)}.${initial.cpf.slice(6, 9)}-${initial.cpf.slice(9)}`;
      const created = await call('/patients', { method: 'POST', token: adminToken, body: { ...initial, cpf: formattedCpf } });
      assert.equal(created.status, 201);
      assert.equal(created.cache, 'no-store');
      assert.equal(created.data.cpf, initial.cpf);
      assert.equal(created.data.phone, '85999999999');
      patientId = created.data.id;
      patientIds.push(patientId);
      const duplicate = await call('/patients', { method: 'POST', token: adminToken, body: initial });
      assert.equal(duplicate.status, 409);
      assert.equal(duplicate.data.error.code, 'PATIENT_CONFLICT');
      assert.equal(JSON.stringify(duplicate.data).includes(initial.cpf), false);
    });
    await t.test('listagem inclui responsável sem expor CPF ou outros dados cadastrais', async () => {
      for (const token of [adminToken, partnerToken]) {
        let page = 1;
        let found;
        while (!found) {
          const result = await call(`/patients?page=${page}&limit=50`, { token });
          assert.equal(result.status, 200);
          found = result.data.items.find((item) => item.id === patientId);
          if (found || !result.data.hasMore) break;
          page++;
        }
        assert.deepEqual(found, { id: patientId, name: initial.name, guardian: initial.guardian });
      }
    });
    await t.test('busca por nome é paginada e não retorna dados cadastrais', async () => {
      for (const token of [adminToken, partnerToken]) {
        const result = await call('/patients/search', { method: 'POST', token, body: { q: nameSuffix.toUpperCase(), limit: 1 } });
        assert.equal(result.status, 200);
        assert.equal(result.cache, 'no-store');
        assert.deepEqual(result.data.items, [{ id: patientId, name: initial.name }]);
        assert.equal(result.data.hasMore, false);
        assert.equal(JSON.stringify(result.data).includes(initial.cpf), false);
      }
      assert.equal((await call('/patients?limit=51', { token: adminToken })).status, 400);
      assert.deepEqual((await call('/patients/search', { method: 'POST', token: adminToken, body: { q: '%' } })).data.items, []);
      assert.equal((await call('/patients?q=Paciente', { token: adminToken })).status, 400);
      assert.equal((await call('/patients/search', { method: 'POST', token: adminToken, body: { q: ' ' } })).status, 400);
      assert.equal((await call('/patients/invalido', { token: partnerToken })).status, 404);
    });
    await t.test('ambos os perfis podem consultar e editar, sem aceitar campos financeiros', async () => {
      const data = await call(`/patients/${patientId}`, { token: partnerToken });
      assert.equal(data.status, 200);
      assert.equal(data.data.cpf, initial.cpf);
      assert.deepEqual(Object.keys(data.data).sort(), ['address', 'birthDate', 'cpf', 'guardian', 'id', 'name', 'phone']);
      const updated = await call(`/patients/${patientId}`, { method: 'PATCH', token: partnerToken, body: { address: 'Rua Fictícia Atualizada, 25' } });
      assert.equal(updated.status, 200);
      assert.equal(updated.data.address, 'Rua Fictícia Atualizada, 25');
      const forbiddenField = await call(`/patients/${patientId}`, { method: 'PATCH', token: partnerToken, body: { financial: 123 } });
      assert.equal(forbiddenField.status, 400);
    });
    await t.test('dados persistem após reiniciar a aplicação', async () => {
      await app.close();
      await start();
      const result = await call(`/patients/${patientId}`, { token: adminToken });
      assert.equal(result.status, 200);
      assert.equal(result.data.address, 'Rua Fictícia Atualizada, 25');
    });
    await t.test('edições concorrentes preservam a regra de responsável', async () => {
      const prepared = await call(`/patients/${patientId}`, { method: 'PATCH', token: adminToken, body: { guardian: 'Responsável Fictício' } });
      assert.equal(prepared.status, 200);
      const results = await Promise.all([
        call(`/patients/${patientId}`, { method: 'PATCH', token: adminToken, body: { birthDate: '2015-01-01' } }),
        call(`/patients/${patientId}`, { method: 'PATCH', token: partnerToken, body: { guardian: null } }),
      ]);
      assert.ok(results.every((r) => [200, 400, 409].includes(r.status)));
      assert.ok(results.some((r) => r.status !== 200));
      const current = (await call(`/patients/${patientId}`, { token: adminToken })).data;
      assert.ok(current.birthDate !== '2015-01-01' || current.guardian);
    });
    await t.test('cadastro antigo é preservado e pode ser completado', async () => {
      const legacy = await prisma.patient.create({ data: { clinicId: ids[0], name: 'Paciente Legado Fictício' } });
      patientIds.push(legacy.id);
      const old = await call(`/patients/${legacy.id}`, { token: adminToken });
      assert.equal(old.data.cpf, null);
      assert.equal((await call(`/patients/${legacy.id}`, { method: 'PATCH', token: adminToken, body: { name: 'Legado Atualizado' } })).status, 400);
      const complete = await call(`/patients/${legacy.id}`, { method: 'PATCH', token: adminToken, body: example() });
      assert.equal(complete.status, 200);
      assert.ok(complete.data.cpf);
    });
  } finally {
    if (prisma) {
      await prisma.patient.deleteMany({ where: { id: { in: patientIds } } });
      await prisma.account.deleteMany({ where: { professionalId: { in: ids } } });
      await prisma.professional.deleteMany({ where: { id: { in: ids } } });
    }
    if (app) await app.close();
  }
});
