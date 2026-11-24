const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ControladorSaude } = require('../dist/health/health.controller');

test('health confirma o banco e não esconde indisponibilidade', async () => {
  const available = new ControladorSaude({ $queryRaw: async () => [{ '?column?': 1 }] });
  assert.deepEqual(await available.verificar(), { status: 'ok', database: 'ok' });
  const unavailable = new ControladorSaude({ $queryRaw: async () => { throw new Error('detalhe privado'); } });
  await assert.rejects(unavailable.verificar(), (error) => {
    assert.equal(error.getStatus(), 503);
    assert.deepEqual(error.getResponse(), { error: { code: 'SERVICE_UNAVAILABLE', message: 'Banco de dados indisponível.', details: [] } });
    return true;
  });
});
