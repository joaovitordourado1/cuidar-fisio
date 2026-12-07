import { Role } from '@prisma/client';

export interface JwtAccessPayload {
  sub: string;
  jti: string;
  username: string;
  role: Role;
  iss?: string;
  aud?: string;
  iat?: number;
  exp?: number;
}

export interface AuthenticatedRequest {
  headers: { authorization?: string };
  user: {
    accountId: string;
    professionalId: string;
    clinicId: string | null;
    username: string;
    name: string;
    role: Role;
    sessionId: string;
  };
}
