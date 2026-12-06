import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { PatientsWorkspace } from '../../src/components/workspaces/PatientsWorkspace';
import { agendaApi, ApiClientError, clinicalApi } from '../../src/lib/api';
import type { ApiAttendanceHistoryResponse, ApiPatientSessionsResponse, AuthProfessional } from '../../src/types/agenda';
import type { DemoPatient } from '../../src/types/demo';

afterEach(() => vi.restoreAllMocks());

const professional: AuthProfessional = { id: 'prof-1', name: 'Admin Fictícia', role: 'ADMIN' };
const patient: DemoPatient = {
  id: 'pat-1',
  name: 'Paciente Fictício',
  birth: '2015-05-10',
  cpf: '00000000191',
  phone: '85999999999',
  address: 'Rua Fictícia, 10',
  responsible: 'Responsável Fictício',
  plan: 'Particular',
  package: 10,
  used: 2,
};

function renderWorkspace(onLoadHistoryAttendance: (patientId: string, page: number, from?: string, to?: string) => Promise<ApiAttendanceHistoryResponse | null>) {
  vi.spyOn(clinicalApi, 'getPatient').mockResolvedValue({
    id: patient.id,
    name: patient.name,
    birthDate: patient.birth,
    cpf: patient.cpf,
    phone: patient.phone,
    address: patient.address,
    guardian: patient.responsible,
  });
  return render(
    <PatientsWorkspace
      patients={[patient]}
      sessions={[]}
      packages={[]}
      assessments={{}}
      evolutions={[]}
      roleUser="ADMIN"
      professional={professional}
      clinicalToken="token-ficticio"
      clinicalDrafts={new Map()}
      recordInitial={patient.id}
      onSavePatient={vi.fn(async () => {})}
      onCreatePackage={vi.fn(async () => {})}
      onLoadHistoryAttendance={onLoadHistoryAttendance}
      onSaveAssessment={vi.fn()}
      onSaveEvolution={vi.fn()}
    />,
  );
}

