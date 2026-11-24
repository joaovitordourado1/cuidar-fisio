import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { PUBLIC_KEY, ROLES_KEY } from './access.decorators';
import { AuthenticatedRequest } from './access.types';

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, targets)) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = request.headers.authorization || '';
    const match = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(header);
    if (!match) throw this.unauthenticated();

    const session = await this.prisma.authSession.findUnique({
      where: { tokenHash: hashToken(match[1]) },
      include: { account: { include: { professional: true } } },
    });
    if (!session || session.expiresAt <= new Date() || !session.account.active) throw this.unauthenticated();

    const professional = session.account.professional;
    request.user = { accountId: session.accountId, professionalId: professional.id, name: professional.name, role: professional.role, sessionId: session.id };
    const allowedRoles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, targets);
    // Exigir autorização explícita também para novas rotas, evitando exposição por omissão.
    if (!allowedRoles || !allowedRoles.includes(professional.role)) {
      throw new ForbiddenException({ error: { code: 'FORBIDDEN', message: 'Acesso negado.', details: [] } });
    }
    return true;
  }

  private unauthenticated() {
    return new UnauthorizedException({ error: { code: 'UNAUTHENTICATED', message: 'Autenticação necessária.', details: [] } });
  }
}
