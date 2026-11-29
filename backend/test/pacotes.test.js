const { test: testar } = require('node:test');
const verificar = require('node:assert/strict');
const {
  calcularMotivoConsumoPacote,
  validarCriacaoPacote,
} = require('../dist/pacotes/pacotes.validacao');

testar('política de consumo de pacotes (US08–US09) e separação de quitação financeira', async (teste) => {
  await teste.test('realizado abate sessão; falta em convênio abate como falta sem virar presença; desmarcação prévia não conta', () => {
    verificar.equal(calcularMotivoConsumoPacote('COMPLETED', 'PRIVATE'), 'COMPLETED_ATTENDANCE');
    verificar.equal(calcularMotivoConsumoPacote('COMPLETED', 'HEALTH_PLAN'), 'COMPLETED_ATTENDANCE');

    // Falta sem aviso no convênio (RN02 / US09) contabiliza sem virar presença
    verificar.equal(
      calcularMotivoConsumoPacote('MISSED', 'HEALTH_PLAN'),
      'UNNOTIFIED_HEALTH_PLAN_ABSENCE',
    );
    // Falta em pacote particular não consome sessão automaticamente
    verificar.equal(calcularMotivoConsumoPacote('MISSED', 'PRIVATE'), null);

    // Desmarcação prévia (CANCELLED) e agendamento confirmado (CONFIRMED) não consomem sessão
    verificar.equal(calcularMotivoConsumoPacote('CANCELLED', 'HEALTH_PLAN'), null);
    verificar.equal(calcularMotivoConsumoPacote('CANCELLED', 'PRIVATE'), null);
    verificar.equal(calcularMotivoConsumoPacote('CONFIRMED', 'HEALTH_PLAN'), null);
    verificar.equal(calcularMotivoConsumoPacote('CONFIRMED', 'PRIVATE'), null);
  });

  await teste.test('rejeita atributos financeiros no pacote (saldo de sessões não é quitação financeira)', () => {
    verificar.throws(
      () =>
        validarCriacaoPacote({
          patientId: '33333333-3333-4333-8333-333333333333',
          totalSessions: 10,
          coverageType: 'PRIVATE',
          paid: true,
        }),
      (erro) => {
        verificar.equal(erro.getStatus(), 400);
        verificar.equal(erro.getResponse().error.code, 'VALIDATION_ERROR');
        verificar.ok(erro.getResponse().error.details.some((d) => d.field === 'paid'));
        return true;
      },
    );
  });
});
