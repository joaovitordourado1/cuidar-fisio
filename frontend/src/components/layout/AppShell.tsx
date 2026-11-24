import React from 'react';
import type { Perfil } from '../../types/agenda';
import { obterIniciais } from '../../lib/date-time';

export type SecaoNavegacao =
  | 'Agenda'
  | 'Pacientes'
  | 'Prontuários'
  | 'Financeiro'
  | 'Relatórios'
  | 'Configurações';

const ICONES_NAVEGACAO: Record<SecaoNavegacao, string> = {
  Agenda: '▦',
  Pacientes: '♧',
  Prontuários: '▤',
  Financeiro: '◫',
  Relatórios: '▥',
  Configurações: '⚙',
};

const TODAS_SECOES: SecaoNavegacao[] = [
  'Agenda',
  'Pacientes',
  'Prontuários',
  'Financeiro',
  'Relatórios',
  'Configurações',
];

export interface PropriedadesEstruturaAplicacao {
  secaoAtiva: SecaoNavegacao;
  textoNavegacao?: string;
  aoSelecionarSecao: (secao: SecaoNavegacao) => void;
  nomeUsuario: string;
  perfilUsuario: Perfil;
  rotuloConexao: string;
  menuLateralAberto: boolean;
  aoAlternarMenuLateral: () => void;
  aoFecharMenuLateral: () => void;
  aoAbrirModalAutenticacao: () => void;
  aoRestaurarDemonstracao?: () => void;
  children: React.ReactNode;
}

export function EstruturaAplicacao({
  secaoAtiva: secaoAtiva,
  textoNavegacao: textoNavegacao,
  aoSelecionarSecao: aoSelecionarSecao,
  nomeUsuario: nomeUsuario,
  perfilUsuario: perfilUsuario,
  rotuloConexao: rotuloConexao,
  menuLateralAberto: menuLateralAberto,
  aoAlternarMenuLateral: aoAlternarMenuLateral,
  aoFecharMenuLateral: aoFecharMenuLateral,
  aoAbrirModalAutenticacao: aoAbrirModalAutenticacao,
  aoRestaurarDemonstracao: aoRestaurarDemonstracao,
  children,
}: PropriedadesEstruturaAplicacao) {
  const secoesVisiveis = TODAS_SECOES.filter(
    (secao) => perfilUsuario === 'ADMIN' || !['Financeiro', 'Relatórios'].includes(secao),
  );
  const iniciais = obterIniciais(nomeUsuario);
  const rotuloPerfil = perfilUsuario === 'ADMIN' ? 'Administradora' : 'Fisioterapeuta parceira';

  return (
    <div className="app">
      <aside className={`sidebar ${menuLateralAberto ? 'open' : ''}`.trim()}>
        <div className="brand">
          <span className="brandmark">✳</span>
          <span>
            <b>
              cuidar<span className="branddot">.</span>
            </b>
            <small>GESTÃO EM FISIOTERAPIA</small>
          </span>
        </div>

        <div className="workspace">
          <div className="workspace-icon">C</div>
          <div>
            <b>Meu espaço</b>
            <small>Clínica de fisioterapia</small>
          </div>
          <span>⌄</span>
        </div>

        <div className="nav-label">ESPAÇO DE TRABALHO</div>
        <nav>
          {secoesVisiveis.map((secao) => (
            <button
              key={secao}
              type="button"
              className={`nav-item ${secao === secaoAtiva ? 'active' : ''}`.trim()}
              onClick={() => {
                aoSelecionarSecao(secao);
                aoFecharMenuLateral();
              }}
            >
              <span className="ico">{ICONES_NAVEGACAO[secao]}</span>
              {secao}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="help">
            <span>✦</span>
            <div>
              <b>Seu cuidado, organizado.</b>
              <small>Mais tempo para o que importa.</small>
            </div>
          </div>

          <button
            type="button"
            className="profile profile-btn"
            onClick={aoAbrirModalAutenticacao}
            title="Alternar conta ou autenticar na API"
          >
            <div className="avatar">{iniciais}</div>
            <div className="grow">
              <b>{nomeUsuario}</b>
              <small>{rotuloPerfil}</small>
            </div>
            <span>⌄</span>
          </button>
        </div>
      </aside>

      <main>
        <header className="topbar">
          <button
            type="button"
            className="menu-toggle icon-btn"
            onClick={aoAlternarMenuLateral}
            aria-label="Abrir menu"
          >
            ☰
          </button>

          <div className="breadcrumb">
            Meu espaço <span> / </span>
            <b>{textoNavegacao || secaoAtiva}</b>
          </div>

          <div className="top-actions">
            <button
              type="button"
              className="demo-label demo-label-btn"
              onClick={aoAbrirModalAutenticacao}
              title="Gerenciar conexão e perfil de acesso"
            >
              <i /> {rotuloConexao}
            </button>
            {aoRestaurarDemonstracao && (
              <button
                type="button"
                className="icon-btn"
                onClick={aoRestaurarDemonstracao}
                title="Restaurar/recarregar dados"
                aria-label="Restaurar dados"
              >
                ↺
              </button>
            )}
            <button
              type="button"
              className="avatar small avatar-btn"
              onClick={aoAbrirModalAutenticacao}
              aria-label="Perfil de acesso"
            >
              {iniciais}
            </button>
          </div>
        </header>

        <div className="content">{children}</div>
      </main>
    </div>
  );
}
