import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ConnectedMedicalRecord } from '../../src/components/workspaces/ConnectedMedicalRecord';
import { ApiClientError, clinicalApi } from '../../src/lib/api';
import type { ClinicalEvolution, EvolutionSession } from '../../src/types/clinical';

afterEach(() => vi.restoreAllMocks());
const visit: EvolutionSession = { id: 'session', startsAt: '2025-01-01T12:00:00Z', endsAt: '2025-01-01T12:30:00Z', timeZone: 'America/Fortaleza', status: 'COMPLETED', professional: { id: 'p', name: 'Profissional Fictícia' } };
const evolution: ClinicalEvolution = { id: 'ev', sessionId: 'session', evolutionDate: '2025-01-01', notes: 'Registro fictício', author: { id: 'p', name: 'Autora Fictícia' }, createdAt: '2025-01-01T13:00:00Z', session: visit };

it('mostra histórico disponível durante falha independente e permite nova tentativa', async () => {
  const user = userEvent.setup();
  const assessments = vi.spyOn(clinicalApi, 'loadAssessments').mockRejectedValueOnce(new Error('falha')).mockResolvedValue([]);
  vi.spyOn(clinicalApi, 'loadEvolutions').mockResolvedValue([evolution]);
  vi.spyOn(clinicalApi, 'listEvolutionSessions').mockResolvedValue({ items: [visit], hasMore: false });
  const { rerender } = render(<ConnectedMedicalRecord token="token-ficticio" patientId="patient" tab="historico_clinico" drafts={new Map()} />);
  expect(await screen.findByText(/Evolução: Registro fictício/)).toBeInTheDocument();
  expect(screen.getByText(/Atendimento: 01\/01\/2025 · 09:00–09:30 · Profissional Fictícia · Realizado/)).toBeInTheDocument();
  await user.click(await screen.findByRole('button', { name: 'Tentar novamente avaliações' }));
  await waitFor(() => expect(assessments).toHaveBeenCalledTimes(2));
  expect(screen.queryByText(/Não foi possível carregar avaliações/)).not.toBeInTheDocument();
  rerender(<ConnectedMedicalRecord token="token-ficticio" patientId="patient" tab="avaliacao" drafts={new Map()} />);
  expect(screen.getByLabelText('Queixa principal')).toBeInTheDocument();
  expect(screen.queryByText('Histórico clínico')).not.toBeInTheDocument();
});

it('pagina atendimentos mantendo a seleção e o texto do rascunho', async () => {
  const user = userEvent.setup();
  vi.spyOn(clinicalApi, 'loadAssessments').mockResolvedValue([]);
  vi.spyOn(clinicalApi, 'loadEvolutions').mockResolvedValue([]);
  const second = { ...visit, id: 'second', professional: { id: 'p2', name: 'Outra Profissional' } };
  vi.spyOn(clinicalApi, 'listEvolutionSessions').mockImplementation(async (_token, _id, query) => query?.page === 2 ? { items: [second], hasMore: false } : { items: [visit], hasMore: true });
  render(<ConnectedMedicalRecord token="token-ficticio" patientId="patient" tab="evolucoes" drafts={new Map()} />);
  expect(screen.queryByText('Histórico clínico')).not.toBeInTheDocument();
  const select = await screen.findByLabelText('Atendimento', { exact: true });
  await user.selectOptions(select, 'session');
  await user.type(screen.getByLabelText('Evolução da sessão'), 'Rascunho fictício');
  await user.click(screen.getByRole('button', { name: 'Mais atendimentos' }));
  const newSelect = await screen.findByLabelText('Atendimento', { exact: true });
  expect(newSelect).toHaveValue('session');
  expect(within(newSelect).getByRole('option', { name: /Outra Profissional/ })).toBeInTheDocument();
  expect(screen.getByLabelText('Evolução da sessão')).toHaveValue('Rascunho fictício');
});

