const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  getJwtExpiresInSeconds,
  getJwtSecret,
  normalizeUsername,
} = require('../dist/access/jwt.config');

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
});
