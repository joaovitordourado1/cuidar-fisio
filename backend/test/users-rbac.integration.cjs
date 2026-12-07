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

test('RBAC com 3 papéis (ADMIN, USER, PARTNER) e hierarquia de gestão de usuários', async (t) => {
  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1');
  await app.listen(0, '127.0.0.1');
  const prisma = app.get(PrismaService);
  const base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`;

  const suffix = randomUUID().slice(0, 10);
  const adminProfessionalId = randomUUID();
  const createdProfessionalIds = [adminProfessionalId];
  const password = 'SenhaForte123!';
  const adminUsername = `dev_admin_${suffix}`;
  const userUsername = `clinica_${suffix}`;
  const partnerUsername = `parceiro_${suffix}`;

  const call = async (path, { method = 'GET', token, body } = {}) => {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, data: response.status === 204 ? null : await response.json() };
  };

  try {
    const hash = await argon2.hash(password, { type: argon2.argon2id });
    await prisma.professional.create({
      data: { id: adminProfessionalId, name: 'Admin Dev Teste', role: 'ADMIN' },
    });
    const adminAccount = await prisma.account.create({
      data: { username: adminUsername, passwordHash: hash, professionalId: adminProfessionalId },
    });

    const adminLogin = await call('/auth/login', {
      method: 'POST',
      body: { username: adminUsername, password },
    });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.data.accessToken;

    let userToken;
    let partnerToken;
    let partnerAccountId;

    await t.test('ADMIN acessa contas, mas não acessa dados operacionais', async () => {
      for (const route of ['/sessions?week=2026-12-01', '/patients', '/packages', '/finance', '/reports/weekly-summary?week=2026-12-01', '/professionals']) {
        assert.equal((await call(route, { token: adminToken })).status, 403, route);
      }
      assert.equal((await call('/users', { token: adminToken })).status, 200);
    });

    await t.test('ADMIN cria conta USER (responsável da clínica) e valida acesso operacional e financeiro', async () => {
      const created = await call('/users', {
        method: 'POST',
        token: adminToken,
        body: {
          name: 'Paula Responsável',
          username: userUsername,
          password,
          role: 'USER',
          email: `paula.${suffix}@example.test`,
        },
      });
      assert.equal(created.status, 201);
      assert.equal(created.data.role, 'USER');
      assert.equal(created.data.username, userUsername);
      assert.equal('passwordHash' in created.data, false);
      createdProfessionalIds.push(created.data.professionalId);

      // Rejeita duplicidade de username com 409 CONFLICT
      const duplicate = await call('/users', {
        method: 'POST',
        token: adminToken,
        body: {
          name: 'Duplicado',
          username: userUsername,
          password,
          role: 'USER',
        },
      });
      assert.equal(duplicate.status, 409);
      assert.equal(duplicate.data.error.code, 'CONFLICT');

      const userLogin = await call('/auth/login', {
        method: 'POST',
        body: { username: userUsername, password },
      });
      assert.equal(userLogin.status, 200);
      assert.equal(userLogin.data.professional.role, 'USER');
      userToken = userLogin.data.accessToken;

      // USER acessa o módulo financeiro (200 = autorizado)
      const finance = await call('/finance', { token: userToken });
      assert.equal(finance.status, 200);
      assert.ok(finance.data.competence && finance.data.cash);
    });

    await t.test('USER cria PARTNER, mas é bloqueada ao tentar criar USER ou ADMIN', async () => {
      const attemptAdmin = await call('/users', {
        method: 'POST',
        token: userToken,
        body: {
          name: 'Tentativa Admin',
          username: `try_adm_${suffix}`,
          password,
          role: 'ADMIN',
        },
      });
      assert.equal(attemptAdmin.status, 403);
      assert.equal(attemptAdmin.data.error.code, 'FORBIDDEN');

      const attemptUser = await call('/users', {
        method: 'POST',
        token: userToken,
        body: {
          name: 'Tentativa User',
          username: `try_usr_${suffix}`,
          password,
          role: 'USER',
        },
      });
      assert.equal(attemptUser.status, 403);
      assert.equal(attemptUser.data.error.code, 'FORBIDDEN');

      const createdPartner = await call('/users', {
        method: 'POST',
        token: userToken,
        body: {
          name: 'Dra. Carla Parceira',
          username: partnerUsername,
          password,
          role: 'PARTNER',
        },
      });
      assert.equal(createdPartner.status, 201);
      assert.equal(createdPartner.data.role, 'PARTNER');
      assert.equal(createdPartner.data.username, partnerUsername);
      partnerAccountId = createdPartner.data.id;
      createdProfessionalIds.push(createdPartner.data.professionalId);

      const partnerLogin = await call('/auth/login', {
        method: 'POST',
        body: { username: partnerUsername, password },
      });
      assert.equal(partnerLogin.status, 200);
      assert.equal(partnerLogin.data.professional.role, 'PARTNER');
      partnerToken = partnerLogin.data.accessToken;
    });

    await t.test('escopo de listagem: ADMIN vê todos os papéis; USER vê apenas PARTNER; PARTNER é bloqueado', async () => {
      const adminList = await call('/users', { token: adminToken });
      assert.equal(adminList.status, 200);
      assert.deepEqual(adminList.data.allowedRolesToCreate, ['ADMIN', 'USER', 'PARTNER']);
      assert.ok(adminList.data.items.some((u) => u.username === adminUsername));
      assert.ok(adminList.data.items.some((u) => u.username === userUsername));
      assert.ok(adminList.data.items.some((u) => u.username === partnerUsername));

      const userList = await call('/users', { token: userToken });
      assert.equal(userList.status, 200);
      assert.deepEqual(userList.data.allowedRolesToCreate, ['PARTNER']);
      assert.ok(userList.data.items.every((u) => u.role === 'PARTNER'));
      assert.ok(userList.data.items.some((u) => u.username === partnerUsername));

      const partnerList = await call('/users', { token: partnerToken });
      assert.equal(partnerList.status, 403);
      const partnerCreate = await call('/users', {
        method: 'POST',
        token: partnerToken,
        body: {
          name: 'Sem Permissão',
          username: `no_perm_${suffix}`,
          password,
          role: 'PARTNER',
        },
      });
      assert.equal(partnerCreate.status, 403);
      assert.equal((await call('/finance', { token: partnerToken })).status, 403);
    });

    await t.test('USER edita PARTNER (nome, username, e-mail e senha opcional) respeitando RBAC e unicidade', async () => {
      const updatedPartnerUsername = `parceiro_ed_${suffix}`;
      const updatedPartnerEmail = `carla.${suffix}@example.test`;
      const newPartnerPassword = 'NovaSenhaForte456!';

      // USER não pode editar ADMIN
      const userEditAdmin = await call(`/users/${adminAccount.id}`, {
        method: 'PATCH',
        token: userToken,
        body: { name: 'Tentativa Edição Admin' },
      });
      assert.equal(userEditAdmin.status, 403);

      // USER não pode promover PARTNER para USER ou ADMIN
      const escalatePartner = await call(`/users/${partnerAccountId}`, {
        method: 'PATCH',
        token: userToken,
        body: { role: 'USER' },
      });
      assert.equal(escalatePartner.status, 403);

      // PARTNER não pode editar a própria conta nem outras contas
      const partnerEditSelf = await call(`/users/${partnerAccountId}`, {
        method: 'PATCH',
        token: partnerToken,
        body: { name: 'Tentativa Parceira' },
      });
      assert.equal(partnerEditSelf.status, 403);

      // Rejeita conflito de username já existente (409)
      const conflictUsername = await call(`/users/${partnerAccountId}`, {
        method: 'PATCH',
        token: userToken,
        body: { username: userUsername },
      });
      assert.equal(conflictUsername.status, 409);
      assert.equal(conflictUsername.data.error.code, 'CONFLICT');

      // USER edita nome, username, e-mail e senha do PARTNER -> revoga JWT antigo do PARTNER
      const editedPartner = await call(`/users/${partnerAccountId}`, {
        method: 'PATCH',
        token: userToken,
        body: {
          name: 'Dra. Carla Parceira Editada',
          username: updatedPartnerUsername,
          email: updatedPartnerEmail,
          password: newPartnerPassword,
        },
      });
      assert.equal(editedPartner.status, 200);
      assert.equal(editedPartner.data.name, 'Dra. Carla Parceira Editada');
      assert.equal(editedPartner.data.username, updatedPartnerUsername);
      assert.equal(editedPartner.data.email, updatedPartnerEmail);
      assert.equal(editedPartner.data.role, 'PARTNER');
      assert.equal('passwordHash' in editedPartner.data, false);

      // JWT anterior do PARTNER foi revogado após troca de senha
      assert.equal((await call('/auth/me', { token: partnerToken })).status, 401);

      // Login funciona com o novo username e nova senha
      const partnerRelogin = await call('/auth/login', {
        method: 'POST',
        body: { username: updatedPartnerUsername, password: newPartnerPassword },
      });
      assert.equal(partnerRelogin.status, 200);
      assert.equal(partnerRelogin.data.professional.name, 'Dra. Carla Parceira Editada');
      partnerToken = partnerRelogin.data.accessToken;

      // ADMIN pode editar contas de outros usuários
      const clearEmail = await call(`/users/${partnerAccountId}`, {
        method: 'PATCH',
        token: adminToken,
        body: { email: null },
      });
      assert.equal(clearEmail.status, 200);
      assert.equal(clearEmail.data.email, null);

      const selfRoleChange = await call(`/users/${adminAccount.id}`, {
        method: 'PATCH',
        token: adminToken,
        body: { role: 'USER' },
      });
      assert.equal(selfRoleChange.status, 400);
    });

    await t.test('desativação respeita hierarquia, impede autodesativação e revoga JWTs imediatamente', async () => {
      // ADMIN não pode desativar a própria conta
      const selfDisable = await call(`/users/${adminAccount.id}/status`, {
        method: 'PATCH',
        token: adminToken,
        body: { active: false },
      });
      assert.equal(selfDisable.status, 400);

      // USER não pode desativar ADMIN
      const userDisableAdmin = await call(`/users/${adminAccount.id}/status`, {
        method: 'PATCH',
        token: userToken,
        body: { active: false },
      });
      assert.equal(userDisableAdmin.status, 403);

      // USER pode desativar PARTNER e o JWT do PARTNER é revogado imediatamente
      const disablePartner = await call(`/users/${partnerAccountId}/status`, {
        method: 'PATCH',
        token: userToken,
        body: { active: false },
      });
      assert.equal(disablePartner.status, 200);
      assert.equal(disablePartner.data.active, false);
      assert.equal((await call('/auth/me', { token: partnerToken })).status, 401);
    });

    await t.test('ADMIN reativa e desativa contas sem excluir o cadastro', async () => {
      for (const active of [true, false]) {
        const result = await call(`/users/${partnerAccountId}/status`, {
          method: 'PATCH',
          token: adminToken,
          body: { active },
        });
        assert.equal(result.status, 200);
        assert.equal(result.data.id, partnerAccountId);
        assert.equal(result.data.active, active);
      }
    });
  } finally {
    await prisma.account.deleteMany({
      where: { professionalId: { in: createdProfessionalIds } },
    });
    await prisma.professional.deleteMany({
      where: { id: { in: createdProfessionalIds } },
    });
    await app.close();
  }
});
