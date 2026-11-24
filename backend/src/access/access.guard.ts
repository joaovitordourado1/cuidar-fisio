import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { createHash } from 'node:crypto';
import { ServicoPrisma } from '../prisma/prisma.service';
import { CHAVE_PUBLICA, CHAVE_PERFIS } from './access.decorators';
import { RequisicaoAutenticada } from './access.types';

export function gerarHashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class GuardaAcesso implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly prisma: ServicoPrisma) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const targets = [contexto.getHandler(), contexto.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(CHAVE_PUBLICA, targets)) return true;

    const requisicao = contexto.switchToHttp().getRequest<RequisicaoAutenticada>();
    const cabecalho = requisicao.headers.authorization || '';
    const match = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(cabecalho);
    if (!match) throw this.naoAutenticado();

    const sessao = await this.prisma.authSession.findUnique({
      where: { tokenHash: gerarHashToken(match[1]) },
      include: { account: { include: { professional: true } } },
    });
    if (!sessao || sessao.expiresAt <= new Date() || !sessao.account.active) throw this.naoAutenticado();

    const profissional = sessao.account.professional;
    requisicao.user = { accountId: sessao.accountId, professionalId: profissional.id, name: profissional.name, role: profissional.role, sessionId: sessao.id };
    const perfisPermitidos = this.reflector.getAllAndOverride<Role[]>(CHAVE_PERFIS, targets);
    // Exigir autorização explícita também para novas rotas, evitando exposição por omissão.
    if (!perfisPermitidos || !perfisPermitidos.includes(profissional.role)) {
      throw new ForbiddenException({ error: { code: 'FORBIDDEN', message: 'Acesso negado.', details: [] } });
    }
    return true;
  }

  private naoAutenticado() {
    return new UnauthorizedException({ error: { code: 'UNAUTHENTICATED', message: 'Autenticação necessária.', details: [] } });
  }
}
