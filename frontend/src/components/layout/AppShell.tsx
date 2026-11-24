import React from 'react';
import type { Role } from '../../types/agenda';
import { getInitials } from '../../lib/date-time';

export type NavSection =
  | 'Agenda'
  | 'Pacientes'
  | 'Prontuários'
  | 'Financeiro'
  | 'Relatórios'
  | 'Configurações';

const NAV_ICONS: Record<NavSection, string> = {
  Agenda: '▦',
  Pacientes: '♧',
  Prontuários: '▤',
  Financeiro: '◫',
  Relatórios: '▥',
  Configurações: '⚙',
};

const ALL_SECTIONS: NavSection[] = [
  'Agenda',
  'Pacientes',
  'Prontuários',
  'Financeiro',
  'Relatórios',
  'Configurações',
];

export interface AppShellProps {
  activeSection: NavSection;
  breadcrumbText?: string;
  onSelectSection: (section: NavSection) => void;
  userName: string;
  userRole: Role;
  connectionLabel: string;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  onCloseSidebar: () => void;
  onOpenAuthModal: () => void;
  onResetDemo?: () => void;
  children: React.ReactNode;
}

export function AppShell({
  activeSection,
  breadcrumbText,
  onSelectSection,
  userName,
  userRole,
  connectionLabel,
  sidebarOpen,
  onToggleSidebar,
  onCloseSidebar,
  onOpenAuthModal,
  onResetDemo,
  children,
}: AppShellProps) {
  const visibleSections = ALL_SECTIONS.filter(
    (section) => userRole === 'ADMIN' || !['Financeiro', 'Relatórios'].includes(section),
  );
  const initials = getInitials(userName);
  const roleLabel = userRole === 'ADMIN' ? 'Administradora' : 'Fisioterapeuta parceira';

  return (
    <div className="app">
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`.trim()}>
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
          {visibleSections.map((section) => (
            <button
              key={section}
              type="button"
              className={`nav-item ${section === activeSection ? 'active' : ''}`.trim()}
              onClick={() => {
                onSelectSection(section);
                onCloseSidebar();
              }}
            >
              <span className="ico">{NAV_ICONS[section]}</span>
              {section}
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
            onClick={onOpenAuthModal}
            title="Alternar conta ou autenticar na API"
          >
            <div className="avatar">{initials}</div>
            <div className="grow">
              <b>{userName}</b>
              <small>{roleLabel}</small>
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
            onClick={onToggleSidebar}
            aria-label="Abrir menu"
          >
            ☰
          </button>

          <div className="breadcrumb">
            Meu espaço <span> / </span>
            <b>{breadcrumbText || activeSection}</b>
          </div>

          <div className="top-actions">
            <button
              type="button"
              className="demo-label demo-label-btn"
              onClick={onOpenAuthModal}
              title="Gerenciar conexão e perfil de acesso"
            >
              <i /> {connectionLabel}
            </button>
            {onResetDemo && (
              <button
                type="button"
                className="icon-btn"
                onClick={onResetDemo}
                title="Restaurar/recarregar dados"
                aria-label="Restaurar dados"
              >
                ↺
              </button>
            )}
            <button
              type="button"
              className="avatar small avatar-btn"
              onClick={onOpenAuthModal}
              aria-label="Perfil de acesso"
            >
              {initials}
            </button>
          </div>
        </header>

        <div className="content">{children}</div>
      </main>
    </div>
  );
}
