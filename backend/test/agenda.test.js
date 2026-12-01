const { test: test } = require('node:test');
const check = require('node:assert/strict');
const {
  parseZonedInstant,
  parseSessionsQuery,
  isValidTimeZone,
  generateWeeklyIntervals,
  extractLocalTimeParts,
  shiftOccurrenceInTimeZone,
} = require('../dist/agenda/agenda.validation');

test('validação de instantes RFC 3339, fuso horário e janelas de data/semana', async (t) => {
  await t.test('aceita instantes RFC 3339 com offset explícito e rejeita datas sem offset ou inválidas', () => {
    const startsAt = parseZonedInstant('2026-12-01T17:20:00-03:00');
    const end = parseZonedInstant('2026-12-01T17:50:00-03:00');
    check.equal(startsAt?.toISOString(), '2026-12-01T20:20:00.000Z');
    check.equal(end?.toISOString(), '2026-12-01T20:50:00.000Z');
    check.equal(parseZonedInstant('2026-12-01T17:20:00'), null);
    check.equal(parseZonedInstant('2026-02-30T17:20:00-03:00'), null);
    check.equal(isValidTimeZone('America/Fortaleza'), true);
    check.equal(isValidTimeZone('Fuso/Inexistente'), false);
  });

  await t.test('resolve janela de data civil e semana no fuso America/Fortaleza', () => {
    const dayInterval = parseSessionsQuery({ date: '2026-12-01', timeZone: 'America/Fortaleza' });
    check.equal(dayInterval.from.toISOString(), '2026-12-01T03:00:00.000Z');
    check.equal(dayInterval.to.toISOString(), '2026-12-02T03:00:00.000Z');

    // 2026-12-02 é quarta-feira; a semana civil começa na segunda-feira 2026-11-30
    const weekInterval = parseSessionsQuery({ week: '2026-12-02', timeZone: 'America/Fortaleza' });
    check.equal(weekInterval.from.toISOString(), '2026-11-30T03:00:00.000Z');
    check.equal(weekInterval.to.toISOString(), '2026-12-07T03:00:00.000Z');
  });

  await t.test('rejeita intervalos invertidos ou filtros ausentes com VALIDATION_ERROR', () => {
    check.throws(
      () => parseSessionsQuery({ from: '2026-12-01T18:00:00-03:00', to: '2026-12-01T17:00:00-03:00' }),
      (error) => {
        check.equal(error.getStatus(), 400);
        check.equal(error.getResponse().error.code, 'VALIDATION_ERROR');
        check.ok(error.getResponse().error.details.some((detail) => detail.field === 'to'));
        return true;
      },
    );
  });

  await t.test('série semanal de 1 a 3 meses mantém hora, minuto de início e duração em cada ocorrência', () => {
    const startsAt = parseZonedInstant('2026-12-01T17:20:00-03:00');
    const end = parseZonedInstant('2026-12-01T17:50:00-03:00');
    for (const months of [1, 2, 3]) {
      const occurrences = generateWeeklyIntervals(startsAt, end, 'America/Fortaleza', months);
      check.ok(occurrences.length >= months * 4);
      for (const occurrence of occurrences) {
        const parts = extractLocalTimeParts(occurrence.startsAt, 'America/Fortaleza');
        check.equal(parts.hour, 17);
        check.equal(parts.minute, 20);
        check.equal(parts.second, 0);
        check.equal(occurrence.endsAt.getTime() - occurrence.startsAt.getTime(), 30 * 60 * 1000);
      }
    }
  });

  await t.test('deslocamento em série aplica novo horário e duração preservando intervalo semanal entre ocorrências', () => {
    const oldAnchorStart = parseZonedInstant('2026-12-08T17:20:00-03:00');
    const newAnchorStart = parseZonedInstant('2026-12-09T18:15:00-03:00');
    const newAnchorEnd = parseZonedInstant('2026-12-09T19:00:00-03:00');
    const oldNextWeekStart = parseZonedInstant('2026-12-15T17:20:00-03:00');

    const shifted = shiftOccurrenceInTimeZone(
      oldNextWeekStart,
      oldAnchorStart,
      newAnchorStart,
      newAnchorEnd,
      'America/Fortaleza',
    );
    check.equal(shifted.startsAt.toISOString(), '2026-12-16T21:15:00.000Z');
    check.equal(shifted.endsAt.toISOString(), '2026-12-16T22:00:00.000Z');
  });
});
