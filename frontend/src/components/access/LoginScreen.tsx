import React, { useState, type FormEvent } from 'react';
import { Button } from '../ui/Button';
import { FormField } from '../ui/FormField';

export interface LoginScreenProps {
  onLogin: (username: string, password: string) => Promise<void>;
  onDemo: () => void;
  expired?: boolean;
  onExit?: () => void;
}

export function LoginScreen({
  onLogin,
  onDemo,
  expired = false,
  onExit,
}: LoginScreenProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedUsername = username.trim();
    if (!trimmedUsername || !password) {
      setError('Informe seu nome de usuário e senha.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await onLogin(trimmedUsername, password);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Não foi possível entrar.');
    } finally {
      setLoading(false);
    }
  }

  const fillDemoAccount = (demoUsername: string) => {
    setUsername(demoUsername);
    setPassword('CuidarDemo123!');
    setError('');
  };

  return (
    <main className="login-page login-screen">
      <section className="panel login-card login-panel">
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
          <h1>Cuidar</h1>
          <p>
            {expired
              ? 'Sua sessão expirou. Entre novamente para continuar.'
              : 'Entre com seu nome de usuário e senha para acessar sua conta.'}
          </p>
        </div>

        {expired && (
          <div className="notice" role="status">
            Rascunhos clínicos ficam guardados nesta página para a mesma conta e não são enviados
            automaticamente. Encerrar a sessão ou entrar em outra conta descarta os rascunhos.
          </div>
        )}

        <form className="login-form" onSubmit={submit}>
          <FormField label="Nome de usuário" htmlFor="login-username" fullWidth>
            <input
              id="login-username"
              name="username"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="Ex.: admin"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={loading}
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
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={loading}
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

          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}

          <Button type="submit" variant="primary" className="login-submit" disabled={loading}>
            {loading ? 'Entrando…' : 'Entrar'}
          </Button>
        </form>

        {!expired && (
          <>
            <div className="login-divider">
              <span>Contas fictícias do ambiente local</span>
            </div>
            <div className="login-quick-actions login-quick-actions-3">
              <button
                type="button"
                className="btn"
                disabled={loading}
                onClick={() => fillDemoAccount('admin')}
              >
                Admin (@admin)
              </button>
              <button
                type="button"
                className="btn"
                disabled={loading}
                onClick={() => fillDemoAccount('paula')}
              >
                Clínica (@paula)
              </button>
              <button
                type="button"
                className="btn"
                disabled={loading}
                onClick={() => fillDemoAccount('parceira')}
              >
                Parceira (@parceira)
              </button>
            </div>
          </>
        )}

        <div className="login-footer">
          <p className="form-note" style={{ margin: 0 }}>
            A sessão utiliza <b>Token JWT (Bearer HS256)</b> com cookie <code>HttpOnly</code> para
            manter o acesso ao recarregar, sem persistência em <code>localStorage</code>.
          </p>
          {expired ? (
            <Button onClick={onExit} disabled={loading}>
              Encerrar sessão
            </Button>
          ) : (
            <>
              <p className="form-note" style={{ margin: 0 }}>
                Quer conhecer o sistema com dados fictícios?
              </p>
              <Button onClick={onDemo} disabled={loading}>
                Entrar na demonstração
              </Button>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
