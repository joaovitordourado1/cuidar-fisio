import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Role, Session, SessionStatus } from '@prisma/client';
import { AuthenticatedRequest } from '../access/access.types';
import { PrismaService } from '../prisma/prisma.service';
import {
  buildWeeklySeriesIntervals,
  FieldDetail,
  isValidRepeatMonths,
  isValidTimeZone,
  isValidUuid,
  parseRfc3339Instant,
  parseSeriesScope,
  parseSessionsQuery,
  SeriesEditScope,
  shiftOccurrenceInTimeZone,
  validationError,
} from './agenda.validation';

type CurrentUser = AuthenticatedRequest['user'];

export interface SerializedSession {
  id: string;
  patientId: string;
  professionalId: string;
  packageId: string | null;
  seriesId: string | null;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  status: SessionStatus;
  statusUpdatedAt: string | null;
  statusUpdatedById: string | null;
}

export interface SerializedStatusChange {
  id: string;
  sessionId: string;
  previousStatus: SessionStatus | null;
  newStatus: SessionStatus;
  changedById: string;
  changedBy: { id: string; name: string; role: Role };
  changedAt: string;
}

export interface SerializedSeriesResult {
  seriesId: string;
  repeatMonths: number;
  items: SerializedSession[];
}

export interface ConflictOccurrenceDetail {
  field: string;
  message: string;
  startsAt: string;
  endsAt: string;
  conflictingSessionId: string;
}

@Injectable()
export class AgendaService {
  constructor(private readonly prisma: PrismaService) {}

  async listSessions(user: CurrentUser, rawQuery: unknown) {
    const query = rawQuery && typeof rawQuery === 'object' && !Array.isArray(rawQuery)
      ? (rawQuery as Record<string, unknown>)
      : {};
    const { from, to, professionalId, patientId, seriesId, status } = parseSessionsQuery(query);

    if (user.role === Role.PARTNER && professionalId && professionalId !== user.professionalId) {
      throw this.forbidden();
    }

    const effectiveProfessionalId = user.role === Role.PARTNER ? user.professionalId : professionalId;

    const sessions = await this.prisma.session.findMany({
      where: {
        ...(effectiveProfessionalId ? { professionalId: effectiveProfessionalId } : {}),
        ...(patientId ? { patientId } : {}),
        ...(seriesId ? { seriesId } : {}),
        ...(status ? { status: status as SessionStatus } : {}),
        startsAt: { lt: to },
        endsAt: { gt: from },
      },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });

    return { items: sessions.map((s) => this.serialize(s)) };
  }

  async listStatusChanges(user: CurrentUser, sessionId: string): Promise<{ items: SerializedStatusChange[] }> {
    if (!isValidUuid(sessionId)) {
      throw validationError('Dados inválidos.', [{ field: 'sessionId', message: 'Identificador de sessão inválido.' }]);
    }
    const existing = await this.findAuthorizedSession(user, sessionId);
    const changes = await this.prisma.sessionStatusChange.findMany({
      where: { sessionId: existing.id },
      include: { changedBy: { select: { id: true, name: true, role: true } } },
      orderBy: [{ changedAt: 'asc' }, { id: 'asc' }],
    });

    return {
      items: changes.map((c) => ({
        id: c.id,
        sessionId: c.sessionId,
        previousStatus: c.previousStatus,
        newStatus: c.newStatus,
        changedById: c.changedById,
        changedBy: c.changedBy,
        changedAt: c.changedAt.toISOString(),
      })),
    };
  }

  async createSession(
    user: CurrentUser,
    input: unknown,
  ): Promise<SerializedSession | (SerializedSession & { seriesId: string; items: SerializedSession[] })> {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw validationError('Dados inválidos.');
    }
    const body = input as Record<string, unknown>;

    if (body.repeatMonths !== undefined && body.repeatMonths !== null && body.repeatMonths !== 0) {
      const seriesResult = await this.createRecurringSeries(user, body);
      const first = seriesResult.items[0];
      return {
        ...first,
        seriesId: seriesResult.seriesId,
        items: seriesResult.items,
      };
    }

    const validated = this.validateSessionCreateInput(body);

    if (user.role === Role.PARTNER && validated.professionalId !== user.professionalId) {
      throw this.forbidden();
    }

    await this.ensureReferences(validated.patientId, validated.professionalId, validated.packageId);
    await this.assertNoConflictsForIntervals(validated.professionalId, [
      { startsAt: validated.startsAt, endsAt: validated.endsAt },
    ]);

