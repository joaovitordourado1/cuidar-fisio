import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { LoginScreen } from '../../src/components/access/LoginScreen';

it('pede credenciais e exibe erro sem abrir a demonstração', async () => {
  const onLogin = vi.fn().mockRejectedValue(new Error('Credenciais inválidas.'));
  const onDemo = vi.fn();
  const user = userEvent.setup();
  render(<LoginScreen onLogin={onLogin} onDemo={onDemo} />);
  await user.type(screen.getByLabelText('E-mail'), 'teste@example.test');
  await user.type(screen.getByLabelText('Senha'), 'senha-ficticia');
  await user.click(screen.getByRole('button', { name: 'Entrar', exact: true }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Credenciais inválidas.');
  expect(onLogin).toHaveBeenCalledWith('teste@example.test', 'senha-ficticia');
  expect(onDemo).not.toHaveBeenCalled();
});

it('entra na demonstração somente quando ela é escolhida', async () => {
  const onDemo = vi.fn();
  const user = userEvent.setup();
  render(<LoginScreen onLogin={vi.fn()} onDemo={onDemo} />);
  expect(onDemo).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Entrar na demonstração' }));
  expect(onDemo).toHaveBeenCalledOnce();
});
