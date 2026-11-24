const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  parseRfc3339Instant,
  parseSessionsQuery,
  isValidTimeZone,
  buildWeeklySeriesIntervals,
  extractZonedWallTimeParts,
  shiftOccurrenceInTimeZone,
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

  await t.test('série semanal de 1 a 3 meses mantém hora, minuto de início e duração em cada ocorrência', () => {
    const start = parseRfc3339Instant('2026-12-01T17:20:00-03:00');
    const end = parseRfc3339Instant('2026-12-01T17:50:00-03:00');
    for (const months of [1, 2, 3]) {
      const occurrences = buildWeeklySeriesIntervals(start, end, 'America/Fortaleza', months);
      assert.ok(occurrences.length >= months * 4);
      for (const occ of occurrences) {
        const parts = extractZonedWallTimeParts(occ.startsAt, 'America/Fortaleza');
        assert.equal(parts.hour, 17);
        assert.equal(parts.minute, 20);
        assert.equal(parts.second, 0);
        assert.equal(occ.endsAt.getTime() - occ.startsAt.getTime(), 30 * 60 * 1000);
      }
    }
  });

  await t.test('deslocamento em série aplica novo horário e duração preservando intervalo semanal entre ocorrências', () => {
    const anchorOldStart = parseRfc3339Instant('2026-12-08T17:20:00-03:00');
    const anchorNewStart = parseRfc3339Instant('2026-12-09T18:15:00-03:00');
    const anchorNewEnd = parseRfc3339Instant('2026-12-09T19:00:00-03:00');
    const nextWeekOldStart = parseRfc3339Instant('2026-12-15T17:20:00-03:00');

    const shifted = shiftOccurrenceInTimeZone(
      nextWeekOldStart,
      anchorOldStart,
      anchorNewStart,
      anchorNewEnd,
      'America/Fortaleza',
    );
    assert.equal(shifted.startsAt.toISOString(), '2026-12-16T21:15:00.000Z');
    assert.equal(shifted.endsAt.toISOString(), '2026-12-16T22:00:00.000Z');
  });
});
