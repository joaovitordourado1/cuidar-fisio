import type { Role } from '../types/agenda';
import type { SectionNavigation } from '../components/layout/AppShell';

const SECTION_TO_QUERY: Record<SectionNavigation, string> = {
  Agenda: 'agenda',
  Pacientes: 'pacientes',
  Prontuários: 'prontuarios',
  Financeiro: 'financeiro',
  Relatórios: 'relatorios',
  Usuários: 'usuarios',
  Configurações: 'configuracoes',
};

const QUERY_TO_SECTION: Record<string, SectionNavigation> = {
  agenda: 'Agenda',
  pacientes: 'Pacientes',
  prontuarios: 'Prontuários',
  financeiro: 'Financeiro',
  relatorios: 'Relatórios',
  usuarios: 'Usuários',
  configuracoes: 'Configurações',
};

export function resolvePermittedSection(
  section: SectionNavigation,
  role: Role,
): SectionNavigation {
  if (role === 'ADMIN') return 'Usuários';
  if (role === 'PARTNER' && (section === 'Financeiro' || section === 'Usuários')) {
    return 'Agenda';
  }
  return section;
}

export function readSectionFromSearch(search: string): SectionNavigation {
  const param = new URLSearchParams(search).get('secao')?.trim().toLowerCase();
  return (param && QUERY_TO_SECTION[param]) || 'Agenda';
}

export function readSectionFromUrl(): SectionNavigation {
  if (typeof window === 'undefined') return 'Agenda';
  return readSectionFromSearch(window.location.search);
}

export function buildUrlWithSection(href: string, section: SectionNavigation): string {
  const url = new URL(href);
  if (section === 'Agenda') {
    url.searchParams.delete('secao');
  } else {
    url.searchParams.set('secao', SECTION_TO_QUERY[section]);
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

export function writeSectionToUrl(section: SectionNavigation): void {
  if (typeof window === 'undefined') return;
  const next = buildUrlWithSection(window.location.href, section);
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (next !== current) {
    window.history.replaceState(null, '', next);
  }
}
