import { expect, it } from 'vitest';
import { updateLocalPackageConsumption } from '../../src/demo/local-agenda';
import type { ApiPackage, ApiSession, AuthProfessional } from '../../src/types/agenda';

const user: AuthProfessional = { id: 'professional', name: 'Profissional Fictícia', role: 'ADMIN' };
const session: ApiSession = { id: 'session', patientId: 'patient', professionalId: user.id, packageId: 'one', startsAt: '2026-01-01T12:00:00Z', endsAt: '2026-01-01T12:30:00Z', timeZone: 'America/Fortaleza', status: 'CONFIRMED' };
const pkg = (id: string, coverageType: ApiPackage['coverageType']): ApiPackage => ({ id, patientId: 'patient', coverageType, totalSessions: 1, usedSessions: 0, remainingSessions: 1, completedSessionsCount: 0, healthPlanBillableAbsencesCount: 0, consumptions: [] });

it('demonstração debita, transfere, corrige e estorna consumo sem duplicar', () => {
  let packages = [pkg('one', 'HEALTH_PLAN'), pkg('two', 'PRIVATE')];
  packages = updateLocalPackageConsumption(packages, session, 'COMPLETED', 'one', user);
  packages = updateLocalPackageConsumption(packages, session, 'COMPLETED', 'one', user);
  expect(packages[0].usedSessions).toBe(1);
  packages = updateLocalPackageConsumption(packages, session, 'MISSED', 'one', user);
  expect(packages[0].healthPlanBillableAbsencesCount).toBe(1);
  packages = updateLocalPackageConsumption(packages, session, 'MISSED', 'two', user);
  expect(packages.map((p) => p.usedSessions)).toEqual([0, 0]);
  packages = updateLocalPackageConsumption(packages, session, 'COMPLETED', 'two', user);
  expect(packages.map((p) => p.usedSessions)).toEqual([0, 1]);
  expect(() => updateLocalPackageConsumption(packages, { ...session, id: 'other' }, 'COMPLETED', 'two', user)).toThrow(/saldo/);
  packages = updateLocalPackageConsumption(packages, session, 'CANCELLED', null, user);
  expect(packages.map((p) => p.usedSessions)).toEqual([0, 0]);
});
