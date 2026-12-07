import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { UsersWorkspace } from '../../src/components/workspaces/UsersWorkspace';
import type { ManagedUserApi } from '../../src/types/agenda';

describe('UsersWorkspace', () => {
  const partnerUser: ManagedUserApi = {
    id: 'acc-partner-1',
    professionalId: 'prof-partner-1',
    name: 'Dra. Carla Parceira',
    username: 'carla.fisio',
    email: 'carla@example.test',
    role: 'PARTNER',
    active: true,
  };

  it('permite ao ADMIN editar e desativar outra conta, mas não a própria', async () => {
    const user = userEvent.setup();
    const admin: ManagedUserApi = {
      ...partnerUser,
      id: 'acc-admin',
      professionalId: 'prof-admin',
      name: 'Conta administradora',
      role: 'ADMIN',
    };
    const onToggleUserStatus = vi.fn(async () => ({ ...partnerUser, active: false }));
    render(
      <UsersWorkspace
        currentUserId={admin.professionalId}
        userRole="ADMIN"
        apiOnline={true}
        onLoadUsers={async () => ({
          items: [admin, partnerUser],
          allowedRolesToCreate: ['ADMIN', 'USER', 'PARTNER'],
        })}
        onCreateUser={vi.fn()}
        onUpdateUser={vi.fn()}
        onToggleUserStatus={onToggleUserStatus}
      />,
    );
    expect(await screen.findByTitle('Você não pode desativar a própria conta')).toBeDisabled();
    await user.click(screen.getByTitle('Editar dados de Dra. Carla Parceira'));
    expect(screen.getByRole('heading', { name: 'Editar usuário' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    await user.click(screen.getByTitle('Desativar conta e encerrar sessões'));
    expect(onToggleUserStatus).toHaveBeenCalledWith(partnerUser.id, false);
    expect(await screen.findByRole('button', { name: 'Reativar' })).toBeInTheDocument();
  });

  it('permite à responsável (USER) editar dados de um parceiro sem exigir nova senha', async () => {
    const user = userEvent.setup();
    let currentList: ManagedUserApi[] = [partnerUser];
    const onLoadUsers = vi.fn(async () => ({
      items: currentList,
      allowedRolesToCreate: ['PARTNER'] as const,
    }));
    const onCreateUser = vi.fn();
    const onUpdateUser = vi.fn(async (userId, payload) => {
      const updated: ManagedUserApi = {
        ...partnerUser,
        id: userId,
        name: payload.name,
        username: payload.username,
        email: payload.email,
        role: payload.role,
      };
      currentList = [updated];
      return updated;
    });
    const onToggleUserStatus = vi.fn();

    render(
      <UsersWorkspace
        currentUserId="prof-user-1"
        userRole="USER"
        apiOnline={true}
        onLoadUsers={async () => {
          const res = await onLoadUsers();
          return { items: res.items, allowedRolesToCreate: [...res.allowedRolesToCreate] };
        }}
        onCreateUser={onCreateUser}
        onUpdateUser={onUpdateUser}
        onToggleUserStatus={onToggleUserStatus}
      />,
    );

    expect(await screen.findByText('Dra. Carla Parceira')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Editar' }));

    expect(
      screen.getByRole('heading', { name: 'Editar fisioterapeuta parceiro' }),
    ).toBeInTheDocument();

    const nameInput = screen.getByLabelText('Nome completo');
    const usernameInput = screen.getByLabelText('Nome de usuário (login)');
    const emailInput = screen.getByLabelText('E-mail (opcional)');
    const roleSelect = screen.getByLabelText('Papel de acesso');
    const passwordInput = screen.getByLabelText('Nova senha (opcional)');

    expect(nameInput).toHaveValue('Dra. Carla Parceira');
    expect(usernameInput).toHaveValue('carla.fisio');
    expect(emailInput).toHaveValue('carla@example.test');
    expect(roleSelect).toBeDisabled();
    expect(passwordInput).not.toBeRequired();

    await user.clear(nameInput);
    await user.type(nameInput, 'Dra. Carla Silva');
    await user.clear(usernameInput);
    await user.type(usernameInput, 'carla.silva');
    await user.clear(emailInput);

    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    await waitFor(() => {
      expect(onUpdateUser).toHaveBeenCalledWith('acc-partner-1', {
        name: 'Dra. Carla Silva',
        username: 'carla.silva',
        email: null,
        role: 'PARTNER',
      });
    });

    expect(await screen.findByText('Dra. Carla Silva')).toBeInTheDocument();
    expect(screen.getByText('@carla.silva')).toBeInTheDocument();
  });

  it('envia nova senha quando informada e exibe erro da API no modal', async () => {
    const user = userEvent.setup();
    const onLoadUsers = vi.fn(async () => ({
      items: [partnerUser],
      allowedRolesToCreate: ['PARTNER'] as const,
    }));
    const onUpdateUser = vi.fn(async () => {
      throw new Error('Nome de usuário ou e-mail já está em uso.');
    });

    render(
      <UsersWorkspace
        currentUserId="prof-user-1"
        userRole="USER"
        apiOnline={true}
        onLoadUsers={async () => {
          const res = await onLoadUsers();
          return { items: res.items, allowedRolesToCreate: [...res.allowedRolesToCreate] };
        }}
        onCreateUser={vi.fn()}
        onUpdateUser={onUpdateUser}
        onToggleUserStatus={vi.fn()}
      />,
    );

    expect(await screen.findByText('Dra. Carla Parceira')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Editar' }));
    await user.type(screen.getByLabelText('Nova senha (opcional)'), 'NovaSenha123!');
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    await waitFor(() => {
      expect(onUpdateUser).toHaveBeenCalledWith('acc-partner-1', {
        name: 'Dra. Carla Parceira',
        username: 'carla.fisio',
        email: 'carla@example.test',
        role: 'PARTNER',
        password: 'NovaSenha123!',
      });
    });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Nome de usuário ou e-mail já está em uso.',
    );
  });

  it('exibe seletor de clínica responsável quando ADMIN cria um PARTNER e mostra a clínica na listagem', async () => {
    const user = userEvent.setup();
    const clinicUser: ManagedUserApi = {
      id: 'acc-clinic-1',
      professionalId: 'prof-clinic-1',
      clinicId: 'prof-clinic-1',
      clinicName: 'Clínica Paula',
      name: 'Clínica Paula',
      username: 'paula',
      email: 'paula@example.test',
      role: 'USER',
      active: true,
    };
    const partnerWithClinic: ManagedUserApi = {
      ...partnerUser,
      clinicId: clinicUser.professionalId,
      clinicName: clinicUser.name,
    };
    const onCreateUser = vi.fn(async () => partnerWithClinic);

    render(
      <UsersWorkspace
        currentUserId="prof-admin-1"
        userRole="ADMIN"
        apiOnline={true}
        onLoadUsers={async () => ({
          items: [clinicUser, partnerWithClinic],
          allowedRolesToCreate: ['ADMIN', 'USER', 'PARTNER'],
        })}
        onCreateUser={onCreateUser}
        onUpdateUser={vi.fn()}
        onToggleUserStatus={vi.fn()}
      />,
    );

    expect(await screen.findByText(/Clínica: Clínica Paula/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '＋ Novo usuário' }));
    await user.type(screen.getByLabelText('Nome completo'), 'Dra. Nova Parceira');
    await user.type(screen.getByLabelText('Nome de usuário (login)'), 'nova.parceira');
    await user.type(screen.getByLabelText('Senha inicial (mín. 8 caracteres)'), 'SenhaForte123!');
    await user.selectOptions(screen.getByLabelText('Papel de acesso'), 'PARTNER');
    expect(screen.getByLabelText('Clínica responsável')).toHaveValue('prof-clinic-1');
    await user.click(screen.getByRole('button', { name: 'Criar conta' }));

    await waitFor(() => {
      expect(onCreateUser).toHaveBeenCalledWith({
        name: 'Dra. Nova Parceira',
        username: 'nova.parceira',
        password: 'SenhaForte123!',
        role: 'PARTNER',
        clinicId: 'prof-clinic-1',
      });
    });
  });
});
