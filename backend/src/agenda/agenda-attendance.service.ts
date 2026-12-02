import { Injectable } from '@nestjs/common';
import { Role as Role, SessionStatus as StateAppointment } from '@prisma/client';
import { PackagesService } from '../packages/packages.service';
import { PrismaService } from '../prisma/prisma.service';
import { AgendaRecurrenceService } from './agenda-recurrence.service';
import { AgendaRulesService } from './agenda-rules.service';
import { SerializedStatusChange, SerializedSession, CurrentUser } from './agenda.types';
import {
  validationError,
  parseSeriesScope,
  isValidUuid,
} from './agenda.validation';

@Injectable()
export class AgendaAttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rules: AgendaRulesService,
    private readonly recurrences: AgendaRecurrenceService,
    private readonly packages: PackagesService,
  ) {}

  async listHistoryStatus(user: CurrentUser, appointmentId: string): Promise<{ items: SerializedStatusChange[] }> {
    if (!isValidUuid(appointmentId)) {
      throw validationError('Dados inválidos.', [{ field: 'sessionId', message: 'Identificador de sessão inválido.' }]);
    }
    const existing = await this.rules.findAppointmentAuthorized(user, appointmentId);
    const changes = await this.prisma.sessionStatusChange.findMany({
      where: { sessionId: existing.id },
      include: { changedBy: { select: { id: true, name: true, role: true } } },
      orderBy: [{ changedAt: 'asc' }, { id: 'asc' }],
    });

    return {
      items: changes.map((change) => ({
        id: change.id,
        sessionId: change.sessionId,
        previousStatus: change.previousStatus,
        newStatus: change.newStatus,
        changedById: change.changedById,
        changedBy: change.changedBy,
        changedAt: change.changedAt.toISOString(),
      })),
    };
  }

  async changeStatus(
    user: CurrentUser,
    appointmentId: string,
    input: unknown,
  ): Promise<SerializedSession | (SerializedSession & { updatedItems: SerializedSession[] })> {
    if (!isValidUuid(appointmentId)) {
      throw validationError('Dados inválidos.', [{ field: 'sessionId', message: 'Identificador de sessão inválido.' }]);
    }
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw validationError('Dados inválidos.', [{ field: 'status', message: 'Status inválido.' }]);
    }
    const { status, scope: scopeRaw, correction: correctionRaw } = input as Record<string, unknown>;
    const validStatuses = Object.values(StateAppointment) as string[];
    if (typeof status !== 'string' || !validStatuses.includes(status)) {
      throw validationError('Dados inválidos.', [{ field: 'status', message: 'Status de sessão inválido.' }]);
    }
    if (correctionRaw !== undefined && typeof correctionRaw !== 'boolean') {
      throw validationError('Dados inválidos.', [{ field: 'correction', message: 'O indicador de correção deve ser booleano.' }]);
    }

    const scope = parseSeriesScope(scopeRaw);
    if (!scope) {
      throw validationError('Dados inválidos.', [
        { field: 'scope', message: 'Alcance inválido. Use SINGLE, THIS_AND_FUTURE ou ALL.' },
      ]);
    }

    const existing = await this.rules.findAppointmentAuthorized(user, appointmentId);
    const nextStatus = status as StateAppointment;

    // Salvar o mesmo status que já está registrado na sessão é idempotente e não duplica débito nem auditoria
    if (existing.status === nextStatus && correctionRaw === true) {
      return this.rules.serializeAppointment(existing);
    }

    if (existing.status !== StateAppointment.CONFIRMED) {
      const isAdministrativeCorrection = correctionRaw === true && user.role === Role.ADMIN;
      if (!isAdministrativeCorrection) {
        throw validationError('Atendimento já encerrado (Realizado, Faltou ou Desmarcado) não pode ter o status alterado.', [
          { field: 'status', message: 'Sessões com status Realizado, Faltou ou Desmarcado não podem mais ser alteradas.' },
        ]);
      }
      if (scope !== 'SINGLE') {
        throw validationError('Dados inválidos.', [
          { field: 'scope', message: 'A correção de status deve ser aplicada individualmente (SINGLE).' },
        ]);
      }
    }

    if (scope !== 'SINGLE' && existing.seriesId) {
      if (user.role !== Role.ADMIN) {
        throw this.rules.accessDenied();
      }
      if (nextStatus !== StateAppointment.CANCELLED) {
        throw validationError('Dados inválidos.', [
          { field: 'status', message: 'Alteração de status em série é permitida apenas para cancelamento (CANCELLED).' },
        ]);
      }
      return this.recurrences.cancelOccurrencesFromSeries(user, existing, scope);
    }

    if (existing.status === nextStatus) {
      return this.rules.serializeAppointment(existing);
    }

    const now = new Date();
    const requiresFinishedSession = nextStatus === StateAppointment.COMPLETED || nextStatus === StateAppointment.MISSED;
    if (requiresFinishedSession && existing.endsAt > now) {
      throw validationError('O atendimento ainda não terminou.', [
        { field: 'status', message: 'Presença ou falta só pode ser registrada após o fim previsto.' },
      ]);
    }
    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        // Confere o status atual e a profissional na gravação, evitando duas transições a partir do mesmo estado.
        const result = await tx.session.updateMany({
          where: { id: existing.id, status: existing.status, professionalId: existing.professionalId,
            ...(requiresFinishedSession ? { endsAt: { lte: now } } : {}) },
          data: { status: nextStatus, statusUpdatedAt: now, statusUpdatedById: user.professionalId },
        });
        if (result.count !== 1) throw this.rules.conflictUpdate();
        await tx.sessionStatusChange.create({
          data: {
            sessionId: existing.id, previousStatus: existing.status, newStatus: nextStatus,
            changedById: user.professionalId, changedAt: now
          },
        });
        await this.packages.syncConsumptionInTransaction(
          tx,
          existing,
          nextStatus,
          user.professionalId,
          now,
        );
        return tx.session.findUniqueOrThrow({ where: { id: existing.id } });
      });
      return this.rules.serializeAppointment(updated);
    } catch (error) {
      throw this.rules.handleErrorPersistence(error);
    }
  }

  async cancelAppointment(user: CurrentUser, appointmentId: string, rawBody?: unknown) {
    const scope =
      rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody)
        ? (rawBody as Record<string, unknown>).scope
        : undefined;
    return this.changeStatus(user, appointmentId, { status: StateAppointment.CANCELLED, scope: scope });
  }
}
