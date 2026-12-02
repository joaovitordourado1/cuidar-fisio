import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { PatientsWorkspace } from '../../src/components/workspaces/PatientsWorkspace';
import type { ApiPackage } from '../../src/types/agenda';
import type { DemoPatient } from '../../src/types/demo';

const patient: DemoPatient = { id: 'patient', name: 'Paciente Fictício', birth: '', cpf: '', phone: '', responsible: '', address: '', plan: 'Particular', used: 0, total: 0, paid: false };
const packages: ApiPackage[] = [
  { id: 'one', patientId: 'patient', coverageType: 'PRIVATE', totalSessions: 2, usedSessions: 2, remainingSessions: 0, completedSessionsCount: 2, healthPlanBillableAbsencesCount: 0, consumptions: [{ id: 'consumption', sessionId: 'session', sessionStartsAt: '2026-12-01T12:00:00Z', sessionEndsAt: '2026-12-01T12:30:00Z', reason: 'COMPLETED_ATTENDANCE', recordedById: 'pro', recordedAt: '2026-12-01T12:30:00Z' }] },
  { id: 'two', patientId: 'patient', coverageType: 'HEALTH_PLAN', totalSessions: 10, usedSessions: 0, remainingSessions: 10, completedSessionsCount: 0, healthPlanBillableAbsencesCount: 0, consumptions: [] },
];

it('mostra todos os pacotes, saldos e consumos e impede quantidades inválidas', async () => {
  const user = userEvent.setup();
  const onCreatePackage = vi.fn().mockResolvedValue(undefined);
  render(<PatientsWorkspace patients={[patient]} sessions={[]} packages={packages} assessments={{}} evolutions={[]} roleUser="ADMIN" professional={{ id: "pro", name: "Profissional Fictícia", role: "ADMIN" }} clinicalDrafts={new Map()} onSavePatient={vi.fn()} onCreatePackage={onCreatePackage} onSaveAssessment={vi.fn()} onSaveEvolution={vi.fn()} />);
  expect(screen.getByText(/2 pacotes/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Ver ficha →' }));
  expect(screen.getByText('Pacote 1 · Particular')).toBeInTheDocument();
  expect(screen.getByText('Pacote 2 · Convênio')).toBeInTheDocument();
  expect(screen.getByText(/0 sessões restantes · Esgotado/)).toBeInTheDocument();
  expect(screen.getByText('Presença realizada')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /Novo pacote/ }));
  const dialog = screen.getByRole('dialog');
  for (const value of ['0', '201', '1.5', '']) {
    fireEvent.change(within(dialog).getByLabelText('Total de sessões'), { target: { value } });
    await user.click(within(dialog).getByRole('button', { name: 'Criar pacote' }));
    expect(onCreatePackage).not.toHaveBeenCalled();
    expect(within(dialog).getByText('Informe uma quantidade inteira de sessões entre 1 e 200.')).toBeInTheDocument();
  }
  fireEvent.change(within(dialog).getByLabelText('Total de sessões'), { target: { value: '200' } });
  await user.click(within(dialog).getByRole('button', { name: 'Criar pacote' }));
  expect(onCreatePackage).toHaveBeenCalledWith(expect.objectContaining({ totalSessions: 200 }));
});