    const now = new Date();
    try {
      const created = await this.prisma.session.create({
        data: {
          patientId: validated.patientId,
          professionalId: validated.professionalId,
          packageId: validated.packageId,
          startsAt: validated.startsAt,
          endsAt: validated.endsAt,
          timeZone: validated.timeZone,
          status: SessionStatus.CONFIRMED,
          statusUpdatedAt: now,
          statusUpdatedById: user.professionalId,
          statusChanges: {
            create: {
              previousStatus: null,
              newStatus: SessionStatus.CONFIRMED,
              changedById: user.professionalId,
              changedAt: now,
            },
          },
        },
      });
      return this.serialize(created);
    } catch (error) {
      throw this.mapPersistenceError(error);
    }
  }

  async createRecurringSeries(user: CurrentUser, input: unknown): Promise<SerializedSeriesResult> {
    if (user.role !== Role.ADMIN) {
      throw this.forbidden();
    }
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw validationError('Dados inválidos.');
    }
    const body = input as Record<string, unknown>;
    const repeatMonths = body.repeatMonths;
    const baseDetails: FieldDetail[] = [];

    if (!isValidRepeatMonths(repeatMonths)) {
      baseDetails.push({
        field: 'repeatMonths',
        message: 'A repetição semanal deve ser de 1, 2 ou 3 meses.',
      });
    }

    const validated = this.validateSessionCreateInput(body, baseDetails);
    const validMonths = repeatMonths as 1 | 2 | 3;

    await this.ensureReferences(validated.patientId, validated.professionalId, validated.packageId);

    const intervals = buildWeeklySeriesIntervals(
      validated.startsAt,
      validated.endsAt,
      validated.timeZone,
      validMonths,
    );
    const durationMinutes = Math.round(
      (validated.endsAt.getTime() - validated.startsAt.getTime()) / 60000,
    );

    await this.assertNoConflictsForIntervals(validated.professionalId, intervals);

    const now = new Date();
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const series = await tx.sessionSeries.create({
          data: {
            patientId: validated.patientId,
            professionalId: validated.professionalId,
            packageId: validated.packageId,
            repeatMonths: validMonths,
            durationMinutes,
            timeZone: validated.timeZone,
          },
        });

        const sessions: Session[] = [];
        for (const interval of intervals) {
          const item = await tx.session.create({
            data: {
              patientId: validated.patientId,
              professionalId: validated.professionalId,
              packageId: validated.packageId,
              seriesId: series.id,
              startsAt: interval.startsAt,
              endsAt: interval.endsAt,
              timeZone: validated.timeZone,
              status: SessionStatus.CONFIRMED,
              statusUpdatedAt: now,
              statusUpdatedById: user.professionalId,
            },
          });
          await tx.sessionStatusChange.create({
            data: {
              sessionId: item.id,
              previousStatus: null,
              newStatus: SessionStatus.CONFIRMED,
              changedById: user.professionalId,
              changedAt: now,
            },
          });
          sessions.push(item);
        }

        return { series, sessions };
      });

      return {
        seriesId: created.series.id,
        repeatMonths: created.series.repeatMonths,
        items: created.sessions.map((s) => this.serialize(s)),
      };
    } catch (error) {
      if (this.isExclusionConstraintError(error)) {
        await this.assertNoConflictsForIntervals(validated.professionalId, intervals);
      }
      throw this.mapPersistenceError(error);
    }
  }

  async rescheduleSession(
    user: CurrentUser,
    sessionId: string,
    input: unknown,
  ): Promise<SerializedSession | (SerializedSession & { updatedItems: SerializedSession[] })> {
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
    if (startsAt && startsAt.getTime() < Date.now()) {
      details.push({ field: 'startsAt', message: 'Não é permitido remarcar para uma data ou horário que já passou.' });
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

    const scope = parseSeriesScope(body.scope);
    if (!scope) {
      details.push({
        field: 'scope',
        message: 'Alcance inválido. Use SINGLE, THIS_AND_FUTURE ou ALL.',
      });
    }

    if (details.length > 0 || !startsAt || !endsAt || !scope) {
      throw validationError('Dados inválidos.', details);
    }

    const existing = await this.findAuthorizedSession(user, sessionId);
    if (existing.status === SessionStatus.COMPLETED) {
      throw validationError('Atendimento já realizado não pode ser remarcado.', [
        { field: 'status', message: 'Sessões com status Realizado não podem ser alteradas.' },
      ]);
    }
    const targetProfessionalId = nextProfessionalId ?? existing.professionalId;
    const effectiveTimeZone = nextTimeZone ?? existing.timeZone;

    if (user.role === Role.PARTNER && targetProfessionalId !== user.professionalId) {
      throw this.forbidden();
    }

    if (scope !== 'SINGLE' && user.role !== Role.ADMIN) {
      throw this.forbidden();
    }

    if (nextProfessionalId && nextProfessionalId !== existing.professionalId) {
      const pro = await this.prisma.professional.findUnique({ where: { id: nextProfessionalId } });
      if (!pro) {
        throw validationError('Dados inválidos.', [{ field: 'professionalId', message: 'Profissional não encontrada.' }]);
      }
    }

    if (scope === 'SINGLE' || !existing.seriesId) {
      if (existing.status !== SessionStatus.CANCELLED) {
        await this.assertNoConflictsForIntervals(
          targetProfessionalId,
          [{ startsAt, endsAt }],
          [existing.id],
        );
      }

      try {
        const updated = await this.prisma.session.update({
          where: { id: existing.id },
          data: {
            startsAt,
            endsAt,
            timeZone: effectiveTimeZone,
            professionalId: targetProfessionalId,
          },
        });
        return this.serialize(updated);
      } catch (error) {
        throw this.mapPersistenceError(error);
      }
    }

    return this.rescheduleSeriesOccurrences(
      existing,
      scope,
      startsAt,
      endsAt,
      effectiveTimeZone,
      targetProfessionalId,
    );
  }

  async updateStatus(
    user: CurrentUser,
    sessionId: string,
    input: unknown,
  ): Promise<SerializedSession | (SerializedSession & { updatedItems: SerializedSession[] })> {
    if (!isValidUuid(sessionId)) {
      throw validationError('Dados inválidos.', [{ field: 'sessionId', message: 'Identificador de sessão inválido.' }]);
    }
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw validationError('Dados inválidos.', [{ field: 'status', message: 'Status inválido.' }]);
    }
    const { status, scope: rawScope } = input as Record<string, unknown>;
    const validStatuses = Object.values(SessionStatus) as string[];
    if (typeof status !== 'string' || !validStatuses.includes(status)) {
      throw validationError('Dados inválidos.', [{ field: 'status', message: 'Status de sessão inválido.' }]);
    }

    const scope = parseSeriesScope(rawScope);
    if (!scope) {
      throw validationError('Dados inválidos.', [
        { field: 'scope', message: 'Alcance inválido. Use SINGLE, THIS_AND_FUTURE ou ALL.' },
      ]);
    }

    const existing = await this.findAuthorizedSession(user, sessionId);
    if (existing.status === SessionStatus.COMPLETED) {
      throw validationError('Atendimento já realizado não pode ter o status alterado ou ser cancelado.', [
        { field: 'status', message: 'Sessões com status Realizado não podem mais ser alteradas.' },
      ]);
    }
    const nextStatus = status as SessionStatus;

    if (scope !== 'SINGLE' && existing.seriesId) {
      if (user.role !== Role.ADMIN) {
        throw this.forbidden();
      }
      if (nextStatus !== SessionStatus.CANCELLED) {
        throw validationError('Dados inválidos.', [
          { field: 'status', message: 'Alteração de status em série é permitida apenas para cancelamento (CANCELLED).' },
        ]);
      }
      return this.cancelSeriesOccurrences(user, existing, scope);
    }

    if (existing.status === SessionStatus.CANCELLED && nextStatus !== SessionStatus.CANCELLED) {
      await this.assertNoConflictsForIntervals(
        existing.professionalId,
        [{ startsAt: existing.startsAt, endsAt: existing.endsAt }],
        [existing.id],
      );
    }

    const now = new Date();
    try {
      const updated = await this.prisma.session.update({
        where: { id: existing.id },
        data: {
          status: nextStatus,
          statusUpdatedAt: now,
          statusUpdatedById: user.professionalId,
          statusChanges: {
            create: {
              previousStatus: existing.status,
              newStatus: nextStatus,
              changedById: user.professionalId,
              changedAt: now,
            },
          },
        },
      });
      return this.serialize(updated);
    } catch (error) {
      throw this.mapPersistenceError(error);
    }
  }

  async cancelSession(user: CurrentUser, sessionId: string, rawBody?: unknown) {
    const scope =
      rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody)
        ? (rawBody as Record<string, unknown>).scope
        : undefined;
    return this.updateStatus(user, sessionId, { status: SessionStatus.CANCELLED, scope });
  }

  private async rescheduleSeriesOccurrences(
    anchor: Session,
    scope: Exclude<SeriesEditScope, 'SINGLE'>,
    newAnchorStartsAt: Date,
    newAnchorEndsAt: Date,
    effectiveTimeZone: string,
    targetProfessionalId: string,
  ): Promise<SerializedSession & { updatedItems: SerializedSession[] }> {
    const now = new Date();
    const seriesSessions = await this.prisma.session.findMany({
      where: { seriesId: anchor.seriesId! },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });

    const mutableSessions = seriesSessions.filter((session) => {
      if (session.status !== SessionStatus.CONFIRMED) {
        return false;
      }
      if (session.id === anchor.id) {
        return true;
      }
      if (scope === 'THIS_AND_FUTURE') {
        return session.startsAt >= anchor.startsAt;
      }
      const minCutoff = anchor.startsAt < now ? anchor.startsAt : now;
      return session.startsAt >= minCutoff;
    });

    if (mutableSessions.length === 0) {
      throw validationError(
        'Atendimentos históricos ou encerrados não podem ser reescritos em série.',
        [{ field: 'scope', message: 'Nenhuma ocorrência editável encontrada no alcance selecionado.' }],
      );
    }

    const plannedUpdates = mutableSessions.map((session) => {
      const shifted = shiftOccurrenceInTimeZone(
        session.startsAt,
        anchor.startsAt,
        newAnchorStartsAt,
        newAnchorEndsAt,
        effectiveTimeZone,
      );
      return {
        id: session.id,
        startsAt: shifted.startsAt,
        endsAt: shifted.endsAt,
      };
    });

    const mutableIds = plannedUpdates.map((u) => u.id);
    await this.assertNoConflictsForIntervals(
      targetProfessionalId,
      plannedUpdates.map((u) => ({ startsAt: u.startsAt, endsAt: u.endsAt })),
      mutableIds,
    );

    const newDurationMinutes = Math.round(
      (newAnchorEndsAt.getTime() - newAnchorStartsAt.getTime()) / 60000,
    );

    try {
      const updatedList = await this.prisma.$transaction(async (tx) => {
        await tx.sessionSeries.update({
          where: { id: anchor.seriesId! },
          data: {
            professionalId: targetProfessionalId,
            timeZone: effectiveTimeZone,
            durationMinutes: newDurationMinutes,
          },
        });

        const deltaMs = newAnchorStartsAt.getTime() - anchor.startsAt.getTime();
        const orderedUpdates =
          deltaMs >= 0 ? [...plannedUpdates].reverse() : [...plannedUpdates];

        for (const item of orderedUpdates) {
          await tx.session.update({
            where: { id: item.id },
            data: {
              startsAt: item.startsAt,
              endsAt: item.endsAt,
              timeZone: effectiveTimeZone,
              professionalId: targetProfessionalId,
            },
          });
        }

        return tx.session.findMany({
          where: { id: { in: mutableIds } },
          orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
        });
      });

      const serializedList = updatedList.map((s) => this.serialize(s));
      const serializedAnchor =
        serializedList.find((s) => s.id === anchor.id) || serializedList[0];

      return {
        ...serializedAnchor,
        updatedItems: serializedList,
      };
    } catch (error) {
      if (this.isExclusionConstraintError(error)) {
        await this.assertNoConflictsForIntervals(
          targetProfessionalId,
          plannedUpdates.map((u) => ({ startsAt: u.startsAt, endsAt: u.endsAt })),
          mutableIds,
        );
      }
      throw this.mapPersistenceError(error);
    }
  }

  private async cancelSeriesOccurrences(
    user: CurrentUser,
    anchor: Session,
    scope: Exclude<SeriesEditScope, 'SINGLE'>,
  ): Promise<SerializedSession & { updatedItems: SerializedSession[] }> {
    const now = new Date();
    const seriesSessions = await this.prisma.session.findMany({
      where: { seriesId: anchor.seriesId! },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });

    const cancellable = seriesSessions.filter((session) => {
      if (session.status !== SessionStatus.CONFIRMED) return false;
      if (session.id === anchor.id) return true;
      if (scope === 'THIS_AND_FUTURE') {
        return session.startsAt >= anchor.startsAt;
      }
      const minCutoff = anchor.startsAt < now ? anchor.startsAt : now;
      return session.startsAt >= minCutoff;
    });

    const targetIds = cancellable.map((s) => s.id);
    if (targetIds.length > 0) {
      await this.prisma.$transaction(async (tx) => {
        await tx.session.updateMany({
          where: { id: { in: targetIds } },
          data: {
            status: SessionStatus.CANCELLED,
            statusUpdatedAt: now,
            statusUpdatedById: user.professionalId,
          },
        });
        await tx.sessionStatusChange.createMany({
          data: cancellable.map((s) => ({
            sessionId: s.id,
            previousStatus: s.status,
            newStatus: SessionStatus.CANCELLED,
            changedById: user.professionalId,
            changedAt: now,
          })),
        });
      });
    }

    const updatedSessions = await this.prisma.session.findMany({
      where: { id: { in: targetIds.length > 0 ? targetIds : [anchor.id] } },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });

    const serializedList = updatedSessions.map((s) => this.serialize(s));
    const serializedAnchor =
      serializedList.find((s) => s.id === anchor.id) || serializedList[0];

    return {
      ...serializedAnchor,
      updatedItems: serializedList,
    };
  }

  private validateSessionCreateInput(
    body: Record<string, unknown>,
    initialDetails: FieldDetail[] = [],
  ) {
    const details: FieldDetail[] = [...initialDetails];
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
    if (startsAt && startsAt.getTime() < Date.now()) {
      details.push({ field: 'startsAt', message: 'Não é permitido agendar em uma data ou horário que já passou.' });
    }
    if (!isValidTimeZone(timeZone)) {
      details.push({ field: 'timeZone', message: 'Fuso horário IANA inválido.' });
    }

    if (
      details.length > 0 ||
      !isValidUuid(patientId) ||
      !isValidUuid(professionalId) ||
      !startsAt ||
      !endsAt ||
      !isValidTimeZone(timeZone)
    ) {
      throw validationError('Dados inválidos.', details);
    }

    return {
      patientId,
      professionalId,
      packageId: (packageId as string | null | undefined) ?? null,
      startsAt,
      endsAt,
      timeZone,
    };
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

  private async assertNoConflictsForIntervals(
    professionalId: string,
    intervals: { startsAt: Date; endsAt: Date }[],
    excludeSessionIds: string[] = [],
  ) {
    if (intervals.length === 0) return;

    const minStart = new Date(Math.min(...intervals.map((i) => i.startsAt.getTime())));
    const maxEnd = new Date(Math.max(...intervals.map((i) => i.endsAt.getTime())));

    const candidates = await this.prisma.session.findMany({
      where: {
        professionalId,
        ...(excludeSessionIds.length > 0 ? { id: { notIn: excludeSessionIds } } : {}),
        status: { not: SessionStatus.CANCELLED },
        startsAt: { lt: maxEnd },
        endsAt: { gt: minStart },
      },
      orderBy: { startsAt: 'asc' },
      select: { id: true, startsAt: true, endsAt: true },
    });

    const conflicts: ConflictOccurrenceDetail[] = [];
    for (let index = 0; index < intervals.length; index++) {
      const target = intervals[index];
      const match = candidates.find(
        (existing) => existing.startsAt < target.endsAt && existing.endsAt > target.startsAt,
      );
      if (match) {
        conflicts.push({
          field: intervals.length > 1 ? `occurrences[${index}]` : 'startsAt',
          message: `Conflito de horário em ${target.startsAt.toISOString()}–${target.endsAt.toISOString()}.`,
          startsAt: target.startsAt.toISOString(),
          endsAt: target.endsAt.toISOString(),
          conflictingSessionId: match.id,
        });
      }
    }

    if (conflicts.length > 0) {
      throw this.scheduleConflict(conflicts);
    }
  }

  private isExclusionConstraintError(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error);
    const pgCode = (error as { meta?: { code?: string } })?.meta?.code;
    return (
      pgCode === '23P01' ||
      message.includes('Session_professionalId_interval_excl') ||
      message.includes('23P01')
    );
  }

  private mapPersistenceError(error: unknown): Error {
    const message = error instanceof Error ? error.message : String(error);
    const code = (error as { code?: string; meta?: { code?: string } })?.code;
    const pgCode = (error as { meta?: { code?: string } })?.meta?.code;

    if (this.isExclusionConstraintError(error) || code === 'P2002') {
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

  private scheduleConflict(details: ConflictOccurrenceDetail[] = []) {
    return new ConflictException({
      error: {
        code: 'SCHEDULE_CONFLICT',
        message:
          details.length > 1
            ? `Conflito de horário em ${details.length} ocorrência(s) da série.`
            : 'Horário indisponível para a profissional.',
        details,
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
      seriesId: session.seriesId ?? null,
      startsAt: session.startsAt.toISOString(),
      endsAt: session.endsAt.toISOString(),
      timeZone: session.timeZone,
      status: session.status,
      statusUpdatedAt: session.statusUpdatedAt ? session.statusUpdatedAt.toISOString() : null,
      statusUpdatedById: session.statusUpdatedById ?? null,
    };
  }
}