it('consulta todas as sessões do paciente pela API independente da agenda com filtros e paginação', async () => {
  const user = userEvent.setup();
  const page1: ApiPatientSessionsResponse = {
    patientId: patient.id,
    patientName: patient.name,
    totalSessions: 2,
    page: 1,
    limit: 20,
    hasMore: true,
    items: [
      {
        sessionId: 'sess-1',
        patientId: patient.id,
        sessionDate: '2025-02-10',
        startsAt: '2025-02-10T12:00:00.000Z',
        endsAt: '2025-02-10T12:50:00.000Z',
        timeZone: 'America/Fortaleza',
        status: 'MISSED',
        serviceLocation: 'CLINIC',
        professional: { id: 'prof-1', name: 'Admin Fictícia' },
        packageId: null,
        consumptionReason: null,
      },
    ],
  };
  const page2: ApiPatientSessionsResponse = {
    ...page1,
    page: 2,
    hasMore: false,
    items: [
      {
        ...page1.items[0],
        sessionId: 'sess-2',
        sessionDate: '2025-01-05',
        status: 'COMPLETED',
        professional: { id: 'prof-2', name: 'Parceira Fictícia' },
      },
    ],
  };

  const listSpy = vi
    .spyOn(agendaApi, 'listPatientSessions')
    .mockImplementation(async (_token, _id, params) => (params?.page === 2 ? page2 : page1));

  renderWorkspace(async () => ({
    patientId: patient.id,
    patientName: patient.name,
    totalCompleted: 1,
    items: [],
    page: 1,
    limit: 10,
    hasMore: false,
  }));

  await user.click(screen.getByRole('button', { name: 'Histórico de presença' }));
  await user.click(screen.getByRole('button', { name: 'Todos os registros' }));

  expect(await screen.findByText(/Atendimento · Admin Fictícia/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Próxima página →' }));
  expect(await screen.findByText(/Atendimento · Parceira Fictícia/)).toBeInTheDocument();

  await user.selectOptions(screen.getByLabelText('Status'), 'MISSED');
  await waitFor(() =>
    expect(listSpy).toHaveBeenCalledWith(
      'token-ficticio',
      patient.id,
      expect.objectContaining({ status: 'MISSED', page: 1 }),
    ),
  );
});

it('carrega todas as páginas antes de imprimir relatório dedicado e bloqueia erro sem imprimir', async () => {
  const user = userEvent.setup();
  const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
  const item1 = {
    sessionId: 's-1',
    patientId: patient.id,
    attendanceDate: '2025-01-10',
    startsAt: '2025-01-10T12:00:00.000Z',
    endsAt: '2025-01-10T12:50:00.000Z',
    timeZone: 'America/Fortaleza',
    status: 'COMPLETED' as const,
    professional: { id: 'prof-1', name: 'Admin Fictícia' },
    packageId: null,
  };
  const item2 = {
    sessionId: 's-2',
    patientId: patient.id,
    attendanceDate: '2025-01-17',
    startsAt: '2025-01-17T13:00:00.000Z',
    endsAt: '2025-01-17T14:10:00.000Z',
    timeZone: 'America/Fortaleza',
    status: 'COMPLETED' as const,
    professional: { id: 'prof-2', name: 'Parceira Fictícia' },
    packageId: null,
  };

  vi.spyOn(agendaApi, 'loadAllAttendanceHistory')
    .mockRejectedValueOnce(new Error('falha'))
    .mockResolvedValueOnce({
      patientId: patient.id,
      patientName: patient.name,
      totalCompleted: 2,
      items: [item1, item2],
      page: 1,
      limit: 2,
      hasMore: false,
    });

  renderWorkspace(async () => ({
    patientId: patient.id,
    patientName: patient.name,
    totalCompleted: 2,
    items: [item1],
    page: 1,
    limit: 1,
    hasMore: true,
  }));

  await user.click(screen.getByRole('button', { name: 'Histórico de presença' }));
  const printButton = await screen.findByRole('button', { name: /Imprimir relatório/ });
  await waitFor(() => expect(printButton).toBeEnabled());

  // Primeira tentativa falha: exibe erro e não chama window.print
  await user.click(printButton);
  expect(await screen.findByRole('alert')).toHaveTextContent(/Não foi possível carregar todas as páginas/);
  expect(printSpy).not.toHaveBeenCalled();

  // Segunda tentativa carrega todas as páginas e renderiza relatório dedicado
  await user.click(printButton);
  await waitFor(() => expect(printSpy).toHaveBeenCalledTimes(1));
  const report = screen.getByRole('region', { name: 'Relatório de comparecimentos' });
  expect(within(report).getByText('Paciente Fictício')).toBeInTheDocument();
  expect(within(report).getByText('2 h')).toBeInTheDocument();
  expect(within(report).getByText('Admin Fictícia, Parceira Fictícia')).toBeInTheDocument();
  expect(within(report).getByText(/não presume nem substitui assinatura/)).toBeInTheDocument();
  expect(within(report).getByText('10/01/2025')).toBeInTheDocument();
  expect(within(report).getByText('17/01/2025')).toBeInTheDocument();
});

it('exibe aviso informativo amigável quando histórico de presença retorna 404 para parceiro sem vínculo', async () => {
  const user = userEvent.setup();
  vi.spyOn(clinicalApi, 'getPatient').mockResolvedValue({
    id: patient.id,
    name: patient.name,
    birthDate: patient.birth,
    cpf: patient.cpf,
    phone: patient.phone,
    address: patient.address,
    guardian: patient.responsible,
  });
  const notFound = new ApiClientError(404, {
    error: { code: 'NOT_FOUND', message: 'Paciente não encontrado.', details: [] },
  });

  render(
    <PatientsWorkspace
      patients={[patient]}
      sessions={[]}
      packages={[]}
      assessments={{}}
      evolutions={[]}
      roleUser="PARTNER"
      professional={{ id: 'partner-new', name: 'Parceiro Novo', role: 'PARTNER' }}
      clinicalToken="token-ficticio"
      clinicalDrafts={new Map()}
      recordInitial={patient.id}
      onSavePatient={vi.fn(async () => {})}
      onCreatePackage={vi.fn(async () => {})}
      onLoadHistoryAttendance={async () => {
        throw notFound;
      }}
      onSaveAssessment={vi.fn()}
      onSaveEvolution={vi.fn()}
    />,
  );

  await user.click(screen.getByRole('button', { name: 'Histórico de presença' }));
  expect(await screen.findByRole('status')).toHaveTextContent(
    /Histórico indisponível para este acesso/,
  );
  expect(screen.queryByText(/Não foi possível consultar o histórico na API/)).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Verificar novamente' })).toBeInTheDocument();
});
