import React, { useRef, useState } from 'react';
import type { AuthProfessional, Role } from '../../types/agenda';
import { Button } from '../ui/Button';
import { FormField } from '../ui/FormField';
import { ModalDialog } from '../ui/ModalDialog';

export interface AuthModalProps {
  userCurrent: AuthProfessional;
  apiAvailable: boolean;
  onClose: () => void;
  onLogin: (email: string, password: string) => Promise<void>;
  onLogout: () => Promise<void>;
  onToggleRoleDemo: (role: Role) => void;
}

export function AuthModal({
  userCurrent: userCurrent,
  apiAvailable: apiOnline,
  onClose: onClose,
  onLogin: onLogin,
  onLogout: onLogout,
  onToggleRoleDemo: onToggleRoleDemo,
}: AuthModalProps) {
  const [email, setEmail] = useState(
    userCurrent.role === 'PARTNER' ? 'parceira@example.test' : 'admin@example.test',
  );
  const [password, setPassword] = useState('CuidarDemo123!');
  const [submitting, setSubmitting] = useState(false);
  const [messageError, setMessageError] = useState('');
  const initialValues = useRef({ email, password });
  const dirty = email !== initialValues.current.email || password !== initialValues.current.password;

  const handleLogin = async (targetEmail = email, targetPassword = password) => {
    setMessageError('');
    setSubmitting(true);
    try {
      await onLogin(targetEmail, targetPassword);
      onClose();
    } catch (error) {
      setMessageError(error instanceof Error ? error.message : 'Não foi possível autenticar na API.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      title="Acesso e perfil da sessão"
      onClose={onClose}
      dirty={dirty}
      busy={submitting}
      actions={(requestClose) => (
        <>
          {apiOnline && (
            <Button
              variant="danger"
              onClick={async () => {
                setSubmitting(true);
                try {
                  await onLogout();
                  onClose();
                } catch (error) {
                  setMessageError(error instanceof Error ? error.message : 'Não foi possível encerrar a sessão.');
                } finally {
                  setSubmitting(false);
                }
              }}
              disabled={submitting}
            >
              Encerrar sessão API
            </Button>
          )}
          <Button onClick={requestClose} disabled={submitting}>Fechar</Button>
          <Button variant="primary" onClick={() => handleLogin()} disabled={submitting}>
            {submitting ? 'Autenticando...' : 'Entrar na API'}
          </Button>
        </>
      )}
    >
      <div className="notice">
        Sessão atual: <b>{userCurrent.name}</b> (
        {userCurrent.role === 'ADMIN' ? 'Administradora' : 'Fisioterapeuta parceira'}) ·{' '}
        {apiOnline ? 'Conectada à API NestJS (PostgreSQL)' : 'Modo demonstração local'}
      </div>

      <div className="form-grid">
        <FormField label="Acesso rápido (seed local)" fullWidth>
          <div className="segmented">
            <button
              type="button"
              disabled={submitting}
              className={userCurrent.role === 'ADMIN' ? 'active' : ''}
              onClick={() => {
                setEmail('admin@example.test');
                setPassword('CuidarDemo123!');
                if (apiOnline) {
                  void handleLogin('admin@example.test', 'CuidarDemo123!');
                } else {
                  onToggleRoleDemo('ADMIN');
                  onClose();
                }
              }}
            >
              Administradora (admin@example.test)
            </button>
            <button
              type="button"
              disabled={submitting}
              className={userCurrent.role === 'PARTNER' ? 'active' : ''}
              onClick={() => {
                setEmail('parceira@example.test');
                setPassword('CuidarDemo123!');
                if (apiOnline) {
                  void handleLogin('parceira@example.test', 'CuidarDemo123!');
                } else {
                  onToggleRoleDemo('PARTNER');
                  onClose();
                }
              }}
            >
              Parceira (parceira@example.test)
            </button>
          </div>
        </FormField>

        <FormField label="E-mail" htmlFor="auth-email">
          <input
            id="auth-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </FormField>

        <FormField label="Senha" htmlFor="auth-password">
          <input
            id="auth-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </FormField>
      </div>

      <div className="form-note">
        O token de acesso fica somente em memória no cliente React, conforme o contrato da API, sem
        persistência em <code>localStorage</code>.
      </div>

      <div className="error" role="alert">
        {messageError}
      </div>
    </ModalDialog>
  );
}
