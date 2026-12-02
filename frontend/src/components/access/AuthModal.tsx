import React, { useRef, useState } from 'react';
import type { AuthProfessional, Role } from '../../types/agenda';
import { getRoleLabel } from '../../lib/roles';
import { Button } from '../ui/Button';
import { FormField } from '../ui/FormField';
import { ModalDialog } from '../ui/ModalDialog';

export interface AuthModalProps {
  userCurrent: AuthProfessional;
  apiAvailable: boolean;
  tokenExpiresAt?: number | null;
  onClose: () => void;
  onLogin: (username: string, password: string) => Promise<void>;
  onLogout: () => Promise<void>;
  onToggleRoleDemo: (role: Role) => void;
}

export function AuthModal({
  userCurrent,
  apiAvailable: apiOnline,
  tokenExpiresAt,
  onClose,
  onLogin,
  onLogout,
  onToggleRoleDemo,
}: AuthModalProps) {
  const [username, setUsername] = useState(
    userCurrent.username || (userCurrent.role === 'PARTNER' ? 'parceira' : 'admin'),
  );
  const [password, setPassword] = useState('CuidarDemo123!');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [messageError, setMessageError] = useState('');
  const initialValues = useRef({ username, password });
  const dirty =
    username !== initialValues.current.username || password !== initialValues.current.password;

  const handleLogin = async (targetUsername = username, targetPassword = password) => {
    const cleaned = targetUsername.trim();
    if (!cleaned || !targetPassword) {
      setMessageError('Informe nome de usuário e senha.');
      return;
    }

    setMessageError('');
    setSubmitting(true);
    try {
      await onLogin(cleaned, targetPassword);
      onClose();
    } catch (error) {
      setMessageError(
        error instanceof Error ? error.message : 'Não foi possível autenticar na API.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const expiresFormatted = tokenExpiresAt
    ? new Date(tokenExpiresAt).toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <ModalDialog
      title="Acesso e sessão JWT"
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
              Encerrar sessão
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
        Sessão atual: <b>{userCurrent.name}</b>
        {userCurrent.username ? ` (@${userCurrent.username})` : ''} ·{' '}
        {getRoleLabel(userCurrent.role)} ·{' '}
        {apiOnline
          ? `Autenticada via JWT${expiresFormatted ? ` (expira às ${expiresFormatted})` : ''}`
          : 'Modo demonstração local'}
      </div>

      <form
        className="form-grid"
        onSubmit={(event) => {
          event.preventDefault();
          void handleLogin();
        }}
      >
        <FormField label="Acesso rápido (seed local)" fullWidth>
          <div className="segmented">
            <button
              type="button"
              disabled={submitting}
              className={userCurrent.role === 'ADMIN' ? 'active' : ''}
              onClick={() => {
                setUsername('admin');
                setPassword('CuidarDemo123!');
                if (apiOnline) {
                  void handleLogin('admin', 'CuidarDemo123!');
                } else {
                  onToggleRoleDemo('ADMIN');
                  onClose();
                }
              }}
            >
              Admin (@admin)
            </button>
            <button
              type="button"
              className={userCurrent.role === 'USER' ? 'active' : ''}
              onClick={() => {
                setUsername('paula');
                setPassword('CuidarDemo123!');
                if (apiOnline) {
                  void handleLogin('paula', 'CuidarDemo123!');
                } else {
                  onToggleRoleDemo('USER');
                  onClose();
                }
              }}
            >
              Clínica (@paula)
            </button>
            <button
              type="button"
              disabled={submitting}
              className={userCurrent.role === 'PARTNER' ? 'active' : ''}
              onClick={() => {
                setUsername('parceira');
                setPassword('CuidarDemo123!');
                if (apiOnline) {
                  void handleLogin('parceira', 'CuidarDemo123!');
                } else {
                  onToggleRoleDemo('PARTNER');
                  onClose();
                }
              }}
            >
              Parceira (@parceira)
            </button>
          </div>
        </FormField>

        <FormField label="Nome de usuário" htmlFor="auth-username">
          <input
            id="auth-username"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </FormField>

        <FormField label="Senha" htmlFor="auth-password">
          <div className="password-input-wrap">
            <input
              id="auth-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              className="password-toggle"
              onClick={() => setShowPassword((visible) => !visible)}
            >
              {showPassword ? 'Ocultar' : 'Mostrar'}
            </button>
          </div>
        </FormField>
      </form>

      <div className="form-note">
        O token JWT (<code>Authorization: Bearer</code>) fica somente em memória no cliente React,
        conforme o contrato de segurança da API, sem persistência em <code>localStorage</code>.
      </div>

      <div className="error" role="alert">
        {messageError}
      </div>
    </ModalDialog>
  );
}
