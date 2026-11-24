import React, { useState } from 'react';
import type { ProfissionalAutenticado, Perfil } from '../../types/agenda';
import { Botao } from '../ui/Button';
import { CampoFormulario } from '../ui/FormField';
import { JanelaModal } from '../ui/ModalDialog';

export interface PropriedadesModalAutenticacao {
  usuarioAtual: ProfissionalAutenticado;
  apiDisponivel: boolean;
  aoFechar: () => void;
  aoEntrar: (email: string, senha: string) => Promise<void>;
  aoSair: () => Promise<void>;
  aoAlternarPerfilDemonstrativo: (perfil: Perfil) => void;
}

export function ModalAutenticacao({
  usuarioAtual: usuarioAtual,
  apiDisponivel: apiOnline,
  aoFechar: aoFechar,
  aoEntrar: aoEntrar,
  aoSair: aoSair,
  aoAlternarPerfilDemonstrativo: aoAlternarPerfilDemonstrativo,
}: PropriedadesModalAutenticacao) {
  const [email, definirEmail] = useState(
    usuarioAtual.role === 'PARTNER' ? 'parceira@example.test' : 'admin@example.test',
  );
  const [senha, definirSenha] = useState('CuidarDemo123!');
  const [enviando, definirEnviando] = useState(false);
  const [mensagemErro, definirMensagemErro] = useState('');

  const realizarLogin = async (emailDestino = email, senhaDestino = senha) => {
    definirMensagemErro('');
    definirEnviando(true);
    try {
      await aoEntrar(emailDestino, senhaDestino);
      aoFechar();
    } catch (erro) {
      definirMensagemErro(erro instanceof Error ? erro.message : 'Não foi possível autenticar na API.');
    } finally {
      definirEnviando(false);
    }
  };

  return (
    <JanelaModal
      titulo="Acesso e perfil da sessão"
      aoFechar={aoFechar}
      acoes={
        <>
          {apiOnline && (
            <Botao
              variante="danger"
              onClick={async () => {
                await aoSair();
                aoFechar();
              }}
              disabled={enviando}
            >
              Encerrar sessão API
            </Botao>
          )}
          <Botao onClick={aoFechar}>Fechar</Botao>
          <Botao variante="primary" onClick={() => realizarLogin()} disabled={enviando}>
            {enviando ? 'Autenticando...' : 'Entrar na API'}
          </Botao>
        </>
      }
    >
      <div className="notice">
        Sessão atual: <b>{usuarioAtual.name}</b> (
        {usuarioAtual.role === 'ADMIN' ? 'Administradora' : 'Fisioterapeuta parceira'}) ·{' '}
        {apiOnline ? 'Conectada à API NestJS (PostgreSQL)' : 'Modo demonstração local'}
      </div>

      <div className="form-grid">
        <CampoFormulario rotulo="Acesso rápido (seed local)" larguraTotal>
          <div className="segmented">
            <button
              type="button"
              className={usuarioAtual.role === 'ADMIN' ? 'active' : ''}
              onClick={() => {
                definirEmail('admin@example.test');
                definirSenha('CuidarDemo123!');
                if (apiOnline) {
                  void realizarLogin('admin@example.test', 'CuidarDemo123!');
                } else {
                  aoAlternarPerfilDemonstrativo('ADMIN');
                  aoFechar();
                }
              }}
            >
              Administradora (admin@example.test)
            </button>
            <button
              type="button"
              className={usuarioAtual.role === 'PARTNER' ? 'active' : ''}
              onClick={() => {
                definirEmail('parceira@example.test');
                definirSenha('CuidarDemo123!');
                if (apiOnline) {
                  void realizarLogin('parceira@example.test', 'CuidarDemo123!');
                } else {
                  aoAlternarPerfilDemonstrativo('PARTNER');
                  aoFechar();
                }
              }}
            >
              Parceira (parceira@example.test)
            </button>
          </div>
        </CampoFormulario>

        <CampoFormulario rotulo="E-mail" htmlFor="auth-email">
          <input
            id="auth-email"
            type="email"
            value={email}
            onChange={(e) => definirEmail(e.target.value)}
          />
        </CampoFormulario>

        <CampoFormulario rotulo="Senha" htmlFor="auth-password">
          <input
            id="auth-password"
            type="password"
            value={senha}
            onChange={(e) => definirSenha(e.target.value)}
          />
        </CampoFormulario>
      </div>

      <div className="form-note">
        O token de acesso fica somente em memória no cliente React, conforme o contrato da API, sem
        persistência em <code>localStorage</code>.
      </div>

      <div className="error" role="alert">
        {mensagemErro}
      </div>
    </JanelaModal>
  );
}
