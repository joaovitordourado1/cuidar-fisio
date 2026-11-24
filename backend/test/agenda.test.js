const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  parseRfc3339Instant,
  parseSessionsQuery,
  isValidTimeZone,
} = require('../dist/agenda/agenda.validation');

test('validação de instantes RFC 3339, fuso horário e janelas de data/semana', async (t) => {
  await t.test('aceita instantes RFC 3339 com offset explícito e rejeita datas sem offset ou inválidas', () => {
    const start = parseRfc3339Instant('2026-12-01T17:20:00-03:00');
    const end = parseRfc3339Instant('2026-12-01T17:50:00-03:00');
    assert.equal(start?.toISOString(), '2026-12-01T20:20:00.000Z');
    assert.equal(end?.toISOString(), '2026-12-01T20:50:00.000Z');
    assert.equal(parseRfc3339Instant('2026-12-01T17:20:00'), null);
    assert.equal(parseRfc3339Instant('2026-02-30T17:20:00-03:00'), null);
    assert.equal(isValidTimeZone('America/Fortaleza'), true);
    assert.equal(isValidTimeZone('Fuso/Inexistente'), false);
  });

  await t.test('resolve janela de data civil e semana no fuso America/Fortaleza', () => {
    const dayWindow = parseSessionsQuery({ date: '2026-12-01', timeZone: 'America/Fortaleza' });
    assert.equal(dayWindow.from.toISOString(), '2026-12-01T03:00:00.000Z');
    assert.equal(dayWindow.to.toISOString(), '2026-12-02T03:00:00.000Z');

    // 2026-12-02 é quarta-feira; a semana civil começa na segunda-feira 2026-11-30
    const weekWindow = parseSessionsQuery({ week: '2026-12-02', timeZone: 'America/Fortaleza' });
    assert.equal(weekWindow.from.toISOString(), '2026-11-30T03:00:00.000Z');
    assert.equal(weekWindow.to.toISOString(), '2026-12-07T03:00:00.000Z');
  });

  await t.test('rejeita intervalos invertidos ou filtros ausentes com VALIDATION_ERROR', () => {
    assert.throws(
      () => parseSessionsQuery({ from: '2026-12-01T18:00:00-03:00', to: '2026-12-01T17:00:00-03:00' }),
      (err) => {
        assert.equal(err.getStatus(), 400);
        assert.equal(err.getResponse().error.code, 'VALIDATION_ERROR');
        assert.ok(err.getResponse().error.details.some((d) => d.field === 'to'));
        return true;
      },
    );
  });
});
