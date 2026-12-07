import { Role } from '@prisma/client';

export const ALL_ROLES: Role[] = [Role.ADMIN, Role.USER, Role.PARTNER];
export const CLINIC_MANAGER_ROLES: Role[] = [Role.USER];

/**
 * Papel com autonomia de gestão da clínica.
 */
export function isClinicManagerRole(role: Role): boolean {
  return role === Role.USER;
}

/**
 * Hierarquia de gestão de contas:
 * - ADMIN cria e gerencia contas de qualquer papel (ADMIN, USER, PARTNER).
 * - USER (responsável pela clínica) cria e gerencia exclusivamente contas PARTNER.
 * - PARTNER não possui permissão de gestão de contas.
 */
export function getManageableRoles(actorRole: Role): Role[] {
  if (actorRole === Role.ADMIN) {
    return [Role.ADMIN, Role.USER, Role.PARTNER];
  }
  if (actorRole === Role.USER) {
    return [Role.PARTNER];
  }
  return [];
}

export function canManageRole(actorRole: Role, targetRole: Role): boolean {
  return getManageableRoles(actorRole).includes(targetRole);
}
