const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');
require('reflect-metadata');
const argon2 = require('argon2');
const { JwtService } = require('@nestjs/jwt');

const testUrl = process.env.DATABASE_URL_TEST;
if (!testUrl) throw new Error('Defina DATABASE_URL_TEST para o banco local isolado cuidar_test.');
const parsed = new URL(testUrl);
if (!['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname) || parsed.pathname !== '/cuidar_test') {
  throw new Error('Os testes exigem o banco local isolado cuidar_test.');
}
process.env.DATABASE_URL = testUrl;
const { NestFactory } = require('@nestjs/core');
const { Controller, Get, Module } = require('@nestjs/common');
const { AppModule } = require('../dist/app.module');
const { PrismaService } = require('../dist/prisma/prisma.service');

function decodeJwtPart(segment) {
  return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
}

test('autenticação por nome de usuário e senha com token JWT e permissões', async (t) => {
  class InPolicyController {
    probe() {
      return { leaked: true };
    }
  }
  Controller('private-without-policy')(InPolicyController);
  Get()(
    InPolicyController.prototype,
    'probe',
    Object.getOwnPropertyDescriptor(InPolicyController.prototype, 'probe'),
  );
  class TestModule {}
  Module({ imports: [AppModule], controllers: [InPolicyController] })(TestModule);

  const app = await NestFactory.create(TestModule, { logger: false });
  app.setGlobalPrefix('api/v1');
  await app.listen(0, '127.0.0.1');
  const prisma = app.get(PrismaService);
  const base = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1`;
  const suffix = randomUUID().slice(0, 12);
  const password = 'SenhaFicticia123!';
  const hash = await argon2.hash(password, { type: argon2.argon2id });
  const ids = [randomUUID(), randomUUID(), randomUUID()];
  const username = (kind) => `${kind}_${suffix}`;

  const call = async (path, { method = 'GET', token, body, cookie } = {}) => {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(cookie ? { cookie } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return {
      status: response.status,
      data: response.status === 204 ? null : await response.json(),
      setCookie: response.headers.get('set-cookie'),
      cacheControl: response.headers.get('cache-control'),
    };
  };

  const login = (kind, pass = password) =>
    call('/auth/login', { method: 'POST', body: { username: username(kind), password: pass } });

  let adminToken;
  let partnerToken;

  try {
    await prisma.professional.createMany({
      data: [
        { id: ids[0], name: 'Administradora Fictícia', role: 'ADMIN', clinicId: null },
        { id: ids[2], name: 'Clínica Fictícia', role: 'USER', clinicId: ids[2] },
        { id: ids[1], name: 'Parceira Fictícia', role: 'PARTNER', clinicId: ids[2] },
      ],
    });
    await prisma.account.createMany({
      data: [
        { username: username('admin'), passwordHash: hash, professionalId: ids[0] },
        { username: username('parceira'), passwordHash: hash, professionalId: ids[1] },
      ],
    });

    await t.test('acesso sem token, tokens opacos e JWTs forjados/adulterados recebem 401', async () => {
      const foreignJwt = await new JwtService({ secret: 'segredo-diferente-32-bytes-00000000' }).signAsync(
        { sub: ids[0], jti: randomUUID(), username: username('admin'), role: 'ADMIN' },
        { algorithm: 'HS256', expiresIn: 900, issuer: 'cuidar-fisio-api', audience: 'cuidar-fisio-web' },
      );
      const algNoneToken = [
        Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url'),
        Buffer.from(
          JSON.stringify({
            sub: ids[0],
            jti: randomUUID(),
            username: username('admin'),
            role: 'ADMIN',
            iss: 'cuidar-fisio-api',
            aud: 'cuidar-fisio-web',
            exp: Math.floor(Date.now() / 1000) + 900,
          }),
        ).toString('base64url'),
        'assinatura-falsa',
      ].join('.');

      for (const token of [undefined, 'token-falso', 'A'.repeat(43), foreignJwt, algNoneToken]) {
        const response = await call('/auth/me', { token });
        assert.equal(response.status, 401);
        assert.equal(response.data.error.code, 'UNAUTHENTICATED');
      }
      assert.equal((await call('/finance')).status, 401);
      assert.equal((await call('/health')).status, 200);
    });

    await t.test('rejeita payloads inválidos ou com campo email no lugar de username', async () => {
      const withEmail = await call('/auth/login', {
        method: 'POST',
        body: { email: 'admin@example.test', password },
      });
      assert.equal(withEmail.status, 400);
      assert.equal(withEmail.data.error.code, 'VALIDATION_ERROR');

      const shortUsername = await call('/auth/login', {
        method: 'POST',
        body: { username: 'ab', password },
      });
      assert.equal(shortUsername.status, 400);
      assert.equal(shortUsername.data.error.code, 'VALIDATION_ERROR');
    });

    await t.test('credenciais inválidas não criam sessão e não revelam se o usuário existe', async () => {
      const invalid = await login('admin', 'senha-errada');
      const missing = await login('inexistente');
      assert.equal(invalid.status, 401);
      assert.deepEqual(invalid.data, missing.data);
      assert.equal(
        await prisma.authSession.count({ where: { account: { professionalId: { in: ids } } } }),
        0,
      );
    });

    await t.test('login com nome de usuário e senha emite JWT válido (HS256) e guarda apenas hash', async () => {
      // Testa também normalização case-insensitive no nome de usuário
      const admin = await call('/auth/login', {
        method: 'POST',
        body: { username: `  ${username('admin').toUpperCase()}  `, password },
      });
      const partner = await login('parceira');
      assert.equal(admin.status, 200);
      assert.equal(partner.status, 200);
      assert.equal(admin.data.tokenType, 'Bearer');
      assert.equal(admin.data.expiresIn, 900);
      assert.deepEqual(admin.data.professional, {
        id: ids[0],
        name: 'Administradora Fictícia',
        username: username('admin'),
        role: 'ADMIN',
      });
      assert.equal(partner.data.professional.role, 'PARTNER');
      assert.equal(partner.data.professional.username, username('parceira'));

      adminToken = admin.data.accessToken;
      partnerToken = partner.data.accessToken;

      const segments = adminToken.split('.');
      assert.equal(segments.length, 3);
      const header = decodeJwtPart(segments[0]);
      const claims = decodeJwtPart(segments[1]);
      assert.equal(header.alg, 'HS256');
      assert.equal(header.typ, 'JWT');
      assert.equal(claims.sub, ids[0]);
      assert.equal(claims.username, username('admin'));
      assert.equal(claims.role, 'ADMIN');
      assert.equal(claims.iss, 'cuidar-fisio-api');
      assert.equal(claims.aud, 'cuidar-fisio-web');
      assert.ok(claims.jti && claims.iat && claims.exp > claims.iat);

      // Token adulterado no payload deve falhar na verificação criptográfica
      const tamperedPayload = Buffer.from(
        JSON.stringify({ ...claims, role: 'PARTNER' }),
      ).toString('base64url');
      const tamperedJwt = `${segments[0]}.${tamperedPayload}.${segments[2]}`;
      assert.equal((await call('/auth/me', { token: tamperedJwt })).status, 401);

      const saved = await prisma.authSession.findUnique({ where: { id: claims.jti } });
      assert.ok(saved);
      assert.equal(saved.tokenHash, createHash('sha256').update(adminToken).digest('hex'));
      assert.notEqual(saved.tokenHash, adminToken);

      const me = await call('/auth/me', { token: partnerToken });
      assert.deepEqual(me.data, {
        id: ids[1],
        name: 'Parceira Fictícia',
        username: username('parceira'),
        role: 'PARTNER',
      });
      assert.equal((await call('/private-without-policy', { token: adminToken })).status, 403);
      assert.equal((await call('/private-without-policy', { token: partnerToken })).status, 403);
    });

    await t.test('parceira e administrador são bloqueados no financeiro', async () => {
      const denied = await call('/finance', { token: partnerToken });
      assert.equal(denied.status, 403);
      assert.deepEqual(denied.data, {
        error: { code: 'FORBIDDEN', message: 'Acesso negado.', details: [] },
      });
      const admin = await call('/finance', { token: adminToken });
      assert.equal(admin.status, 403);
    });

    await t.test('troca de perfil e desativação passam a valer na requisição seguinte', async () => {
      await prisma.professional.update({ where: { id: ids[1] }, data: { role: 'USER', clinicId: ids[1] } });
      assert.equal((await call('/finance', { token: partnerToken })).status, 200);
      await prisma.professional.update({ where: { id: ids[1] }, data: { role: 'PARTNER', clinicId: ids[2] } });
      await prisma.account.update({ where: { professionalId: ids[1] }, data: { active: false } });
      assert.equal((await call('/auth/me', { token: partnerToken })).status, 401);
      assert.equal((await login('parceira')).status, 401);
      await prisma.account.update({ where: { professionalId: ids[1] }, data: { active: true } });
    });

    await t.test('expiração e logout revogam o JWT imediatamente e limpam cookie HttpOnly', async () => {
      // Login emite cookie HttpOnly e GET /auth/session restaura o JWT ativo
      const freshLogin = await login('admin');
      assert.equal(freshLogin.status, 200);
      assert.ok(freshLogin.setCookie && freshLogin.setCookie.includes('cuidar_session='));
      assert.ok(freshLogin.setCookie.includes('HttpOnly'));
      assert.ok(freshLogin.setCookie.includes('SameSite=Lax'));
      const cookiePair = freshLogin.setCookie.split(';')[0];

      assert.equal((await call('/auth/session')).status, 401);
      const restored = await call('/auth/session', { cookie: cookiePair });
      assert.equal(restored.status, 200);
      assert.equal(restored.cacheControl, 'no-store');
      assert.equal(restored.data.accessToken, freshLogin.data.accessToken);
      assert.equal(restored.data.professional.username, username('admin'));

      const invalidSession = await call('/auth/session', { cookie: 'cuidar_session=invalido' });
      assert.equal(invalidSession.status, 401);
      assert.ok(invalidSession.setCookie && invalidSession.setCookie.includes('Max-Age=0'));

      const logoutFresh = await call('/auth/logout', {
        method: 'POST',
        token: freshLogin.data.accessToken,
      });
      assert.equal(logoutFresh.status, 204);
      assert.ok(logoutFresh.setCookie && logoutFresh.setCookie.includes('Max-Age=0'));
      assert.equal((await call('/auth/session', { cookie: cookiePair })).status, 401);

      const partnerClaims = decodeJwtPart(partnerToken.split('.')[1]);
      await prisma.authSession.update({
        where: { id: partnerClaims.jti },
        data: { expiresAt: new Date(0) },
      });
      assert.equal((await call('/auth/me', { token: partnerToken })).status, 401);
      assert.equal((await call('/auth/logout', { method: 'POST', token: adminToken })).status, 204);
      assert.equal((await call('/auth/me', { token: adminToken })).status, 401);
    });

    await t.test('tentativas de login são limitadas e os erros seguem o contrato', async () => {
      let limited;
      for (let i = 0; i < 11; i++) {
        const response = await call('/auth/login', {
          method: 'POST',
          body: { username: '', password: '' },
        });
        if (response.status === 429) {
          limited = response;
          break;
        }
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
