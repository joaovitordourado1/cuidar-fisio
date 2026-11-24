const { test: testar } = require('node:test');
const verificar = require('node:assert/strict');
const {
  interpretarInstanteComFuso,
  interpretarConsultaSessoes,
  fusoValido,
  gerarIntervalosSemanais,
  extrairPartesHorarioLocal,
  deslocarOcorrenciaNoFuso,
} = require('../dist/agenda/agenda.validacao');

testar('validação de instantes RFC 3339, fuso horário e janelas de data/semana', async (teste) => {
  await teste.test('aceita instantes RFC 3339 com offset explícito e rejeita datas sem offset ou inválidas', () => {
    const inicio = interpretarInstanteComFuso('2026-12-01T17:20:00-03:00');
    const fim = interpretarInstanteComFuso('2026-12-01T17:50:00-03:00');
    verificar.equal(inicio?.toISOString(), '2026-12-01T20:20:00.000Z');
    verificar.equal(fim?.toISOString(), '2026-12-01T20:50:00.000Z');
    verificar.equal(interpretarInstanteComFuso('2026-12-01T17:20:00'), null);
    verificar.equal(interpretarInstanteComFuso('2026-02-30T17:20:00-03:00'), null);
    verificar.equal(fusoValido('America/Fortaleza'), true);
    verificar.equal(fusoValido('Fuso/Inexistente'), false);
  });

  await teste.test('resolve janela de data civil e semana no fuso America/Fortaleza', () => {
    const intervaloDia = interpretarConsultaSessoes({ date: '2026-12-01', timeZone: 'America/Fortaleza' });
    verificar.equal(intervaloDia.from.toISOString(), '2026-12-01T03:00:00.000Z');
    verificar.equal(intervaloDia.to.toISOString(), '2026-12-02T03:00:00.000Z');

    // 2026-12-02 é quarta-feira; a semana civil começa na segunda-feira 2026-11-30
    const intervaloSemana = interpretarConsultaSessoes({ week: '2026-12-02', timeZone: 'America/Fortaleza' });
    verificar.equal(intervaloSemana.from.toISOString(), '2026-11-30T03:00:00.000Z');
    verificar.equal(intervaloSemana.to.toISOString(), '2026-12-07T03:00:00.000Z');
  });

  await teste.test('rejeita intervalos invertidos ou filtros ausentes com VALIDATION_ERROR', () => {
    verificar.throws(
      () => interpretarConsultaSessoes({ from: '2026-12-01T18:00:00-03:00', to: '2026-12-01T17:00:00-03:00' }),
      (erro) => {
        verificar.equal(erro.getStatus(), 400);
        verificar.equal(erro.getResponse().error.code, 'VALIDATION_ERROR');
        verificar.ok(erro.getResponse().error.details.some((detalhe) => detalhe.field === 'to'));
        return true;
      },
    );
  });

  await teste.test('série semanal de 1 a 3 meses mantém hora, minuto de início e duração em cada ocorrência', () => {
    const inicio = interpretarInstanteComFuso('2026-12-01T17:20:00-03:00');
    const fim = interpretarInstanteComFuso('2026-12-01T17:50:00-03:00');
    for (const meses of [1, 2, 3]) {
      const ocorrencias = gerarIntervalosSemanais(inicio, fim, 'America/Fortaleza', meses);
      verificar.ok(ocorrencias.length >= meses * 4);
      for (const ocorrencia of ocorrencias) {
        const partes = extrairPartesHorarioLocal(ocorrencia.startsAt, 'America/Fortaleza');
        verificar.equal(partes.hora, 17);
        verificar.equal(partes.minuto, 20);
        verificar.equal(partes.segundo, 0);
        verificar.equal(ocorrencia.endsAt.getTime() - ocorrencia.startsAt.getTime(), 30 * 60 * 1000);
      }
    }
  });

  await teste.test('deslocamento em série aplica novo horário e duração preservando intervalo semanal entre ocorrências', () => {
    const inicioAntigoAncora = interpretarInstanteComFuso('2026-12-08T17:20:00-03:00');
    const novoInicioAncora = interpretarInstanteComFuso('2026-12-09T18:15:00-03:00');
    const novoFimAncora = interpretarInstanteComFuso('2026-12-09T19:00:00-03:00');
    const inicioAntigoProximaSemana = interpretarInstanteComFuso('2026-12-15T17:20:00-03:00');

    const deslocado = deslocarOcorrenciaNoFuso(
      inicioAntigoProximaSemana,
      inicioAntigoAncora,
      novoInicioAncora,
      novoFimAncora,
      'America/Fortaleza',
    );
    verificar.equal(deslocado.startsAt.toISOString(), '2026-12-16T21:15:00.000Z');
    verificar.equal(deslocado.endsAt.toISOString(), '2026-12-16T22:00:00.000Z');
  });
});
