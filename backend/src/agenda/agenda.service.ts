import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role, Session, SessionStatus } from '@prisma/client';
import { AuthenticatedRequest } from '../access/access.types';
import { PrismaService } from '../prisma/prisma.service';
import {
  FieldDetail,
  isValidTimeZone,
  isValidUuid,
  parseRfc3339Instant,
  parseSessionsQuery,
  validationError,
} from './agenda.validation';

type CurrentUser = AuthenticatedRequest['user'];

export interface SerializedSession {
  id: string;
  patientId: string;
  professionalId: string;
  packageId: string | null;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  status: SessionStatus;
}

@Injectable()
export class AgendaService {
  constructor(private readonly prisma: PrismaService) {}

  async listSessions(user: CurrentUser, rawQuery: unknown) {
    const query = rawQuery && typeof rawQuery === 'object' && !Array.isArray(rawQuery)
      ? (rawQuery as Record<string, unknown>)
      : {};
    const { from, to, professionalId, patientId } = parseSessionsQuery(query);

    if (user.role === Role.PARTNER && professionalId && professionalId !== user.professionalId) {
      throw this.forbidden();
    }

    const effectiveProfessionalId = user.role === Role.PARTNER ? user.professionalId : professionalId;

    const sessions = await this.prisma.session.findMany({
      where: {
        ...(effectiveProfessionalId ? { professionalId: effectiveProfessionalId } : {}),
        ...(patientId ? { patientId } : {}),
        startsAt: { lt: to },
        endsAt: { gt: from },
      },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });

    return { items: sessions.map((s) => this.serialize(s)) };
  }

  async createSession(user: CurrentUser, input: unknown): Promise<SerializedSession> {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw validationError('Dados inválidos.');
    }
    const body = input as Record<string, unknown>;
    const details: FieldDetail[] = [];

    const patientId = body.patientId;
    const professionalId = body.professionalId;
    const packageId = body.packageId;
    const timeZone = body.timeZone;
    const startsAt = parseRfc3339Instant(body.startsAt);
    const endsAt = parseRfc3339Instant(body.endsAt);

    if (!isValidUuid(patientId)) {
      details.push({ field: 'patientId', message: 'Identificador de paciente inválido.' });
    }
    if (!isValidUuid(professionalId)) {
      details.push({ field: 'professionalId', message: 'Identificador de profissional inválido.' });
    }
    if (packageId !== undefined && packageId !== null && !isValidUuid(packageId)) {
      details.push({ field: 'packageId', message: 'Identificador de pacote inválido.' });
    }
    if (!startsAt) {
      details.push({ field: 'startsAt', message: 'Informe um instante RFC 3339 válido com fuso horário.' });
    }
    if (!endsAt) {
      details.push({ field: 'endsAt', message: 'Informe um instante RFC 3339 válido com fuso horário.' });
    }
    if (startsAt && endsAt && endsAt <= startsAt) {
      details.push({ field: 'endsAt', message: 'Deve ser posterior ao início.' });
    }
    if (!isValidTimeZone(timeZone)) {
      details.push({ field: 'timeZone', message: 'Fuso horário IANA inválido.' });
    }

    if (details.length > 0 || !isValidUuid(patientId) || !isValidUuid(professionalId) || !startsAt || !endsAt || !isValidTimeZone(timeZone)) {
      throw validationError('Dados inválidos.', details);
    }

    if (user.role === Role.PARTNER && professionalId !== user.professionalId) {
      throw this.forbidden();
    }

    await this.ensureReferences(patientId, professionalId, (packageId as string | null | undefined) ?? null);
    await this.assertNoConflict(professionalId, startsAt, endsAt);

