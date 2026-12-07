import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { PatientFormModal } from '../../src/components/workspaces/PatientFormModal';
import { ApiClientError } from '../../src/lib/api';

it('associa rótulos, obrigatoriedade e orientações aos campos conectados', () => {
  render(<PatientFormModal initial={null} connected onClose={vi.fn()} onSave={vi.fn()} />);
  for (const label of ['Nome completo', 'Data de nascimento', 'CPF', 'Telefone', 'Endereço']) {
    expect(screen.getByLabelText(label, { exact: false })).toBeRequired();
    expect(screen.getByLabelText(label, { exact: false })).toHaveAccessibleName(label);
  }
  expect(screen.getByLabelText('Responsável', { exact: false })).not.toBeRequired();
  expect(screen.getByLabelText('CPF', { exact: false })).toHaveAccessibleDescription('11 dígitos, com ou sem pontuação.');
  expect(screen.getByLabelText('Telefone', { exact: false })).toHaveAccessibleDescription('Informe telefone brasileiro com DDD.');
  expect(screen.getByLabelText('Responsável', { exact: false })).toHaveAccessibleDescription('Obrigatório para menores de 18 anos.');
});

it('exige responsável para menor e associa a mensagem ao campo', async () => {
  const onSave = vi.fn().mockResolvedValue(undefined);
  const user = userEvent.setup();
  render(<PatientFormModal initial={null} connected onClose={vi.fn()} onSave={onSave} />);
  const childYear = new Date().getFullYear() - 10;
  await user.type(screen.getByLabelText('Nome completo', { exact: false }), 'Paciente Fictício');
  fireEvent.change(screen.getByLabelText('Data de nascimento', { exact: false }), { target: { value: `${childYear}-01-01` } });
  await user.type(screen.getByLabelText('CPF', { exact: false }), '00000000191');
  await user.type(screen.getByLabelText('Telefone', { exact: false }), '85900000000');
  await user.type(screen.getByLabelText('Endereço', { exact: false }), 'Rua Fictícia, 100');
  const guardian = screen.getByLabelText('Responsável', { exact: false });
  expect(guardian).toBeRequired();
  await user.click(screen.getByRole('button', { name: 'Salvar paciente' }));
  expect(onSave).not.toHaveBeenCalled();
  expect(guardian).toHaveAttribute('aria-invalid', 'true');
  expect(guardian).toHaveAccessibleDescription(/Informe o responsável pelo menor de 18 anos/);
  await user.type(guardian, 'Responsável Fictício');
  await user.click(screen.getByRole('button', { name: 'Salvar paciente' }));
  expect(onSave).toHaveBeenCalledOnce();
  expect(onSave.mock.calls[0][0].responsible).toBe('Responsável Fictício');
});

it('indica que apenas os campos pertinentes são obrigatórios na demonstração', () => {
  render(<PatientFormModal initial={null} onClose={vi.fn()} onSave={vi.fn()} />);
  expect(screen.getByLabelText('Nome completo', { exact: false })).toBeRequired();
  expect(screen.getByLabelText('CPF', { exact: false })).not.toBeRequired();
  expect(screen.getByLabelText('Modalidade', { exact: false })).toBeInTheDocument();
  expect(screen.getByLabelText('Situação do pacote', { exact: false })).toBeInTheDocument();
});

it('associa ao campo o detalhe de validação devolvido pela API', async () => {
  const onSave = vi.fn().mockRejectedValue(new ApiClientError(400, {
    error: { code: 'VALIDATION_ERROR', message: 'Dados inválidos.', details: [{ field: 'cpf', message: 'Informe um CPF válido.' }] },
  }));
  const user = userEvent.setup();
  render(<PatientFormModal initial={{
    id: 'paciente-ficticio', name: 'Paciente Fictício', birth: '1990-01-01', cpf: '00000000191',
    phone: '85900000000', address: 'Rua Fictícia, 100', responsible: '', plan: 'Particular', paid: false, used: 0, total: 10,
  }} connected onClose={vi.fn()} onSave={onSave} />);
  await user.click(screen.getByRole('button', { name: 'Salvar paciente' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Informe um CPF válido.');
  expect(screen.getByLabelText('CPF', { exact: false })).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByLabelText('CPF', { exact: false })).toHaveAccessibleDescription(/Informe um CPF válido/);
});


it('formata CPF e telefones brasileiros sem alterar os dígitos enviados', async () => {
  const user = userEvent.setup();
  const onSave = vi.fn().mockResolvedValue(undefined);
  render(<PatientFormModal initial={null} onClose={vi.fn()} onSave={onSave} />);
  await user.type(screen.getByLabelText('Nome completo', { exact: false }), 'Paciente Fictício');
  const cpf = screen.getByLabelText('CPF');
  const phone = screen.getByLabelText('Telefone');
  await user.type(cpf, '00000000191');
  await user.type(phone, '85912345678');
  expect(cpf).toHaveValue('000.000.001-91');
  expect(phone).toHaveValue('(85) 91234-5678');
  await user.click(screen.getByRole('button', { name: 'Salvar paciente' }));
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ cpf: '00000000191', phone: '85912345678' }));
});
