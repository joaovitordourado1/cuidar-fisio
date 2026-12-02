import type { Role } from '../types/agenda';

export function isClinicManager(role: Role): boolean {
  return role === 'ADMIN' || role === 'USER';
}

export function getRoleLabel(role: Role): string {
  switch (role) {
    case 'ADMIN':
      return 'Administrador (Sistema)';
    case 'USER':
      return 'Responsável da clínica';
    case 'PARTNER':
      return 'Fisioterapeuta parceiro';
  }
}

export function getRoleBadgeTone(role: Role): 'blue' | 'default' | 'amber' {
  switch (role) {
    case 'ADMIN':
      return 'blue';
    case 'USER':
      return 'default';
    case 'PARTNER':
      return 'amber';
  }
}

export function getManageableRoles(role: Role): Role[] {
  if (role === 'ADMIN') return ['USER', 'PARTNER', 'ADMIN'];
  if (role === 'USER') return ['PARTNER'];
  return [];
}
