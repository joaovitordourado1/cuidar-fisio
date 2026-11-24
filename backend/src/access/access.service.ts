import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { ServicoPrisma } from '../prisma/prisma.service';
import { gerarHashToken } from './access.guard';

const EXPIRACAO_EM_SEGUNDOS = 900;

@Injectable()
export class ServicoAcesso {
  private readonly hashFicticio = argon2.hash(randomBytes(32), { type: argon2.argon2id });

  constructor(private readonly prisma: ServicoPrisma) {}

  async entrar(entrada: unknown) {
    if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada)) throw this.entradaInvalida();
    const { email, password: senha } = entrada as Record<string, unknown>;
    if (typeof email !== 'string' || !email.trim() || email.length > 254 ||
        typeof senha !== 'string' || !senha || Buffer.byteLength(senha, 'utf8') > 1024) throw this.entradaInvalida();
    const conta = await this.prisma.account.findUnique({
      where: { email: email.trim().toLowerCase() }, include: { professional: true },
    });
    const valido = await argon2.verify(conta?.passwordHash || await this.hashFicticio, senha);
    if (!conta || !conta.active || !valido) {
      throw new UnauthorizedException({ error: { code: 'UNAUTHENTICATED', message: 'Credenciais inválidas.', details: [] } });
    }

    const token = randomBytes(32).toString('base64url');
    await this.prisma.authSession.create({ data: {
      tokenHash: gerarHashToken(token), accountId: conta.id, expiresAt: new Date(Date.now() + EXPIRACAO_EM_SEGUNDOS * 1000),
    } });
    return { accessToken: token, tokenType: 'Bearer', expiresIn: EXPIRACAO_EM_SEGUNDOS,
      professional: { id: conta.professional.id, name: conta.professional.name, role: conta.professional.role } };
  }

  async sair(idSessao: string) {
    await this.prisma.authSession.deleteMany({ where: { id: idSessao } });
  }

  private entradaInvalida() {
    return new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Informe e-mail e senha válidos.', details: [] } });
  }
}
