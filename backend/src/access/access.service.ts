import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { hashToken } from './access.guard';

const EXPIRES_IN_SECONDS = 900;

@Injectable()
export class AccessService {
  private readonly dummyHash = argon2.hash(randomBytes(32), { type: argon2.argon2id });

  constructor(private readonly prisma: PrismaService) {}

  async login(input: unknown) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw this.invalidInput();
    const { email, password: password } = input as Record<string, unknown>;
    if (typeof email !== 'string' || !email.trim() || email.length > 254 ||
        typeof password !== 'string' || !password || Buffer.byteLength(password, 'utf8') > 1024) throw this.invalidInput();
    const account = await this.prisma.account.findUnique({
      where: { email: email.trim().toLowerCase() }, include: { professional: true },
    });
    const valid = await argon2.verify(account?.passwordHash || await this.dummyHash, password);
    if (!account || !account.active || !valid) {
      throw new UnauthorizedException({ error: { code: 'UNAUTHENTICATED', message: 'Credenciais inválidas.', details: [] } });
    }

    const token = randomBytes(32).toString('base64url');
    await this.prisma.authSession.create({ data: {
      tokenHash: hashToken(token), accountId: account.id, expiresAt: new Date(Date.now() + EXPIRES_IN_SECONDS * 1000),
    } });
    return { accessToken: token, tokenType: 'Bearer', expiresIn: EXPIRES_IN_SECONDS,
      professional: { id: account.professional.id, name: account.professional.name, role: account.professional.role } };
  }

  async logout(sessionId: string) {
    await this.prisma.authSession.deleteMany({ where: { id: sessionId } });
  }

  private invalidInput() {
    return new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Informe e-mail e senha válidos.', details: [] } });
  }
}