    try {
      const created = await this.prisma.session.create({
        data: {
          patientId,
          professionalId,
          packageId: (packageId as string | null | undefined) ?? null,
          startsAt,
          endsAt,
          timeZone,
          status: SessionStatus.CONFIRMED,
        },
      });
      return this.serialize(created);
    } catch (error) {
      throw this.mapPersistenceError(error);
    }
  }

  async rescheduleSession(user: CurrentUser, sessionId: string, input: unknown): Promise<SerializedSession> {
    if (!isValidUuid(sessionId)) {
      throw validationError('Dados inválidos.', [{ field: 'sessionId', message: 'Identificador de sessão inválido.' }]);
    }
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw validationError('Dados inválidos.');
    }
    const body = input as Record<string, unknown>;
    const details: FieldDetail[] = [];

    const startsAt = parseRfc3339Instant(body.startsAt);
    const endsAt = parseRfc3339Instant(body.endsAt);

    if (!startsAt) {
      details.push({ field: 'startsAt', message: 'Informe um instante RFC 3339 válido com fuso horário.' });
    }
    if (!endsAt) {
      details.push({ field: 'endsAt', message: 'Informe um instante RFC 3339 válido com fuso horário.' });
    }
    if (startsAt && endsAt && endsAt <= startsAt) {
      details.push({ field: 'endsAt', message: 'Deve ser posterior ao início.' });
    }

    let nextTimeZone: string | undefined;
    if (body.timeZone !== undefined) {
      if (!isValidTimeZone(body.timeZone)) {
        details.push({ field: 'timeZone', message: 'Fuso horário IANA inválido.' });
      } else {
        nextTimeZone = body.timeZone;
      }
    }

    let nextProfessionalId: string | undefined;
    if (body.professionalId !== undefined) {
      if (!isValidUuid(body.professionalId)) {
        details.push({ field: 'professionalId', message: 'Identificador de profissional inválido.' });
      } else {
        nextProfessionalId = body.professionalId;
      }
    }

    if (details.length > 0 || !startsAt || !endsAt) {
      throw validationError('Dados inválidos.', details);
    }

    const existing = await this.findAuthorizedSession(user, sessionId);
    const targetProfessionalId = nextProfessionalId ?? existing.professionalId;

    if (user.role === Role.PARTNER && targetProfessionalId !== user.professionalId) {
      throw this.forbidden();
    }

    if (nextProfessionalId && nextProfessionalId !== existing.professionalId) {
      const pro = await this.prisma.professional.findUnique({ where: { id: nextProfessionalId } });
      if (!pro) {
        throw validationError('Dados inválidos.', [{ field: 'professionalId', message: 'Profissional não encontrada.' }]);
      }
    }

    if (existing.status !== SessionStatus.CANCELLED) {
      await this.assertNoConflict(targetProfessionalId, startsAt, endsAt, existing.id);
    }

    try {
      const updated = await this.prisma.session.update({
        where: { id: existing.id },
        data: {
          startsAt,
          endsAt,
          timeZone: nextTimeZone ?? existing.timeZone,
          professionalId: targetProfessionalId,
        },
      });
      return this.serialize(updated);
    } catch (error) {
      throw this.mapPersistenceError(error);
    }
  }

  async updateStatus(user: CurrentUser, sessionId: string, input: unknown): Promise<SerializedSession> {
    if (!isValidUuid(sessionId)) {
      throw validationError('Dados inválidos.', [{ field: 'sessionId', message: 'Identificador de sessão inválido.' }]);
    }
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw validationError('Dados inválidos.', [{ field: 'status', message: 'Status inválido.' }]);
    }
    const { status } = input as Record<string, unknown>;
    const validStatuses = Object.values(SessionStatus) as string[];
    if (typeof status !== 'string' || !validStatuses.includes(status)) {
      throw validationError('Dados inválidos.', [{ field: 'status', message: 'Status de sessão inválido.' }]);
    }

    const existing = await this.findAuthorizedSession(user, sessionId);
    const nextStatus = status as SessionStatus;

    if (existing.status === SessionStatus.CANCELLED && nextStatus !== SessionStatus.CANCELLED) {
      await this.assertNoConflict(existing.professionalId, existing.startsAt, existing.endsAt, existing.id);
    }

    try {
      const updated = await this.prisma.session.update({
        where: { id: existing.id },
        data: { status: nextStatus },
      });
      return this.serialize(updated);
    } catch (error) {
      throw this.mapPersistenceError(error);
    }
  }

  async cancelSession(user: CurrentUser, sessionId: string): Promise<SerializedSession> {
    return this.updateStatus(user, sessionId, { status: SessionStatus.CANCELLED });
  }

  private async findAuthorizedSession(user: CurrentUser, sessionId: string): Promise<Session> {
    const session = await this.prisma.session.findUnique({ where: { id: sessionId } });
    if (!session) {
      throw new NotFoundException({ error: { code: 'NOT_FOUND', message: 'Sessão não encontrada.', details: [] } });
    }
    if (user.role === Role.PARTNER && session.professionalId !== user.professionalId) {
      throw this.forbidden();
    }
    return session;
  }

  private async ensureReferences(patientId: string, professionalId: string, packageId: string | null) {
    const [patient, professional, pkg] = await Promise.all([
      this.prisma.patient.findUnique({ where: { id: patientId } }),
      this.prisma.professional.findUnique({ where: { id: professionalId } }),
      packageId ? this.prisma.package.findUnique({ where: { id: packageId } }) : Promise.resolve(null),
    ]);
    const details: FieldDetail[] = [];
    if (!patient) details.push({ field: 'patientId', message: 'Paciente não encontrado.' });
    if (!professional) details.push({ field: 'professionalId', message: 'Profissional não encontrada.' });
    if (packageId && (!pkg || pkg.patientId !== patientId)) {
      details.push({ field: 'packageId', message: 'Pacote inválido para o paciente informado.' });
    }
    if (details.length > 0) {
      throw validationError('Dados inválidos.', details);
    }
  }

  private async assertNoConflict(professionalId: string, startsAt: Date, endsAt: Date, excludeSessionId?: string) {
    const conflict = await this.prisma.session.findFirst({
      where: {
        professionalId,
        ...(excludeSessionId ? { id: { not: excludeSessionId } } : {}),
        status: { not: SessionStatus.CANCELLED },
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
      },
      select: { id: true },
    });
    if (conflict) {
      throw this.scheduleConflict();
    }
  }

  private mapPersistenceError(error: unknown): Error {
    const message = error instanceof Error ? error.message : String(error);
    const code = (error as { code?: string; meta?: { code?: string } })?.code;
    const pgCode = (error as { meta?: { code?: string } })?.meta?.code;

    if (
      pgCode === '23P01' ||
      message.includes('Session_professionalId_interval_excl') ||
      message.includes('23P01') ||
      code === 'P2002'
    ) {
      return this.scheduleConflict();
    }
    if (pgCode === '23514' || message.includes('Session_valid_interval_check')) {
      return validationError('Dados inválidos.', [{ field: 'endsAt', message: 'Deve ser posterior ao início.' }]);
    }
    if (code === 'P2003') {
      return validationError('Dados inválidos.');
    }
    return error instanceof Error ? error : new Error('Erro interno.');
  }

  private scheduleConflict() {
    return new ConflictException({
      error: {
        code: 'SCHEDULE_CONFLICT',
        message: 'Horário indisponível para a profissional.',
        details: [],
      },
    });
  }

  private forbidden() {
    return new ForbiddenException({
      error: {
        code: 'FORBIDDEN',
        message: 'Acesso negado.',
        details: [],
      },
    });
  }

  private serialize(session: Session): SerializedSession {
    return {
      id: session.id,
      patientId: session.patientId,
      professionalId: session.professionalId,
      packageId: session.packageId,
      startsAt: session.startsAt.toISOString(),
      endsAt: session.endsAt.toISOString(),
      timeZone: session.timeZone,
      status: session.status,
    };
  }
}
