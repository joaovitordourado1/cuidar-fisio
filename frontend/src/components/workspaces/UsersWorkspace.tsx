import React, { useCallback, useEffect, useState } from 'react';
import type { CreateUserInput, ManagedUserApi, Role } from '../../types/agenda';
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
  onToggleUserStatus: (userId: string, active: boolean) => Promise<ManagedUserApi>;
}

export function UsersWorkspace({
  currentUserId,
  userRole,
  apiOnline,
  onLoadUsers,
  onCreateUser,
  onToggleUserStatus,
}: UsersWorkspaceProps) {
  const defaultRoles = getManageableRoles(userRole);
  const [users, setUsers] = useState<ManagedUserApi[]>([]);
  const [allowedRoles, setAllowedRoles] = useState<Role[]>(defaultRoles);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>(defaultRoles[0] || 'PARTNER');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [togglingId, setTogglingId] = useState<string | null>(null);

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
    setName('');
    setUsername('');
    setEmail('');
    setPassword('');
    setRole(allowedRoles[0] || 'PARTNER');
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = async (event?: React.FormEvent) => {
    if (event) event.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      await onCreateUser({
        name,
        username,
        password,
        role,
        ...(email.trim() ? { email: email.trim() } : {}),
      });
      setModalOpen(false);
      await reloadUsers();
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Não foi possível criar o usuário.',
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
            ? 'Crie contas de responsáveis pela clínica (USER), fisioterapeutas parceiros (PARTNER) ou administradores (ADMIN).'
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
          Modo demonstração offline: as contas criadas aqui ficam apenas em memória. Entre na API
          com JWT para persistir no PostgreSQL.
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
                    </p>
                  </div>
                  <StatusPill label={getRoleLabel(item.role)} tone={getRoleBadgeTone(item.role)} />
                  <StatusPill
                    label={item.active ? 'Ativo' : 'Inativo'}
                    tone={item.active ? 'blue' : 'red'}
                  />
                  <Button
                    variant={item.active ? 'danger' : 'default'}
                    disabled={isSelf || togglingId === item.id}
                    onClick={() => handleToggleActive(item)}
                    title={
                      isSelf
                        ? 'Você não pode desativar a própria conta'
                        : item.active
                          ? 'Desativar conta e revogar sessões JWT'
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
          title={userRole === 'ADMIN' ? 'Novo usuário do sistema' : 'Novo fisioterapeuta parceiro'}
          onClose={() => setModalOpen(false)}
          actions={
            <>
              <Button onClick={() => setModalOpen(false)} disabled={submitting}>
                Cancelar
              </Button>
              <Button variant="primary" onClick={() => handleSubmit()} disabled={submitting}>
                {submitting ? 'Criando...' : 'Criar conta'}
              </Button>
            </>
          }
        >
          <form className="form-grid" onSubmit={handleSubmit}>
            <FormField label="Nome completo" htmlFor="new-user-name" fullWidth>
              <input
                id="new-user-name"
                type="text"
                placeholder="Ex.: Dra. Ana Silva"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </FormField>

            <FormField label="Nome de usuário (login)" htmlFor="new-user-username">
              <input
                id="new-user-username"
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

            <FormField label="Senha inicial (mín. 8 caracteres)" htmlFor="new-user-password">
              <input
                id="new-user-password"
                type="password"
                autoComplete="new-password"
                placeholder="Mínimo 8 caracteres"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </FormField>

            <FormField label="Papel de acesso" htmlFor="new-user-role">
              <select
                id="new-user-role"
                value={role}
                disabled={allowedRoles.length <= 1}
                onChange={(e) => setRole(e.target.value as Role)}
              >
                {allowedRoles.map((optionRole) => (
                  <option key={optionRole} value={optionRole}>
                    {getRoleLabel(optionRole)}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField label="E-mail (opcional)" htmlFor="new-user-email">
              <input
                id="new-user-email"
                type="email"
                placeholder="opcional@clinica.test"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </FormField>
          </form>

          <p className="form-note">
            {userRole === 'ADMIN'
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
