import { Role } from '@prisma/client';

export interface RequisicaoAutenticada {
  headers: { authorization?: string };
  user: { accountId: string; professionalId: string; name: string; role: Role; sessionId: string };
}
