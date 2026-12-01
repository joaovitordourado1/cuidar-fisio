const { test: test } = require('node:test');
const check = require('node:assert/strict');
const {
  calculatePackageConsumptionReason,
  validatePackageCreation,
} = require('../dist/packages/packages.validation');

test('política de consumo de pacotes (US08–US09) e separação de quitação financeira', async (t) => {
  await t.test('realizado abate sessão; falta em convênio abate como falta sem virar presença; desmarcação prévia não conta', () => {
    check.equal(calculatePackageConsumptionReason('COMPLETED', 'PRIVATE'), 'COMPLETED_ATTENDANCE');
    check.equal(calculatePackageConsumptionReason('COMPLETED', 'HEALTH_PLAN'), 'COMPLETED_ATTENDANCE');

    // Falta sem aviso no convênio (RN02 / US09) contabiliza sem virar presença
    check.equal(
      calculatePackageConsumptionReason('MISSED', 'HEALTH_PLAN'),
      'UNNOTIFIED_HEALTH_PLAN_ABSENCE',
    );
    // Falta em pacote particular não consome sessão automaticamente
    check.equal(calculatePackageConsumptionReason('MISSED', 'PRIVATE'), null);

    // Desmarcação prévia (CANCELLED) e agendamento confirmado (CONFIRMED) não consomem sessão
    check.equal(calculatePackageConsumptionReason('CANCELLED', 'HEALTH_PLAN'), null);
    check.equal(calculatePackageConsumptionReason('CANCELLED', 'PRIVATE'), null);
    check.equal(calculatePackageConsumptionReason('CONFIRMED', 'HEALTH_PLAN'), null);
    check.equal(calculatePackageConsumptionReason('CONFIRMED', 'PRIVATE'), null);
  });

  await t.test('rejeita atributos financeiros no pacote (saldo de sessões não é quitação financeira)', () => {
    check.throws(
      () =>
        validatePackageCreation({
          patientId: '33333333-3333-4333-8333-333333333333',
          totalSessions: 10,
          coverageType: 'PRIVATE',
          paid: true,
        }),
      (error) => {
        check.equal(error.getStatus(), 400);
        check.equal(error.getResponse().error.code, 'VALIDATION_ERROR');
        check.ok(error.getResponse().error.details.some((d) => d.field === 'paid'));
        return true;
      },
    );
  });
});
