import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import {
  buildReconciliationCsv,
  ConnectedFinanceWorkspace,
  parseBrlToCents,
} from '../../src/components/workspaces/ConnectedFinanceWorkspace';
import { financeApi } from '../../src/lib/api';
import type { ApiFinancialReconciliation } from '../../src/types/finance';

afterEach(() => vi.restoreAllMocks());

const emptyReconciliation: ApiFinancialReconciliation = {
  month: '2026-12',
  competence: {
    expectedReceivablesCents: 0,
    settledReceivablesCents: 0,
    pendingReceivablesCents: 0,
    expectedPayablesCents: 0,
    settledPayablesCents: 0,
    pendingPayablesCents: 0,
  },
  cash: {
    receivedCashCents: 0,
    reversedReceivablesCashCents: 0,
    netReceivedCashCents: 0,
    paidCashCents: 0,
    reversedPayablesCashCents: 0,
    netPaidCashCents: 0,
    netCashCents: 0,
  },
  entries: [],
  cashMovements: [],
};

it('converte reais para centavos inteiros e gera CSV com títulos e caixa', () => {
  expect(parseBrlToCents('150,50')).toBe(15050);
  expect(parseBrlToCents('200')).toBe(20000);
  expect(parseBrlToCents('0')).toBeNull();
  expect(parseBrlToCents('-10')).toBeNull();
  expect(parseBrlToCents('12,345')).toBeNull();

  const csv = buildReconciliationCsv({
    ...emptyReconciliation,
    entries: [
      {
        id: 'e1',
        direction: 'RECEIVABLE',
        category: 'PATIENT_BILLING',
        description: 'Sessões fictícias',
        counterparty: 'Paciente Fictício',
        competenceMonth: '2026-12',
        dueDate: '2026-12-10',
        amountCents: 20000,
        serviceLocation: 'CLINIC',
        patientId: null,
        professionalId: null,
        packageId: null,
        sessionId: null,
        patient: null,
        professional: null,
        package: null,
        session: null,
        createdBy: { id: 'a1', name: 'Admin' },
        createdAt: '2026-12-01T12:00:00Z',
        settledCents: 10000,
        reversedCents: 0,
        netSettledCents: 10000,
        remainingCents: 10000,
        status: 'PARTIAL',
        settlements: [],
      },
    ],
  });
  expect(csv).toContain('TÍTULO;2026-12-10;2026-12;A receber;Cobrança de paciente;Paciente Fictício;Sessões fictícias;Parcial;;Clínica;200.00;100.00;0.00;100.00;');
});

it('exibe estado vazio real, trata erro bloqueando impressão/CSV e envia criação de título', async () => {
  const user = userEvent.setup();
  const getSpy = vi
    .spyOn(financeApi, 'getReconciliation')
    .mockRejectedValueOnce(new Error('falha'))
    .mockResolvedValue(emptyReconciliation);
  const createSpy = vi.spyOn(financeApi, 'createEntry').mockResolvedValue({
    id: 'new-1',
    direction: 'RECEIVABLE',
    category: 'PATIENT_BILLING',
    description: 'Cobrança teste',
    counterparty: 'Paciente Teste',
    competenceMonth: '2026-12',
    dueDate: '2026-12-15',
    amountCents: 18000,
    serviceLocation: null,
    patientId: null,
    professionalId: null,
    packageId: null,
    sessionId: null,
    patient: null,
    professional: null,
    package: null,
    session: null,
    createdBy: { id: 'a1', name: 'Admin' },
    createdAt: '2026-12-01T12:00:00Z',
    settledCents: 0,
    reversedCents: 0,
    netSettledCents: 0,
    remainingCents: 18000,
    status: 'OPEN',
    settlements: [],
  });

  render(<ConnectedFinanceWorkspace token="token-ficticio" patients={[]} professionals={[]} packages={[]} />);

  expect(await screen.findByRole('alert')).toHaveTextContent(/Não foi possível comunicar com o sistema financeiro/);
  expect(screen.getByRole('button', { name: /Exportar CSV/ })).toBeDisabled();
  expect(screen.getByRole('button', { name: /Imprimir conciliação/ })).toBeDisabled();

  await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));
  expect(await screen.findByText(/Nenhum título financeiro registrado/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Exportar CSV/ })).toBeEnabled();

  await user.type(screen.getByLabelText('Contraparte'), 'Paciente Teste');
  await user.type(screen.getByLabelText('Descrição'), 'Cobrança teste');
  await user.type(screen.getByLabelText('Valor (R$)'), '180,00');
  await user.click(screen.getByRole('button', { name: 'Criar título financeiro' }));

  await waitFor(() =>
    expect(createSpy).toHaveBeenCalledWith(
      'token-ficticio',
      expect.objectContaining({
        direction: 'RECEIVABLE',
        category: 'PATIENT_BILLING',
        counterparty: 'Paciente Teste',
        description: 'Cobrança teste',
        amountCents: 18000,
      }),
    ),
  );
  expect(getSpy).toHaveBeenCalledTimes(3);
});
