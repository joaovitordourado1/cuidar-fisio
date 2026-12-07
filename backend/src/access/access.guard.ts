import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import { createHash, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { PUBLIC_KEY, ROLES_KEY } from './access.decorators';
import { AuthenticatedRequest, JwtAccessPayload } from './access.types';
import { JWT_ALGORITHM, JWT_AUDIENCE, JWT_ISSUER } from './jwt.config';

const BEARER_JWT_PATTERN = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i;

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, targets)) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = request.headers.authorization || '';
    const match = BEARER_JWT_PATTERN.exec(header);
    if (!match) throw this.unauthenticated();

    const token = match[1];
    let payload: JwtAccessPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtAccessPayload>(token, {
        algorithms: [JWT_ALGORITHM],
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
      });
    } catch {
      throw this.unauthenticated();
    }

    if (!payload?.jti || !payload?.sub) {
      throw this.unauthenticated();
    }

    const session = await this.prisma.authSession.findUnique({
      where: { id: payload.jti },
      include: { account: { include: { professional: true } } },
    });

    if (!session || session.expiresAt <= new Date() || !session.account.active) {
      throw this.unauthenticated();
    }

    const expectedHash = Buffer.from(session.tokenHash, 'hex');
    const actualHash = Buffer.from(hashToken(token), 'hex');
    if (
      expectedHash.length !== actualHash.length ||
      !timingSafeEqual(expectedHash, actualHash)
    ) {
      throw this.unauthenticated();
    }

    const professional = session.account.professional;
    if (professional.id !== payload.sub) {
      throw this.unauthenticated();
    }

    const resolvedClinicId =
      professional.role === Role.USER
        ? professional.id
        : professional.role === Role.PARTNER
          ? professional.clinicId
          : null;
    if (
      (professional.role === Role.USER || professional.role === Role.PARTNER) &&
      !resolvedClinicId
    ) {
      throw this.unauthenticated();
    }

    request.user = {
      accountId: session.accountId,
      professionalId: professional.id,
      clinicId: resolvedClinicId,
      username: session.account.username,
      name: professional.name,
      role: professional.role,
      sessionId: session.id,
    };

    const allowedRoles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, targets);
    // Exigir autorização explícita também para novas rotas, evitando exposição por omissão.
    if (!allowedRoles || !allowedRoles.includes(professional.role)) {
      throw new ForbiddenException({
        error: { code: 'FORBIDDEN', message: 'Acesso negado.', details: [] },
      });
    }
    return true;
  }

  private unauthenticated() {
    return new UnauthorizedException({
      error: { code: 'UNAUTHENTICATED', message: 'Autenticação necessária.', details: [] },
    });
  }
}
