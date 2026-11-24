const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');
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
const { Controller, Get, Module } = require('@nestjs/common');
const { ModuloAplicacao } = require('../dist/app.module');
const { ServicoPrisma } = require('../dist/prisma/prisma.service');

test('acesso e permissões são aplicados na API e no banco', async (t) => {
  class NoPolicyController { probe() { return { leaked: true }; } }
  Controller('private-without-policy')(NoPolicyController);
  Get()(NoPolicyController.prototype, 'probe', Object.getOwnPropertyDescriptor(NoPolicyController.prototype, 'probe'));
  class TestModule {}
  Module({ imports: [ModuloAplicacao], controllers: [NoPolicyController] })(TestModule);
  const app = await NestFactory.create(TestModule, { logger: false });
  app.setGlobalPrefix('api/v1');
  await app.listen(0, '127.0.0.1');
  const prisma = app.get(ServicoPrisma);
  const base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`;
  const suffix = randomUUID();
  const password = 'SenhaFicticia123!';
  const hash = await argon2.hash(password, { type: argon2.argon2id });
  const ids = [randomUUID(), randomUUID()];
  const email = (kind) => `${kind}-${suffix}@example.test`;
  const call = async (path, { method = 'GET', token, body } = {}) => {
    const response = await fetch(base + path, { method, headers: {
      ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}),
    }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, data: response.status === 204 ? null : await response.json() };
  };
  const login = (kind, pass = password) => call('/auth/login', { method: 'POST', body: { email: email(kind), password: pass } });
  let adminToken, partnerToken;
  try {
    await prisma.professional.createMany({ data: [
      { id: ids[0], name: 'Administradora Fictícia', role: 'ADMIN' },
      { id: ids[1], name: 'Parceira Fictícia', role: 'PARTNER' },
    ] });
    await prisma.account.createMany({ data: [
      { email: email('admin'), passwordHash: hash, professionalId: ids[0] },
      { email: email('parceira'), passwordHash: hash, professionalId: ids[1] },
    ] });
    await t.test('acesso sem token e tokens falsos recebem 401', async () => {
      for (const token of [undefined, 'token-falso', 'A'.repeat(43)]) {
        const response = await call('/auth/me', { token });
        assert.equal(response.status, 401);
        assert.equal(response.data.error.code, 'UNAUTHENTICATED');
      }
      assert.equal((await call('/finance')).status, 401);
      assert.equal((await call('/health')).status, 200);
    });
    await t.test('credenciais inválidas não criam sessão', async () => {
      const invalid = await login('admin', 'senha-errada');
      const missing = await login('inexistente');
      assert.equal(invalid.status, 401);
      assert.deepEqual(invalid.data, missing.data);
      assert.equal(await prisma.authSession.count({ where: { account: { professionalId: { in: ids } } } }), 0);
    });
    await t.test('login válido identifica perfil e guarda somente o hash do token', async () => {
      const admin = await login('admin');
      const partner = await login('parceira');
      assert.equal(admin.status, 200);
      assert.equal(partner.status, 200);
      assert.equal(admin.data.professional.role, 'ADMIN');
      assert.equal(partner.data.professional.role, 'PARTNER');
      assert.equal(admin.data.expiresIn, 900);
      adminToken = admin.data.accessToken;
      partnerToken = partner.data.accessToken;
      const saved = await prisma.authSession.findUnique({ where: { tokenHash: createHash('sha256').update(adminToken).digest('hex') } });
      assert.ok(saved);
      assert.notEqual(saved.tokenHash, adminToken);
      const me = await call('/auth/me', { token: partnerToken });
      assert.deepEqual(me.data, { id: ids[1], name: 'Parceira Fictícia', role: 'PARTNER' });
      assert.equal((await call('/private-without-policy', { token: adminToken })).status, 403);
      assert.equal((await call('/private-without-policy', { token: partnerToken })).status, 403);
    });
    await t.test('parceira é bloqueada no financeiro; administradora chega ao recurso', async () => {
      const denied = await call('/finance', { token: partnerToken });
      assert.equal(denied.status, 403);
      assert.deepEqual(denied.data, { error: { code: 'FORBIDDEN', message: 'Acesso negado.', details: [] } });
      const admin = await call('/finance', { token: adminToken });
      assert.equal(admin.status, 501); // O módulo financeiro não foi implementado nesta história.
      assert.equal(admin.data.error.code, 'NOT_IMPLEMENTED');
    });
    await t.test('troca de perfil e desativação passam a valer na requisição seguinte', async () => {
      await prisma.professional.update({ where: { id: ids[1] }, data: { role: 'ADMIN' } });
      assert.equal((await call('/finance', { token: partnerToken })).status, 501);
      await prisma.professional.update({ where: { id: ids[1] }, data: { role: 'PARTNER' } });
      await prisma.account.update({ where: { professionalId: ids[1] }, data: { active: false } });
      assert.equal((await call('/auth/me', { token: partnerToken })).status, 401);
      assert.equal((await login('parceira')).status, 401);
      await prisma.account.update({ where: { professionalId: ids[1] }, data: { active: true } });
    });
    await t.test('expiração e logout invalidam a sessão', async () => {
      await prisma.authSession.update({ where: { tokenHash: createHash('sha256').update(partnerToken).digest('hex') }, data: { expiresAt: new Date(0) } });
      assert.equal((await call('/auth/me', { token: partnerToken })).status, 401);
      assert.equal((await call('/auth/logout', { method: 'POST', token: adminToken })).status, 204);
      assert.equal((await call('/auth/me', { token: adminToken })).status, 401);
    });
    await t.test('tentativas de login são limitadas e os erros seguem o contrato', async () => {
      let limited;
      for (let i = 0; i < 11; i++) {
        const response = await call('/auth/login', { method: 'POST', body: { email: '', password: '' } });
        if (response.status === 429) { limited = response; break; }
      }
      assert.equal(limited?.status, 429);
      assert.equal(limited.data.error.code, 'TOO_MANY_REQUESTS');
    });
  } finally {
    await prisma.account.deleteMany({ where: { professionalId: { in: ids } } });
    await prisma.professional.deleteMany({ where: { id: { in: ids } } });
    await app.close();
  }
});
