import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { SessionFormModal } from '../../src/components/agenda/SessionFormModal';
import type { ApiPackage, PatientCatalogItem, ProfessionalCatalogItem } from '../../src/types/agenda';

const patients = [{ id: 'patient-1', name: 'Paciente Fictício' }, { id: 'patient-2', name: 'Outro Paciente' }] as PatientCatalogItem[];
const professionals = [{ id: 'pro-1', name: 'Profissional Um' }, { id: 'pro-2', name: 'Profissional Dois' }] as ProfessionalCatalogItem[];
const packages = [
  { id: 'pkg-1', patientId: 'patient-1', coverageType: 'PRIVATE', totalSessions: 10, usedSessions: 0, remainingSessions: 10 },
  { id: 'pkg-2', patientId: 'patient-1', coverageType: 'PRIVATE', totalSessions: 10, usedSessions: 10, remainingSessions: 0 },
] as ApiPackage[];

it('exige escolha explícita de paciente e pacote e mantém o filtro de profissional', async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn().mockResolvedValue(undefined);
  render(<SessionFormModal dataDefault="2099-01-02" patients={patients} professionals={professionals} packages={packages} idUserCurrent="pro-1" roleUserCurrent="ADMIN" professionalFilter="pro-2" onClose={vi.fn()} onSubmit={onSubmit} />);
  const patient = screen.getByLabelText('Paciente');
  const pkg = screen.getByLabelText('Pacote de sessões');
  expect(patient).toHaveValue('');
  expect(pkg).toHaveValue('');
  expect(screen.getByLabelText('Profissional')).toHaveValue('pro-2');
  await user.selectOptions(patient, 'patient-1');
  expect(pkg).toHaveValue('');
  expect(screen.getByRole('option', { name: /10\/10 utilizadas/ })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Início (horário livre)'), { target: { value: '09:00' } });
  fireEvent.change(screen.getByLabelText('Fim (horário livre)'), { target: { value: '10:00' } });
  await user.click(screen.getByRole('button', { name: 'Criar agendamento' }));
  expect(onSubmit).not.toHaveBeenCalled();
  await user.selectOptions(pkg, 'pkg-1');
  await user.selectOptions(patient, 'patient-2');
  expect(pkg).toHaveValue('');
  await user.selectOptions(pkg, 'none');
  await user.click(screen.getByRole('button', { name: 'Criar agendamento' }));
  expect(onSubmit).not.toHaveBeenCalled();
  expect(screen.getByText('Escolha o local do atendimento.')).toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText('Local do atendimento'), 'HOME');
  await user.click(screen.getByRole('button', { name: 'Criar agendamento' }));
  expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ patientId: 'patient-2', professionalId: 'pro-2', packageId: null, serviceLocation: 'HOME' }));
});

it('define a própria profissional para a parceira', () => {
  render(<SessionFormModal dataDefault="2099-01-02" patients={patients} professionals={professionals} idUserCurrent="pro-1" roleUserCurrent="PARTNER" professionalFilter="pro-2" onClose={vi.fn()} onSubmit={vi.fn()} />);
  expect(screen.getByLabelText('Profissional')).toHaveValue('pro-1');
  expect(screen.getByLabelText('Profissional')).toBeDisabled();
});
