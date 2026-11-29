const { test: testar } = require('node:test');
const verificar = require('node:assert/strict');
const {
  interpretarPaginacao,
  interpretarConsultaResumoSemanal,
  interpretarConsultaResumoMensal,
} = require('../dist/relatorios/relatorios.validacao');

testar('validação de histórico paginado e filtros de relatórios operacionais (US12, US23, US26)', async (teste) => {
  await teste.test('interpreta paginação padrão e rejeita parâmetros fora da faixa', () => {
    verificar.deepEqual(interpretarPaginacao({}), { page: 1, limit: 20 });
    verificar.deepEqual(interpretarPaginacao({ page: '2', limit: '15' }), { page: 2, limit: 15 });
    const filtroData = interpretarPaginacao({
      fromDate: '2026-05-15',
      timeZone: 'America/Fortaleza',
    });
    verificar.equal(filtroData.fromDate, '2026-05-15');
    verificar.equal(filtroData.fromInstant.toISOString(), '2026-05-15T03:00:00.000Z');
    verificar.throws(
      () => interpretarPaginacao({ page: '0' }),
      (erro) => {
        verificar.equal(erro.getStatus(), 400);
        verificar.equal(erro.getResponse().error.code, 'VALIDATION_ERROR');
        return true;
      },
    );
    verificar.throws(
      () => interpretarPaginacao({ limit: '51' }),
      (erro) => {
        verificar.equal(erro.getStatus(), 400);
        return true;
      },
    );
  });

  await teste.test('calcula limites da semana civil e do mês no fuso America/Fortaleza', () => {
    // 2026-12-03 é quinta-feira -> semana de segunda 2026-11-30 a domingo 2026-12-06
    const semana = interpretarConsultaResumoSemanal({
      week: '2026-12-03',
      timeZone: 'America/Fortaleza',
    });
    verificar.equal(semana.weekStart, '2026-11-30');
    verificar.equal(semana.weekEnd, '2026-12-06');
    verificar.equal(semana.from.toISOString(), '2026-11-30T03:00:00.000Z');
    verificar.equal(semana.to.toISOString(), '2026-12-07T03:00:00.000Z');

    const mes = interpretarConsultaResumoMensal({
      month: '2026-12',
      timeZone: 'America/Fortaleza',
    });
    verificar.equal(mes.month, '2026-12');
    verificar.equal(mes.from.toISOString(), '2026-12-01T03:00:00.000Z');
    verificar.equal(mes.to.toISOString(), '2027-01-01T03:00:00.000Z');
  });
});
