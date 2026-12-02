const { test } = require('node:test');
const assert = require('node:assert/strict');
const { AgendaAttendanceService } = require('../dist/agenda/agenda-attendance.service');

test('presença e falta exigem o fim previsto, inclusive em correções', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-01T12:00:00Z') });
  const user = { role: 'ADMIN', professionalId: '11111111-1111-4111-8111-111111111111' };
  const id = '55555555-5555-4555-8555-555555555555';
  const existing = { id, status: 'CONFIRMED', professionalId: user.professionalId, endsAt: new Date('2026-12-01T12:00:01Z') };
  let writes = 0;
  const tx = {
    session: { updateMany: async () => { writes++; return { count: 1 }; }, findUniqueOrThrow: async () => existing },
    sessionStatusChange: { create: async () => undefined },
  };
  const rules = { findAppointmentAuthorized: async () => existing, serializeAppointment: (item) => item,
    handleErrorPersistence: (error) => error };
  const service = new AgendaAttendanceService({ $transaction: async (fn) => fn(tx) }, rules, {}, { syncConsumptionInTransaction: async () => undefined });
  for (const status of ['COMPLETED', 'MISSED']) {
    await assert.rejects(service.changeStatus(user, id, { status }), (error) => error.getStatus() === 400);
  }
  assert.equal(writes, 0);
  existing.status = 'CANCELLED';
  await assert.rejects(service.changeStatus(user, id, { status: 'COMPLETED', correction: true }), (error) => error.getStatus() === 400);
  existing.status = 'CONFIRMED';
  existing.endsAt = new Date('2026-12-01T12:00:00Z');
  await service.changeStatus(user, id, { status: 'COMPLETED' });
  assert.equal(writes, 1);
  existing.endsAt = new Date('2026-12-01T13:00:00Z');
  await service.changeStatus(user, id, { status: 'CANCELLED' });
  assert.equal(writes, 2);
});
