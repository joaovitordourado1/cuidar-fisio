import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { hashToken } from './access.guard';
import { JwtAccessPayload } from './access.types';
import {
  JWT_ALGORITHM,
  JWT_AUDIENCE,
  JWT_ISSUER,
  getJwtExpiresInSeconds,
  normalizeUsername,
} from './jwt.config';

@Injectable()
export class AccessService {
  private readonly dummyHash = argon2.hash(randomBytes(32), { type: argon2.argon2id });

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async login(input: unknown) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw this.invalidInput();
    }

    const body = input as Record<string, unknown>;
    const unknownFields = Object.keys(body).filter(
      (key) => key !== 'username' && key !== 'password',
    );
    if (unknownFields.length > 0) {
      throw this.invalidInput(
        unknownFields.map((field) => ({ field, message: 'Campo não permitido no login.' })),
      );
    }

    const details: { field: string; message: string }[] = [];
    const username = normalizeUsername(body.username);
    if (!username) {
      details.push({
        field: 'username',
        message: 'Informe um nome de usuário válido (3 a 64 caracteres: letras, números, ".", "_" ou "-").',
      });
    }

    const password = body.password;
    if (
      typeof password !== 'string' ||
      !password ||
      Buffer.byteLength(password, 'utf8') > 1024
    ) {
      details.push({ field: 'password', message: 'Informe uma senha válida.' });
    }

    if (details.length > 0 || !username || typeof password !== 'string') {
      throw this.invalidInput(details);
    }

    const account = await this.prisma.account.findUnique({
      where: { username },
      include: { professional: true },
    });

    const valid = await argon2.verify(account?.passwordHash || (await this.dummyHash), password);
    if (!account || !account.active || !valid) {
      throw new UnauthorizedException({
        error: { code: 'UNAUTHENTICATED', message: 'Credenciais inválidas.', details: [] },
      });
    }

    const sessionId = randomUUID();
    const expiresIn = getJwtExpiresInSeconds();
    const expiresAt = new Date(Date.now() + expiresIn * 1000);

    const payload: JwtAccessPayload = {
      sub: account.professional.id,
      jti: sessionId,
      username: account.username,
      role: account.professional.role,
    };

    const accessToken = await this.jwtService.signAsync(payload, {
      algorithm: JWT_ALGORITHM,
      expiresIn,
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });

    await this.prisma.authSession.create({
      data: {
        id: sessionId,
        tokenHash: hashToken(accessToken),
        accountId: account.id,
        expiresAt,
      },
    });

    return {
      accessToken,
      tokenType: 'Bearer' as const,
      expiresIn,
      professional: {
        id: account.professional.id,
        name: account.professional.name,
        username: account.username,
        role: account.professional.role,
      },
    };
  }

  async restoreSession(token: string) {
    if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) {
      return null;
    }

    let payload: JwtAccessPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtAccessPayload>(token, {
        algorithms: [JWT_ALGORITHM],
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
      });
    } catch {
      return null;
    }

    if (!payload?.jti || !payload?.sub) {
      return null;
    }

    const session = await this.prisma.authSession.findUnique({
      where: { id: payload.jti },
      include: { account: { include: { professional: true } } },
    });

    if (!session || session.expiresAt <= new Date() || !session.account.active) {
      return null;
    }

    const expectedHash = Buffer.from(session.tokenHash, 'hex');
    const actualHash = Buffer.from(hashToken(token), 'hex');
    if (
      expectedHash.length !== actualHash.length ||
      !timingSafeEqual(expectedHash, actualHash)
    ) {
      return null;
    }

    const professional = session.account.professional;
    if (professional.id !== payload.sub) {
      return null;
    }

    const remainingMs = Math.max(0, session.expiresAt.getTime() - Date.now());
    const expiresIn = Math.max(1, Math.floor(remainingMs / 1000));

    return {
      accessToken: token,
      tokenType: 'Bearer' as const,
      expiresIn,
      professional: {
        id: professional.id,
        name: professional.name,
        username: session.account.username,
        role: professional.role,
      },
    };
  }

  async logout(sessionId: string) {
    await this.prisma.authSession.deleteMany({ where: { id: sessionId } });
  }

  private invalidInput(details: { field: string; message: string }[] = []) {
    return new BadRequestException({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Informe nome de usuário e senha válidos.',
        details,
      },
    });
  }
}
