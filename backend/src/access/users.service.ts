import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service';
import { hasUuidFormat } from '../validation/fields';
import { AuthenticatedRequest } from './access.types';
import { normalizeUsername } from './jwt.config';
import { ALL_ROLES, canManageRole, getManageableRoles, requireClinicId } from './roles.policy';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_BYTES = 1024;

const accountWithClinicInclude = {
  professional: {
    include: {
      clinic: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.AccountInclude;

export interface SerializedManagedUser {
  id: string;
  professionalId: string;
  clinicId: string | null;
  clinicName: string | null;
  name: string;
  username: string;
  email: string | null;
  role: Role;
  active: boolean;
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(actor: AuthenticatedRequest['user']) {
    const allowedRoles = getManageableRoles(actor.role);
    if (allowedRoles.length === 0) {
      throw this.forbidden();
    }

    const clinicScope = actor.role === Role.USER ? { clinicId: requireClinicId(actor) } : {};

    const accounts = await this.prisma.account.findMany({
      where: {
        professional: {
          role: { in: allowedRoles },
          ...clinicScope,
        },
      },
      include: accountWithClinicInclude,
      orderBy: [{ professional: { role: 'asc' } }, { professional: { name: 'asc' } }],
    });

    return {
      items: accounts.map((account) => this.serialize(account)),
      allowedRolesToCreate: allowedRoles,
    };
  }

  async create(actor: AuthenticatedRequest['user'], input: unknown): Promise<SerializedManagedUser> {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw this.validationError([]);
    }

    const body = input as Record<string, unknown>;
    const allowedKeys = new Set(['name', 'username', 'password', 'role', 'email', 'clinicId']);
    const unknownKeys = Object.keys(body).filter((key) => !allowedKeys.has(key));
    if (unknownKeys.length > 0) {
      throw this.validationError(
        unknownKeys.map((field) => ({ field, message: 'Campo não permitido.' })),
      );
    }

    const details: { field: string; message: string }[] = [];

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 2 || name.length > 120) {
      details.push({ field: 'name', message: 'Informe um nome entre 2 e 120 caracteres.' });
    }

    const username = normalizeUsername(body.username);
    if (!username) {
      details.push({
        field: 'username',
        message: 'Informe um nome de usuário válido (3 a 64 caracteres: letras, números, ".", "_" ou "-").',
      });
    }

    const password = typeof body.password === 'string' ? body.password : '';
    if (
      password.length < MIN_PASSWORD_LENGTH ||
      Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES
    ) {
      details.push({
        field: 'password',
        message: `A senha deve ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`,
      });
    }

    let email: string | null = null;
    if (body.email !== undefined && body.email !== null && body.email !== '') {
      if (typeof body.email !== 'string') {
        details.push({ field: 'email', message: 'Informe um e-mail válido.' });
      } else {
        const normalizedEmail = body.email.trim().toLowerCase();
        if (normalizedEmail.length > 254 || !EMAIL_PATTERN.test(normalizedEmail)) {
          details.push({ field: 'email', message: 'Informe um e-mail válido.' });
        } else {
          email = normalizedEmail;
        }
      }
    }

    const roleRaw = body.role;
    const isValidRole = typeof roleRaw === 'string' && ALL_ROLES.includes(roleRaw as Role);
    if (!isValidRole) {
      details.push({
        field: 'role',
        message: 'Informe um papel válido (ADMIN, USER ou PARTNER).',
      });
    }

    if (details.length > 0 || !username || !isValidRole) {
      throw this.validationError(details);
    }

    const targetRole = roleRaw as Role;
    if (!canManageRole(actor.role, targetRole)) {
      throw new ForbiddenException({
        error: {
          code: 'FORBIDDEN',
          message: 'Seu perfil não tem permissão para criar usuários com este papel.',
          details: [],
        },
      });
    }

    const newProfessionalId = randomUUID();
    let targetClinicId: string | null = null;
    if (targetRole === Role.USER) {
      if (body.clinicId !== undefined && body.clinicId !== null && body.clinicId !== '') {
        throw this.validationError([
          { field: 'clinicId', message: 'Uma conta USER cria sua própria clínica independente.' },
        ]);
      }
      targetClinicId = newProfessionalId;
    } else if (targetRole === Role.ADMIN) {
      if (body.clinicId !== undefined && body.clinicId !== null && body.clinicId !== '') {
        throw this.validationError([
          { field: 'clinicId', message: 'Contas ADMIN não pertencem a uma clínica.' },
        ]);
      }
      targetClinicId = null;
    } else if (targetRole === Role.PARTNER) {
      if (actor.role === Role.USER) {
        targetClinicId = requireClinicId(actor);
      } else {
        const rawClinicId = typeof body.clinicId === 'string' ? body.clinicId.trim() : '';
        if (!hasUuidFormat(rawClinicId)) {
          throw this.validationError([
            { field: 'clinicId', message: 'Selecione a clínica responsável pelo parceiro.' },
          ]);
        }
        const clinicOwner = await this.prisma.professional.findFirst({
          where: { id: rawClinicId, role: Role.USER },
          select: { id: true },
        });
        if (!clinicOwner) {
          throw this.validationError([
            { field: 'clinicId', message: 'Clínica responsável não encontrada.' },
          ]);
        }
        targetClinicId = clinicOwner.id;
      }
    }

    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const professional = await tx.professional.create({
          data: {
            id: newProfessionalId,
            name,
            role: targetRole,
            clinicId: targetClinicId,
          },
        });
        return tx.account.create({
          data: {
            username,
            email,
            passwordHash,
            professionalId: professional.id,
          },
          include: accountWithClinicInclude,
        });
      });

      return this.serialize(created);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({
          error: {
            code: 'CONFLICT',
            message: 'Nome de usuário ou e-mail já está em uso.',
            details: [],
          },
        });
      }
      throw error;
    }
  }

  async updateStatus(
    actor: AuthenticatedRequest['user'],
    accountId: string,
    input: unknown,
  ): Promise<SerializedManagedUser> {
    if (!hasUuidFormat(accountId)) {
      throw this.notFound();
    }

    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw this.validationError([{ field: 'active', message: 'Informe o estado booleano active.' }]);
    }

    const body = input as Record<string, unknown>;
    if (typeof body.active !== 'boolean' || Object.keys(body).some((key) => key !== 'active')) {
      throw this.validationError([{ field: 'active', message: 'Informe o estado booleano active.' }]);
    }

    const target = await this.prisma.account.findUnique({
      where: { id: accountId },
      include: accountWithClinicInclude,
    });
    if (!target) {
      throw this.notFound();
    }

    if (!canManageRole(actor.role, target.professional.role)) {
      throw this.forbidden();
    }

    if (actor.role === Role.USER && target.professional.clinicId !== requireClinicId(actor)) {
      throw this.notFound();
    }

    if (target.id === actor.accountId && !body.active) {
      throw this.validationError([
        { field: 'active', message: 'Você não pode desativar a própria conta.' },
      ]);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const account = await tx.account.update({
        where: { id: target.id },
        data: { active: body.active as boolean },
        include: accountWithClinicInclude,
      });
      if (!body.active) {
        await tx.authSession.deleteMany({ where: { accountId: target.id } });
      }
      return account;
    });

    return this.serialize(updated);
  }

  async update(
    actor: AuthenticatedRequest['user'],
    accountId: string,
    input: unknown,
  ): Promise<SerializedManagedUser> {
    if (!hasUuidFormat(accountId)) {
      throw this.notFound();
    }

    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw this.validationError([]);
    }

    const body = input as Record<string, unknown>;
    const allowedKeys = new Set(['name', 'username', 'password', 'role', 'email', 'clinicId']);
    const keys = Object.keys(body);
    const unknownKeys = keys.filter((key) => !allowedKeys.has(key));
    if (unknownKeys.length > 0) {
      throw this.validationError(
        unknownKeys.map((field) => ({ field, message: 'Campo não permitido.' })),
      );
    }

    if (keys.length === 0) {
      throw this.validationError([
        { field: 'body', message: 'Informe ao menos um campo para atualizar.' },
      ]);
    }

    const target = await this.prisma.account.findUnique({
      where: { id: accountId },
      include: accountWithClinicInclude,
    });
    if (!target) {
      throw this.notFound();
    }

    if (!canManageRole(actor.role, target.professional.role)) {
      throw this.forbidden();
    }

    if (actor.role === Role.USER && target.professional.clinicId !== requireClinicId(actor)) {
      throw this.notFound();
    }

    const details: { field: string; message: string }[] = [];
    const professionalData: Prisma.ProfessionalUpdateInput = {};
    const accountData: Prisma.AccountUpdateInput = {};
    let shouldRevokeSessions = false;

    if ('name' in body) {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (name.length < 2 || name.length > 120) {
        details.push({ field: 'name', message: 'Informe um nome entre 2 e 120 caracteres.' });
      } else {
        professionalData.name = name;
      }
    }

    if ('username' in body) {
      const username = normalizeUsername(body.username);
      if (!username) {
        details.push({
          field: 'username',
          message:
            'Informe um nome de usuário válido (3 a 64 caracteres: letras, números, ".", "_" ou "-").',
        });
      } else {
        accountData.username = username;
      }
    }

    if ('email' in body) {
      if (body.email === null || body.email === '') {
        accountData.email = null;
      } else if (typeof body.email !== 'string') {
        details.push({ field: 'email', message: 'Informe um e-mail válido.' });
      } else {
        const normalizedEmail = body.email.trim().toLowerCase();
        if (normalizedEmail === '') {
          accountData.email = null;
        } else if (normalizedEmail.length > 254 || !EMAIL_PATTERN.test(normalizedEmail)) {
          details.push({ field: 'email', message: 'Informe um e-mail válido.' });
        } else {
          accountData.email = normalizedEmail;
        }
      }
    }

    let nextPassword: string | null = null;
    if ('password' in body) {
      const password = typeof body.password === 'string' ? body.password : '';
      if (
        password.length < MIN_PASSWORD_LENGTH ||
        Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES
      ) {
        details.push({
          field: 'password',
          message: `A senha deve ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`,
        });
      } else {
        nextPassword = password;
      }
    }

    let nextRole: Role | null = null;
    if ('role' in body) {
      const roleRaw = body.role;
      const isValidRole = typeof roleRaw === 'string' && ALL_ROLES.includes(roleRaw as Role);
      if (!isValidRole) {
        details.push({
          field: 'role',
          message: 'Informe um papel válido (ADMIN, USER ou PARTNER).',
        });
      } else {
        nextRole = roleRaw as Role;
      }
    }

    if (details.length > 0) {
      throw this.validationError(details);
    }

    if (nextRole !== null) {
      if (!canManageRole(actor.role, nextRole)) {
        throw new ForbiddenException({
          error: {
            code: 'FORBIDDEN',
            message: 'Seu perfil não tem permissão para atribuir este papel.',
            details: [],
          },
        });
      }
      if (target.id === actor.accountId && nextRole !== target.professional.role) {
        throw this.validationError([
          { field: 'role', message: 'Você não pode alterar o próprio papel de acesso.' },
        ]);
      }
      if (nextRole !== target.professional.role) {
        throw this.validationError([
          {
            field: 'role',
            message: 'Não é permitido alterar o papel de acesso após a criação da conta.',
          },
        ]);
      }
    }

    if (nextPassword !== null) {
      accountData.passwordHash = await argon2.hash(nextPassword, { type: argon2.argon2id });
      if (target.id !== actor.accountId) {
        shouldRevokeSessions = true;
      }
    }

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        if (Object.keys(professionalData).length > 0) {
          await tx.professional.update({
            where: { id: target.professionalId },
            data: professionalData,
          });
        }
        const account =
          Object.keys(accountData).length > 0
            ? await tx.account.update({
                where: { id: target.id },
                data: accountData,
                include: accountWithClinicInclude,
              })
            : await tx.account.findUniqueOrThrow({
                where: { id: target.id },
                include: accountWithClinicInclude,
              });
        if (shouldRevokeSessions) {
          await tx.authSession.deleteMany({ where: { accountId: target.id } });
        }
        return account;
      });

      return this.serialize(updated);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({
          error: {
            code: 'CONFLICT',
            message: 'Nome de usuário ou e-mail já está em uso.',
            details: [],
          },
        });
      }
      throw error;
    }
  }

  private serialize(
    account: Prisma.AccountGetPayload<{ include: typeof accountWithClinicInclude }>,
  ): SerializedManagedUser {
    return {
      id: account.id,
      professionalId: account.professional.id,
      clinicId: account.professional.clinicId,
      clinicName: account.professional.clinic?.name ?? null,
      name: account.professional.name,
      username: account.username,
      email: account.email,
      role: account.professional.role,
      active: account.active,
    };
  }

  private validationError(details: { field: string; message: string }[]) {
    return new BadRequestException({
      error: { code: 'VALIDATION_ERROR', message: 'Dados inválidos.', details },
    });
  }

  private forbidden() {
    return new ForbiddenException({
      error: { code: 'FORBIDDEN', message: 'Acesso negado.', details: [] },
    });
  }

  private notFound() {
    return new NotFoundException({
      error: { code: 'NOT_FOUND', message: 'Usuário não encontrado.', details: [] },
    });
  }
}