it('exibe retificação com histórico imutável e impede parceira de retificar registro de outra profissional', async () => {
  const user = userEvent.setup();
  const amendedEvolution: ClinicalEvolution = {
    ...evolution,
    notes: 'Registro retificado',
    version: 2,
    revisions: [
      { id: 'r1', version: 1, evolutionDate: '2025-01-01', notes: 'Registro original', reason: null, author: { id: 'p', name: 'Autora Fictícia' }, createdAt: '2025-01-01T13:00:00Z' },
      { id: 'r2', version: 2, evolutionDate: '2025-01-01', notes: 'Registro retificado', reason: 'Complemento clínico', author: { id: 'admin', name: 'Admin Fictícia' }, createdAt: '2025-01-02T13:00:00Z' },
    ],
  };
  vi.spyOn(clinicalApi, 'loadAssessments').mockResolvedValue([]);
  vi.spyOn(clinicalApi, 'loadEvolutions').mockResolvedValue([amendedEvolution]);
  vi.spyOn(clinicalApi, 'listEvolutionSessions').mockResolvedValue({ items: [visit], hasMore: false });

  render(
    <ConnectedMedicalRecord
      token="token-ficticio"
      patientId="patient"
      tab="historico_clinico"
      drafts={new Map()}
      professional={{ id: 'outra', name: 'Parceira Outra', role: 'PARTNER' }}
    />,
  );

  expect(await screen.findByText(/v2 \(retificado\)/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Retificar' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /Ver histórico de revisões \(2\)/ }));
  expect(screen.getByText('Evolução: Registro original')).toBeInTheDocument();
  expect(screen.getByText(/Motivo: Complemento clínico/)).toBeInTheDocument();
});

it('compara reavaliações cronologicamente agrupando medidas de mesmo nome e unidade', async () => {
  vi.spyOn(clinicalApi, 'loadAssessments').mockResolvedValue([
    {
      id: 'a2',
      type: 'MOTOR',
      templateVersion: 2,
      assessmentDate: '2025-02-10',
      complaint: 'Reavaliação fictícia',
      findings: 'Melhora funcional',
      limitations: 'Sem dor',
      treatmentPlan: 'Manter exercícios',
      goals: 'Autonomia',
      measurements: [{ name: 'Flexão de ombro', value: '140', unit: 'graus' }],
      specific: { movement: 'Amplo' },
      author: { id: 'p', name: 'Autora Fictícia' },
      createdAt: '2025-02-10T12:00:00Z',
    },
    {
      id: 'a1',
      type: 'MOTOR',
      templateVersion: 1,
      assessmentDate: '2025-01-10',
      complaint: 'Avaliação inicial fictícia',
      measurements: [{ name: 'Flexão de ombro', value: '90', unit: 'graus' }],
      specific: { movement: 'Restrito' },
      author: { id: 'p', name: 'Autora Fictícia' },
      createdAt: '2025-01-10T12:00:00Z',
    },
  ]);
  vi.spyOn(clinicalApi, 'loadEvolutions').mockResolvedValue([]);
  vi.spyOn(clinicalApi, 'listEvolutionSessions').mockResolvedValue({ items: [], hasMore: false });

  render(<ConnectedMedicalRecord token="token-ficticio" patientId="patient" tab="avaliacao" drafts={new Map()} />);
  const comparison = await screen.findByRole('region', { name: 'Comparação de reavaliações' });
  expect(within(comparison).getByText(/10\/01\/2025: 90 graus → 10\/02\/2025: 140 graus/)).toBeInTheDocument();
  expect(within(comparison).getByText(/Motor \(v1\)/)).toBeInTheDocument();
  expect(within(comparison).getByText(/Motor \(v2\)/)).toBeInTheDocument();
  expect(screen.queryByText('Histórico clínico')).not.toBeInTheDocument();
});

it('indica divergência de status com justificativa preservando a evolução e pré-seleciona sessão pendente', async () => {
  const divergent: ClinicalEvolution = {
    ...evolution,
    session: { ...visit, status: 'CANCELLED' },
    statusDivergence: {
      currentStatus: 'CANCELLED',
      reason: 'Correção administrativa',
      changedAt: '2025-01-02T12:00:00Z',
      changedBy: { id: 'admin', name: 'Admin Fictícia' },
    },
  };
  vi.spyOn(clinicalApi, 'loadAssessments').mockResolvedValue([]);
  vi.spyOn(clinicalApi, 'loadEvolutions').mockResolvedValue([divergent]);
  vi.spyOn(clinicalApi, 'listEvolutionSessions').mockResolvedValue({ items: [visit], hasMore: false });

  const { rerender } = render(
    <ConnectedMedicalRecord
      token="token-ficticio"
      patientId="patient"
      tab="evolucoes"
      drafts={new Map()}
      initialSessionId="session"
    />,
  );

  expect(await screen.findByLabelText('Atendimento', { exact: true })).toHaveValue('session');
  expect(screen.queryByText('Histórico clínico')).not.toBeInTheDocument();
  rerender(<ConnectedMedicalRecord token="token-ficticio" patientId="patient" tab="historico_clinico" drafts={new Map()} />);
  expect(await screen.findByText(/Divergência de status: atendimento alterado para CANCELLED · Justificativa: Correção administrativa\. Evolução clínica preservada\./)).toBeInTheDocument();
  expect(screen.getByText(/Evolução: Registro fictício/)).toBeInTheDocument();
});

it('exibe aviso unificado e amigável quando o prontuário retorna 404 para parceiro sem vínculo', async () => {
  const notFound = new ApiClientError(404, {
    error: { code: 'NOT_FOUND', message: 'Prontuário não encontrado.', details: [] },
  });
  vi.spyOn(clinicalApi, 'loadAssessments').mockRejectedValue(notFound);
  vi.spyOn(clinicalApi, 'loadEvolutions').mockRejectedValue(notFound);
  vi.spyOn(clinicalApi, 'listEvolutionSessions').mockRejectedValue(notFound);

  render(
    <ConnectedMedicalRecord
      token="token-ficticio"
      patientId="patient"
      tab="evolucoes"
      drafts={new Map()}
      professional={{ id: 'partner-1', name: 'Parceiro Novo', role: 'PARTNER' }}
    />,
  );

  expect(await screen.findByRole('heading', { name: 'Prontuário indisponível para este acesso' })).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent(/pelo menos um atendimento próprio não cancelado/);
  expect(screen.queryByRole('button', { name: 'Tentar novamente avaliações' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Tentar novamente evoluções' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Tentar novamente atendimentos' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Verificar novamente' })).toBeInTheDocument();
});
