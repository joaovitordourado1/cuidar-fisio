const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  getJwtExpiresInSeconds,
  getJwtSecret,
  normalizeUsername,
} = require('../dist/access/jwt.config');
const {
  canManageRole,
  getManageableRoles,
  isClinicManagerRole,
} = require('../dist/access/roles.policy');
const {
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  extractSessionCookie,
} = require('../dist/access/session-cookie');

test('validação de nome de usuário e configuração JWT (padrão de mercado)', async (t) => {
  await t.test('normaliza nomes de usuário válidos e rejeita formatos inválidos', () => {
    assert.equal(normalizeUsername('  Admin.Fisio_01 '), 'admin.fisio_01');
    assert.equal(normalizeUsername('paula-clinica'), 'paula-clinica');
    assert.equal(normalizeUsername('ab'), null); // menor que 3 caracteres
    assert.equal(normalizeUsername('usuario@email.com'), null); // @ não permitido
    assert.equal(normalizeUsername('user com espaco'), null);
    assert.equal(normalizeUsername('a'.repeat(65)), null); // maior que 64 caracteres
    assert.equal(normalizeUsername(''), null);
    assert.equal(normalizeUsername(12345), null);
  });

  await t.test('exige JWT_SECRET forte (>= 32 bytes) em produção e rejeita segredo curto', () => {
    assert.throws(
      () => getJwtSecret({ NODE_ENV: 'production' }),
      /obrigatório em produção/,
    );
    assert.throws(
      () => getJwtSecret({ NODE_ENV: 'production', JWT_SECRET: 'curto-demais' }),
      /pelo menos 32 bytes/,
    );
    assert.throws(
      () => getJwtSecret({ NODE_ENV: 'development', JWT_SECRET: 'curto' }),
      /pelo menos 32 bytes/,
    );
    const strong = 's'.repeat(32);
    assert.equal(getJwtSecret({ NODE_ENV: 'production', JWT_SECRET: strong }), strong);
    assert.ok(Buffer.byteLength(getJwtSecret({ NODE_ENV: 'development' }), 'utf8') >= 32);
  });

  await t.test('valida TTL do token JWT dentro da faixa segura', () => {
    assert.equal(getJwtExpiresInSeconds({}), 900);
    assert.equal(getJwtExpiresInSeconds({ JWT_EXPIRES_IN: '1800' }), 1800);
    assert.throws(() => getJwtExpiresInSeconds({ JWT_EXPIRES_IN: '30' }));
    assert.throws(() => getJwtExpiresInSeconds({ JWT_EXPIRES_IN: 'abc' }));
  });

  await t.test('aplica hierarquia RBAC de 3 papéis (ADMIN, USER, PARTNER)', () => {
    assert.equal(isClinicManagerRole('ADMIN'), false);
    assert.equal(isClinicManagerRole('USER'), true);
    assert.equal(isClinicManagerRole('PARTNER'), false);

    assert.deepEqual(getManageableRoles('ADMIN'), ['ADMIN', 'USER', 'PARTNER']);
    assert.deepEqual(getManageableRoles('USER'), ['PARTNER']);
    assert.deepEqual(getManageableRoles('PARTNER'), []);

    assert.equal(canManageRole('ADMIN', 'ADMIN'), true);
    assert.equal(canManageRole('ADMIN', 'USER'), true);
    assert.equal(canManageRole('ADMIN', 'PARTNER'), true);
    assert.equal(canManageRole('USER', 'PARTNER'), true);
    assert.equal(canManageRole('USER', 'USER'), false);
    assert.equal(canManageRole('USER', 'ADMIN'), false);
    assert.equal(canManageRole('PARTNER', 'PARTNER'), false);
  });

  await t.test('gera e lê cookie HttpOnly de sessão com flags de segurança', () => {
    const devCookie = buildSessionCookieHeader('jwt.token.value', 900, { NODE_ENV: 'development' });
    assert.match(devCookie, /^cuidar_session=jwt\.token\.value;/);
    assert.ok(devCookie.includes('HttpOnly'));
    assert.ok(devCookie.includes('SameSite=Lax'));
    assert.ok(devCookie.includes('Path=/api/v1/auth'));
    assert.ok(devCookie.includes('Max-Age=900'));
    assert.equal(devCookie.includes('Secure'), false);

    const prodCookie = buildSessionCookieHeader('jwt.token.value', 900, { NODE_ENV: 'production' });
    assert.ok(prodCookie.includes('Secure'));

    const cleared = buildClearSessionCookieHeader({ NODE_ENV: 'production' });
    assert.ok(cleared.includes('Max-Age=0'));
    assert.ok(cleared.includes('HttpOnly'));
    assert.ok(cleared.includes('Secure'));

    assert.equal(
      extractSessionCookie('outro=1; cuidar_session=abc.def.ghi; tema=claro'),
      'abc.def.ghi',
    );
    assert.equal(extractSessionCookie('outro=1'), null);
    assert.equal(extractSessionCookie(undefined), null);
  });
});
