import React, { useState } from 'react';
import { Button } from '../ui/Button';
import { FormField } from '../ui/FormField';

export interface LoginScreenProps {
  initialNotice?: string | null;
  onLogin: (username: string, password: string) => Promise<void>;
  onEnterDemoMode: () => void;
}

export function LoginScreen({
  initialNotice,
  onLogin,
  onEnterDemoMode,
}: LoginScreenProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const submitCredentials = async (targetUsername: string, targetPassword: string) => {
    const trimmedUsername = targetUsername.trim();
    if (!trimmedUsername || !targetPassword) {
      setErrorMessage('Informe seu nome de usuário e senha.');
      return;
    }

    setErrorMessage('');
    setSubmitting(true);
    try {
      await onLogin(trimmedUsername, targetPassword);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Não foi possível autenticar na API.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await submitCredentials(username, password);
  };

  const fillDemoAccount = (demoUsername: string) => {
    setUsername(demoUsername);
    setPassword('CuidarDemo123!');
    setErrorMessage('');
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="brand login-brand">
          <span className="brandmark">✳</span>
          <span>
            <b>
              cuidar<span className="branddot">.</span>
            </b>
            <small>GESTÃO EM FISIOTERAPIA</small>
          </span>
        </div>

        <div className="login-header">
          <div className="eyebrow">AUTENTICAÇÃO SEGURA · JWT</div>
          <h1>Entrar no sistema</h1>
          <p>Acesse a agenda, pacientes e prontuários com seu nome de usuário e senha.</p>
        </div>

        {initialNotice && (
          <div className="notice" role="status">
            {initialNotice}
          </div>
        )}

        <form className="login-form" onSubmit={handleSubmit} noValidate>
          <FormField label="Nome de usuário" htmlFor="login-username" fullWidth>
            <input
              id="login-username"
              name="username"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoFocus
              placeholder="Ex.: admin"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              disabled={submitting}
              required
            />
          </FormField>

          <FormField label="Senha" htmlFor="login-password" fullWidth>
            <div className="password-input-wrap">
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Digite sua senha"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={submitting}
                required
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
              >
                {showPassword ? 'Ocultar' : 'Mostrar'}
              </button>
            </div>
          </FormField>

          {errorMessage && (
            <div className="error" role="alert">
              {errorMessage}
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            className="login-submit"
            disabled={submitting}
          >
            {submitting ? 'Autenticando...' : 'Entrar'}
          </Button>
        </form>

        <div className="login-divider">
          <span>Contas fictícias do ambiente local</span>
        </div>

        <div className="login-quick-actions login-quick-actions-3">
          <button
            type="button"
            className="btn"
            disabled={submitting}
            onClick={() => fillDemoAccount('admin')}
          >
            Admin (@admin)
          </button>
          <button
            type="button"
            className="btn"
            disabled={submitting}
            onClick={() => fillDemoAccount('paula')}
          >
            Clínica (@paula)
          </button>
          <button
            type="button"
            className="btn"
            disabled={submitting}
            onClick={() => fillDemoAccount('parceira')}
          >
            Parceira (@parceira)
          </button>
        </div>

        <div className="login-footer">
          <p className="form-note" style={{ margin: 0 }}>
            A sessão utiliza <b>Token JWT (Bearer HS256)</b> mantido exclusivamente em memória, sem
            persistência em <code>localStorage</code>.
          </p>
          <button
            type="button"
            className="btn-link"
            onClick={onEnterDemoMode}
            disabled={submitting}
          >
            Continuar em modo demonstração offline →
          </button>
        </div>
      </div>
    </div>
  );
}
