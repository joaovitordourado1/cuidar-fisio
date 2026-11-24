import { SetMetadata } from '@nestjs/common';
import { Role } from '@prisma/client';

export const CHAVE_PUBLICA = 'access:public';
export const CHAVE_PERFIS = 'access:roles';
export const Publico = () => SetMetadata(CHAVE_PUBLICA, true);
export const Perfis = (...perfis: Role[]) => SetMetadata(CHAVE_PERFIS, perfis);
