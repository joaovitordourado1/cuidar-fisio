import React, { useCallback, useEffect, useState } from 'react';
import type { CreateUserInput, ManagedUserApi, Role, UpdateUserInput } from '../../types/agenda';
import { getManageableRoles, getRoleBadgeTone, getRoleLabel } from '../../lib/roles';
import { getInitials } from '../../lib/date-time';
import { Button } from '../ui/Button';
import { FormField } from '../ui/FormField';
import { ModalDialog } from '../ui/ModalDialog';
import { PageHeader } from '../ui/PageHeader';
import { Panel } from '../ui/Panel';
import { StatusPill } from '../ui/StatusPill';

export interface UsersWorkspaceProps {
  currentUserId: string;
  userRole: Role;
  apiOnline: boolean;
  onLoadUsers: () => Promise<{ items: ManagedUserApi[]; allowedRolesToCreate: Role[] }>;
  onCreateUser: (payload: CreateUserInput) => Promise<ManagedUserApi>;
  onUpdateUser: (userId: string, payload: UpdateUserInput) => Promise<ManagedUserApi>;
  onToggleUserStatus: (userId: string, active: boolean) => Promise<ManagedUserApi>;
}

export function UsersWorkspace({
  currentUserId,
  userRole,
  apiOnline,
  onLoadUsers,
  onCreateUser,
  onUpdateUser,
  onToggleUserStatus,
}: UsersWorkspaceProps) {
  const defaultRoles = getManageableRoles(userRole);
  const [users, setUsers] = useState<ManagedUserApi[]>([]);
  const [allowedRoles, setAllowedRoles] = useState<Role[]>(defaultRoles);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<ManagedUserApi | null>(null);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>(defaultRoles[0] || 'PARTNER');
  const [clinicId, setClinicId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const clinicUsers = users.filter((item) => item.role === 'USER');

  const reloadUsers = useCallback(async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const response = await onLoadUsers();
      setUsers(response.items);
      const roles = response.allowedRolesToCreate.length
        ? response.allowedRolesToCreate
        : getManageableRoles(userRole);
      setAllowedRoles(roles);
      setRole((current) => (roles.includes(current) ? current : roles[0] || 'PARTNER'));
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Não foi possível carregar os usuários.',
      );
    } finally {
      setLoading(false);
    }
  }, [onLoadUsers, userRole]);

  useEffect(() => {
    void reloadUsers();
  }, [reloadUsers]);

  const openCreateModal = () => {
    setEditingUser(null);
    setName('');
    setUsername('');
    setEmail('');
    setPassword('');
    setRole(allowedRoles[0] || 'PARTNER');
    setClinicId(clinicUsers[0]?.professionalId ?? '');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (target: ManagedUserApi) => {
    setEditingUser(target);
    setName(target.name);
    setUsername(target.username);
    setEmail(target.email ?? '');
    setPassword('');
    setRole(target.role);
    setClinicId(target.clinicId ?? '');
    setFormError('');
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingUser(null);
    setFormError('');
  };

  const handleSubmit = async (event?: React.FormEvent) => {
    if (event) event.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      if (editingUser) {
        const updated = await onUpdateUser(editingUser.id, {
          name,
          username,
          email: email.trim() ? email.trim() : null,
          role,
          ...(password ? { password } : {}),
        });
        setUsers((previous) => previous.map((item) => (item.id === updated.id ? updated : item)));
        closeModal();
        await reloadUsers();
      } else {
        const selectedClinicId =
          userRole === 'ADMIN' && role === 'PARTNER'
            ? clinicId || clinicUsers[0]?.professionalId || ''
            : undefined;
        await onCreateUser({
          name,
          username,
          password,
          role,
          ...(email.trim() ? { email: email.trim() } : {}),
          ...(selectedClinicId ? { clinicId: selectedClinicId } : {}),
        });
        closeModal();
        await reloadUsers();
      }
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : editingUser
            ? 'Não foi possível atualizar o usuário.'
            : 'Não foi possível criar o usuário.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (target: ManagedUserApi) => {
    setTogglingId(target.id);
    setErrorMessage('');
    try {
      const updated = await onToggleUserStatus(target.id, !target.active);
      setUsers((previous) => previous.map((item) => (item.id === updated.id ? updated : item)));
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Não foi possível alterar o status da conta.',
      );
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow={userRole === 'ADMIN' ? 'ADMINISTRAÇÃO DO SISTEMA' : 'EQUIPE DA CLÍNICA'}
        title={userRole === 'ADMIN' ? 'Usuários e papéis' : 'Profissionais parceiros'}
        subtitle={
          userRole === 'ADMIN'
            ? 'Crie, edite ou desative contas de responsáveis pela clínica, parceiros e administradores.'
            : 'Cadastre e gerencie o acesso dos fisioterapeutas parceiros que atendem na clínica.'
        }
        action={
          <Button variant="primary" onClick={openCreateModal}>
            {userRole === 'ADMIN' ? '＋ Novo usuário' : '＋ Novo parceiro'}
          </Button>
        }
      />

      {!apiOnline && (
        <div className="notice" style={{ marginBottom: 16 }}>
          Modo demonstração offline: as contas criadas aqui ficam apenas em memória. Entre na sua conta para salvar as alterações.
        </div>
      )}

      {errorMessage && (
        <div className="error" role="alert" style={{ marginBottom: 14 }}>
          {errorMessage}
        </div>
      )}

      <Panel
        title={userRole === 'ADMIN' ? 'Contas cadastradas' : 'Contas de parceiros'}
        subtitle={`${users.length} conta(s) sob sua gestão`}
      >
        {loading ? (
          <div className="empty">Carregando contas...</div>
        ) : users.length > 0 ? (
          <div className="simple-list">
            {users.map((item) => {
              const isSelf = item.professionalId === currentUserId;
              return (
                <div key={item.id} className="list-row">
                  <div className="avatar">{getInitials(item.name)}</div>
                  <div className="grow">
                    <b>
                      {item.name} {isSelf ? '(você)' : ''}
                    </b>
                    <p>
                      @{item.username}
                      {item.email ? ` · ${item.email}` : ''}
                      {userRole === 'ADMIN' && item.role === 'PARTNER' && item.clinicName
                        ? ` · Clínica: ${item.clinicName}`
                        : ''}
                    </p>
                  </div>
                  <StatusPill label={getRoleLabel(item.role)} tone={getRoleBadgeTone(item.role)} />
                  <StatusPill
                    label={item.active ? 'Ativo' : 'Inativo'}
                    tone={item.active ? 'blue' : 'red'}
                  />
                  <Button
                    disabled={togglingId === item.id}
                    onClick={() => openEditModal(item)}
                    title={`Editar dados de ${item.name}`}
                  >
                    Editar
                  </Button>
                  <Button
                    variant={item.active ? 'danger' : 'default'}
                    disabled={isSelf || togglingId === item.id}
                    onClick={() => handleToggleActive(item)}
                    title={
                      isSelf
                        ? 'Você não pode desativar a própria conta'
                        : item.active
                          ? 'Desativar conta e encerrar sessões'
                          : 'Reativar conta'
                    }
                  >
                    {togglingId === item.id
                      ? 'Salvando...'
                      : item.active
                        ? 'Desativar'
                        : 'Reativar'}
                  </Button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="empty">
            {userRole === 'ADMIN'
              ? 'Nenhuma conta encontrada.'
              : 'Nenhum fisioterapeuta parceiro cadastrado ainda.'}
          </div>
        )}
      </Panel>

      {modalOpen && (
        <ModalDialog
          title={
            editingUser
              ? userRole === 'ADMIN'
                ? 'Editar usuário'
                : 'Editar fisioterapeuta parceiro'
              : userRole === 'ADMIN'
                ? 'Novo usuário do sistema'
                : 'Novo fisioterapeuta parceiro'
          }
          onClose={closeModal}
          actions={
            <>
              <Button onClick={closeModal} disabled={submitting}>
                Cancelar
              </Button>
              <Button variant="primary" onClick={() => handleSubmit()} disabled={submitting}>
                {submitting
                  ? editingUser
                    ? 'Salvando...'
                    : 'Criando...'
                  : editingUser
                    ? 'Salvar alterações'
                    : 'Criar conta'}
              </Button>
            </>
          }
        >
          <form className="form-grid" onSubmit={handleSubmit}>
            <FormField label="Nome completo" htmlFor="user-form-name" fullWidth>
              <input
                id="user-form-name"
                type="text"
                placeholder="Ex.: Dra. Ana Silva"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </FormField>

            <FormField label="Nome de usuário (login)" htmlFor="user-form-username">
              <input
                id="user-form-username"
                type="text"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="Ex.: ana.fisio"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </FormField>

            <FormField
              label={editingUser ? 'Nova senha (opcional)' : 'Senha inicial (mín. 8 caracteres)'}
              htmlFor="user-form-password"
            >
              <input
                id="user-form-password"
                type="password"
                autoComplete="new-password"
                placeholder={
                  editingUser ? 'Deixe em branco para manter a senha atual' : 'Mínimo 8 caracteres'
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required={!editingUser}
              />
            </FormField>

            <FormField label="Papel de acesso" htmlFor="user-form-role">
              <select
                id="user-form-role"
                value={role}
                disabled={allowedRoles.length <= 1 || editingUser !== null}
                onChange={(e) => {
                  const nextRole = e.target.value as Role;
                  setRole(nextRole);
                  if (nextRole === 'PARTNER' && !clinicId && clinicUsers[0]) {
                    setClinicId(clinicUsers[0].professionalId);
                  }
                }}
              >
                {allowedRoles.map((optionRole) => (
                  <option key={optionRole} value={optionRole}>
                    {getRoleLabel(optionRole)}
                  </option>
                ))}
              </select>
            </FormField>

            {userRole === 'ADMIN' && !editingUser && role === 'PARTNER' && (
              <FormField label="Clínica responsável" htmlFor="user-form-clinic">
                <select
                  id="user-form-clinic"
                  value={clinicId || clinicUsers[0]?.professionalId || ''}
                  onChange={(e) => setClinicId(e.target.value)}
                  required
                >
                  {clinicUsers.length === 0 ? (
                    <option value="">Cadastre uma conta de clínica (USER) primeiro</option>
                  ) : (
                    clinicUsers.map((clinicUser) => (
                      <option key={clinicUser.professionalId} value={clinicUser.professionalId}>
                        {clinicUser.name} (@{clinicUser.username})
                      </option>
                    ))
                  )}
                </select>
              </FormField>
            )}

            <FormField label="E-mail (opcional)" htmlFor="user-form-email">
              <input
                id="user-form-email"
                type="email"
                placeholder="opcional@clinica.test"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </FormField>
          </form>

          <p className="form-note">
            {editingUser
              ? 'Ao informar uma nova senha ou alterar o papel de outro usuário, as sessões ativas dessa conta são encerradas automaticamente.'
              : userRole === 'ADMIN'
                ? 'Como ADMIN, você pode criar responsáveis pela clínica (USER), parceiros (PARTNER) ou outros administradores.'
                : 'Como responsável pela clínica (USER), você cria contas de fisioterapeutas parceiros (PARTNER), sem acesso ao financeiro.'}
          </p>

          {formError && (
            <div className="error" role="alert">
              {formError}
            </div>
          )}
        </ModalDialog>
      )}
    </>
  );
}
