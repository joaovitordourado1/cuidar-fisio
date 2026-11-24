import React, { useState } from 'react';
import type { AuthProfessional, Role } from '../../types/agenda';
import { Button } from '../ui/Button';
import { FormField } from '../ui/FormField';
import { ModalDialog } from '../ui/ModalDialog';

export interface AuthModalProps {
  currentUser: AuthProfessional;
  apiOnline: boolean;
  onClose: () => void;
  onLogin: (email: string, password: string) => Promise<void>;
  onLogout: () => Promise<void>;
  onSwitchDemoRole: (role: Role) => void;
}

export function AuthModal({
  currentUser,
  apiOnline,
  onClose,
  onLogin,
  onLogout,
  onSwitchDemoRole,
}: AuthModalProps) {
  const [email, setEmail] = useState(
    currentUser.role === 'PARTNER' ? 'parceira@example.test' : 'admin@example.test',
  );
  const [password, setPassword] = useState('CuidarDemo123!');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const handleLogin = async (targetEmail = email, targetPassword = password) => {
    setErrorMessage('');
    setSubmitting(true);
    try {
      await onLogin(targetEmail, targetPassword);
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Não foi possível autenticar na API.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      title="Acesso e perfil da sessão"
      onClose={onClose}
      actions={
        <>
          {apiOnline && (
            <Button
              variant="danger"
              onClick={async () => {
                await onLogout();
                onClose();
              }}
              disabled={submitting}
            >
              Encerrar sessão API
            </Button>
          )}
          <Button onClick={onClose}>Fechar</Button>
          <Button variant="primary" onClick={() => handleLogin()} disabled={submitting}>
            {submitting ? 'Autenticando...' : 'Entrar na API'}
          </Button>
        </>
      }
    >
      <div className="notice">
        Sessão atual: <b>{currentUser.name}</b> (
        {currentUser.role === 'ADMIN' ? 'Administradora' : 'Fisioterapeuta parceira'}) ·{' '}
        {apiOnline ? 'Conectada à API NestJS (PostgreSQL)' : 'Modo demonstração local'}
      </div>

      <div className="form-grid">
        <FormField label="Acesso rápido (seed local)" fullWidth>
          <div className="segmented">
            <button
              type="button"
              className={currentUser.role === 'ADMIN' ? 'active' : ''}
              onClick={() => {
                setEmail('admin@example.test');
                setPassword('CuidarDemo123!');
                if (apiOnline) {
                  void handleLogin('admin@example.test', 'CuidarDemo123!');
                } else {
                  onSwitchDemoRole('ADMIN');
                  onClose();
                }
              }}
            >
              Administradora (admin@example.test)
            </button>
            <button
              type="button"
              className={currentUser.role === 'PARTNER' ? 'active' : ''}
              onClick={() => {
                setEmail('parceira@example.test');
                setPassword('CuidarDemo123!');
                if (apiOnline) {
                  void handleLogin('parceira@example.test', 'CuidarDemo123!');
                } else {
                  onSwitchDemoRole('PARTNER');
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
        {errorMessage}
      </div>
    </ModalDialog>
  );
}
