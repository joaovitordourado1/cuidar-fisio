import React from 'react';
import type { Role } from '../../types/agenda';
import { getInitials } from '../../lib/date-time';
import { getRoleLabel, isClinicManager } from '../../lib/roles';

export type SectionNavigation =
  | 'Agenda'
  | 'Pacientes'
  | 'Prontuários'
  | 'Financeiro'
  | 'Relatórios'
  | 'Usuários'
  | 'Configurações';

const NAVIGATION_ICONS: Record<SectionNavigation, string> = {
  Agenda: '▦',
  'Pacientes': '♧',
  Prontuários: '▤',
  'Financeiro': '◫',
  Relatórios: '▥',
  'Usuários': '◎',
  Configurações: '⚙',
};

const ALL_SECTIONS: SectionNavigation[] = [
  'Agenda',
  'Pacientes',
  'Prontuários',
  'Financeiro',
  'Relatórios',
  'Usuários',
  'Configurações',
];

export interface AppShellProps {
  sectionActive: SectionNavigation;
  textNavigation?: string;
  onSelectSection: (section: SectionNavigation) => void;
  nameUser: string;
  roleUser: Role;
  labelConnection: string;
  menuSidebarOpen: boolean;
  onToggleMenuSidebar: () => void;
  onCloseMenuSidebar: () => void;
  onOpenModalAuth: () => void;
  onResetDemo?: () => void;
  children: React.ReactNode;
}

export function AppShell({
  sectionActive: sectionActive,
  textNavigation: textNavigation,
  onSelectSection: onSelectSection,
  nameUser: nameUser,
  roleUser: roleUser,
  labelConnection: labelConnection,
  menuSidebarOpen: menuSidebarOpen,
  onToggleMenuSidebar: onToggleMenuSidebar,
  onCloseMenuSidebar: onCloseMenuSidebar,
  onOpenModalAuth: onOpenModalAuth,
  onResetDemo: onResetDemo,
  children,
}: AppShellProps) {
  const sectionsVisible = ALL_SECTIONS.filter(
    (section) =>
      isClinicManager(roleUser) || (section !== 'Financeiro' && section !== 'Usuários'),
  );
  const initials = getInitials(nameUser);
  const labelRole = getRoleLabel(roleUser);

  return (
    <div className="app">
      <aside className={`sidebar ${menuSidebarOpen ? 'open' : ''}`.trim()}>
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
          {sectionsVisible.map((section) => (
            <button
              key={section}
              type="button"
              className={`nav-item ${section === sectionActive ? 'active' : ''}`.trim()}
              onClick={() => {
                onSelectSection(section);
                onCloseMenuSidebar();
              }}
            >
              <span className="ico">{NAVIGATION_ICONS[section]}</span>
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
            onClick={onOpenModalAuth}
            title="Alternar conta ou autenticar na API"
          >
            <div className="avatar">{initials}</div>
            <div className="grow">
              <b>{nameUser}</b>
              <small>{labelRole}</small>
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
            onClick={onToggleMenuSidebar}
            aria-label="Abrir menu"
          >
            ☰
          </button>

          <div className="breadcrumb">
            Meu espaço <span> / </span>
            <b>{textNavigation || sectionActive}</b>
          </div>

          <div className="top-actions">
            <button
              type="button"
              className="demo-label demo-label-btn"
              onClick={onOpenModalAuth}
              title="Gerenciar conexão e perfil de acesso"
            >
              <i /> {labelConnection}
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
              onClick={onOpenModalAuth}
              aria-label="Role de acesso"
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
