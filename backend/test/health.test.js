const { test } = require('node:test');
const assert = require('node:assert/strict');
const { HealthController } = require('../dist/health/health.controller');

test('health confirma o banco e não esconde indisponibilidade', async () => {
  const available = new HealthController({ $queryRaw: async () => [{ '?column?': 1 }] });
  assert.deepEqual(await available.check(), { status: 'ok', database: 'ok' });
  const unavailable = new HealthController({ $queryRaw: async () => { throw new Error('detalhe privado'); } });
  await assert.rejects(unavailable.check(), (error) => {
    assert.equal(error.getStatus(), 503);
    assert.deepEqual(error.getResponse(), { error: { code: 'SERVICE_UNAVAILABLE', message: 'Banco de dados indisponível.', details: [] } });
    return true;
  });
});
