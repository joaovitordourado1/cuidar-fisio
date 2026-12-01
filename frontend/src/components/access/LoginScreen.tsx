import { useState, type FormEvent } from 'react';
import { Button } from '../ui/Button';
import { FormField } from '../ui/FormField';

export function LoginScreen({ onLogin, onDemo, expired = false, onExit }: {
  onLogin: (email: string, password: string) => Promise<void>;
  onDemo: () => void;
  expired?: boolean;
  onExit?: () => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try { await onLogin(email, password); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Não foi possível entrar.'); }
    finally { setLoading(false); }
  }
  return (
    <main className="login-screen">
      <section className="panel login-panel">
        <h1>Cuidar</h1>
        <p>{expired ? 'Sua sessão expirou. Entre novamente para continuar.' : 'Entre para acessar a sua conta.'}</p>
        {expired && <p>Rascunhos clínicos ficam guardados nesta página para a mesma conta e não são enviados automaticamente. Encerrar a sessão ou entrar em outra conta descarta os rascunhos.</p>}
        <form onSubmit={submit}>
          <FormField label="E-mail" htmlFor="login-email">
            <input id="login-email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </FormField>
          <FormField label="Senha" htmlFor="login-password">
            <input id="login-password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </FormField>
          {error && <p className="error" role="alert">{error}</p>}
          <Button type="submit" variant="primary" disabled={loading}>{loading ? 'Entrando…' : 'Entrar'}</Button>
        </form>
        {expired ? (
          <Button onClick={onExit} disabled={loading}>Encerrar sessão</Button>
        ) : <>
          <p>Quer conhecer o sistema com dados fictícios?</p>
          <Button onClick={onDemo} disabled={loading}>Entrar na demonstração</Button>
        </>}
      </section>
    </main>
  );
}
