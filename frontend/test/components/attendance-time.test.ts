import { expect, it, vi } from 'vitest';
import { changeLocalStatus } from '../../src/demo/local-agenda';
import type { ApiSession } from '../../src/types/agenda';

it('bloqueia presença e falta antes do término também na demonstração', () => {
  const session: ApiSession = { id: 'sessao-ficticia', patientId: 'paciente-ficticio', professionalId: 'profissional-ficticia',
    startsAt: '2099-01-01T12:00:00Z', endsAt: '2099-01-01T12:30:00Z', timeZone: 'America/Fortaleza', status: 'CONFIRMED' };
  const state = { sessions: [session], userCurrent: { id: session.professionalId, name: 'Profissional Fictícia', role: 'ADMIN' as const },
    setSessions: vi.fn(), setDataSelected: vi.fn(), showToast: vi.fn() };
  expect(() => changeLocalStatus(session.id, 'COMPLETED', 'SINGLE', state)).toThrow(/fim previsto/);
  expect(() => changeLocalStatus(session.id, 'MISSED', 'SINGLE', state)).toThrow(/fim previsto/);
  expect(state.setSessions).not.toHaveBeenCalled();
  changeLocalStatus(session.id, 'CANCELLED', 'SINGLE', state);
  expect(state.setSessions).toHaveBeenCalledOnce();
});
