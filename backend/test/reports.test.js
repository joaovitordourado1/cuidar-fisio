const { test: test } = require('node:test');
const check = require('node:assert/strict');
const {
  parsePagination,
  parseWeeklySummaryQuery,
  parseMonthlySummaryQuery,
} = require('../dist/reports/reports.validation');

test('validação de histórico paginado e filtros de relatórios operacionais (US12, US23, US26)', async (t) => {
  await t.test('interpreta paginação padrão e rejeita parâmetros fora da faixa', () => {
    check.deepEqual(parsePagination({}), { page: 1, limit: 20 });
    check.deepEqual(parsePagination({ page: '2', limit: '15' }), { page: 2, limit: 15 });
    const filterData = parsePagination({
      fromDate: '2026-05-15',
      timeZone: 'America/Fortaleza',
    });
    check.equal(filterData.fromDate, '2026-05-15');
    check.equal(filterData.fromInstant.toISOString(), '2026-05-15T03:00:00.000Z');
    check.throws(
      () => parsePagination({ page: '0' }),
      (error) => {
        check.equal(error.getStatus(), 400);
        check.equal(error.getResponse().error.code, 'VALIDATION_ERROR');
        return true;
      },
    );
    check.throws(
      () => parsePagination({ limit: '51' }),
      (error) => {
        check.equal(error.getStatus(), 400);
        return true;
      },
    );
  });

  await t.test('calcula limites da semana civil e do mês no fuso America/Fortaleza', () => {
    // 2026-12-03 é quinta-feira -> semana de segunda 2026-11-30 a domingo 2026-12-06
    const week = parseWeeklySummaryQuery({
      week: '2026-12-03',
      timeZone: 'America/Fortaleza',
    });
    check.equal(week.weekStart, '2026-11-30');
    check.equal(week.weekEnd, '2026-12-06');
    check.equal(week.from.toISOString(), '2026-11-30T03:00:00.000Z');
    check.equal(week.to.toISOString(), '2026-12-07T03:00:00.000Z');

    const month = parseMonthlySummaryQuery({
      month: '2026-12',
      timeZone: 'America/Fortaleza',
    });
    check.equal(month.month, '2026-12');
    check.equal(month.from.toISOString(), '2026-12-01T03:00:00.000Z');
    check.equal(month.to.toISOString(), '2027-01-01T03:00:00.000Z');
  });
});
