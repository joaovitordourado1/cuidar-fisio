import { SetMetadata } from '@nestjs/common';
import { Role } from '@prisma/client';

export const PUBLIC_KEY = 'access:public';
export const ROLES_KEY = 'access:roles';
export const Public = () => SetMetadata(PUBLIC_KEY, true);
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
