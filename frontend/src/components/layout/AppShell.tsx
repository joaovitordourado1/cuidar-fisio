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
];

export interface AppShellProps {
  sectionActive: SectionNavigation;
  textNavigation?: string;
  onSelectSection: (section: SectionNavigation) => void;
  nameUser: string;
  roleUser: Role;
  demoMode: boolean;
  professionals: { id: string; name: string }[];
  professionalFilter: string;
  onChangeProfessionalFilter: (id: string) => void;
  menuSidebarOpen: boolean;
  onToggleMenuSidebar: () => void;
  onCloseMenuSidebar: () => void;
  onLogout: () => void;
  onResetDemo?: () => void;
  children: React.ReactNode;
}

export function AppShell({
  sectionActive: sectionActive,
  textNavigation: textNavigation,
  onSelectSection: onSelectSection,
  nameUser: nameUser,
  roleUser: roleUser,
  demoMode,
  professionals,
  professionalFilter,
  onChangeProfessionalFilter,
  menuSidebarOpen: menuSidebarOpen,
  onToggleMenuSidebar: onToggleMenuSidebar,
  onCloseMenuSidebar: onCloseMenuSidebar,
  onLogout,
  onResetDemo: onResetDemo,
  children,
}: AppShellProps) {
  const sectionsVisible = ALL_SECTIONS.filter(
    (section) =>
      roleUser === 'ADMIN' ? section === 'Usuários' : isClinicManager(roleUser) || (section !== 'Financeiro' && section !== 'Usuários'),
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

        {roleUser !== 'ADMIN' && <div className="workspace agenda-professional-filter">
          {isClinicManager(roleUser) ? (
            <label>
              <b>Agenda por profissional</b>
              <select
                aria-label="Agenda por profissional"
                value={professionalFilter}
                onChange={(event) => {
                  onChangeProfessionalFilter(event.target.value);
                  onSelectSection('Agenda');
                  onCloseMenuSidebar();
                }}
              >
                <option value="">Todas as profissionais</option>
                {professionals.map((professional) => (
                  <option key={professional.id} value={professional.id}>{professional.name}</option>
                ))}
              </select>
            </label>
          ) : (
            <div><b>Minha agenda</b><small>{nameUser}</small></div>
          )}
        </div>}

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
          <div className="profile profile-account">
            <div className="avatar">{initials}</div>
            <div className="profile-identity"><b>{nameUser}</b><small>{labelRole}</small></div>
            <button type="button" className="logout-button" onClick={onLogout}>Sair</button>
          </div>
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
            {demoMode && <span className="demo-mode-indicator">MODO DEMONSTRAÇÃO</span>}
            {onResetDemo && roleUser !== 'ADMIN' && (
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
          </div>
        </header>

        <div className="content">{children}</div>
      </main>
    </div>
  );
}
