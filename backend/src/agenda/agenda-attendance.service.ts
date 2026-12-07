import { Injectable } from '@nestjs/common';
import { Role as Role, SessionStatus as StateAppointment } from '@prisma/client';
import { requireClinicId } from '../access/roles.policy';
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

  async reassignPackage(user: CurrentUser, appointmentId: string, input: unknown): Promise<SerializedSession> {
    if (!isValidUuid(appointmentId)) throw validationError('Dados inválidos.', [{ field: 'sessionId', message: 'Identificador de sessão inválido.' }]);
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw validationError('Dados inválidos.');
    const body = input as Record<string, unknown>;
    if (!Object.prototype.hasOwnProperty.call(body, 'packageId') || (body.packageId !== null && !isValidUuid(body.packageId))) {
      throw validationError('Dados inválidos.', [{ field: 'packageId', message: 'Selecione um pacote ou informe sessão avulsa.' }]);
    }
    if (body.reason !== undefined && typeof body.reason !== 'string') {
      throw validationError('Dados inválidos.', [{ field: 'reason', message: 'Justificativa inválida.' }]);
    }
    const existing = await this.rules.findAppointmentAuthorized(user, appointmentId);
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (existing.status !== StateAppointment.CONFIRMED) {
      if (user.role !== Role.ADMIN && user.role !== Role.USER) throw this.rules.accessDenied();
      if (!reason) throw validationError('Dados inválidos.', [{ field: 'reason', message: 'Informe a justificativa da correção.' }]);
    }
    const packageId = body.packageId as string | null;
    await this.rules.validateReferences(requireClinicId(user), existing.patientId, existing.professionalId, packageId);
    if (existing.packageId === packageId) return this.rules.serializeAppointment(existing);
    const now = new Date();
    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const result = await tx.session.updateMany({
          where: { id: existing.id, status: existing.status, professionalId: existing.professionalId, packageId: existing.packageId },
          data: { packageId },
        });
        if (result.count !== 1) throw this.rules.conflictUpdate();
        for (const id of [existing.packageId, packageId].filter((id): id is string => Boolean(id)).sort()) {
          await tx.$queryRaw`SELECT id FROM "Package" WHERE id = ${id}::uuid FOR UPDATE`;
        }
        if (packageId && existing.status === StateAppointment.CONFIRMED) {
          const target = await tx.package.findUniqueOrThrow({ where: { id: packageId }, include: { _count: { select: { consumptions: true } } } });
          if (target._count.consumptions >= target.totalSessions) {
            throw validationError('O pacote selecionado já atingiu o limite total de sessões.', [{ field: 'packageId', message: 'Não há saldo de sessões disponível neste pacote.' }]);
          }
        }
        await tx.packageConsumption.deleteMany({ where: { sessionId: existing.id } });
        await this.packages.syncConsumptionInTransaction(tx, { id: existing.id, packageId }, existing.status, user.professionalId, now);
        await tx.sessionPackageChange.create({ data: { sessionId: existing.id, previousPackageId: existing.packageId,
          newPackageId: packageId, reason: reason || null, changedById: user.professionalId, changedAt: now } });
        return tx.session.findUniqueOrThrow({ where: { id: existing.id } });
      });
      return this.rules.serializeAppointment(updated);
    } catch (error) { throw this.rules.handleErrorPersistence(error); }
  }

  async listPackageChanges(user: CurrentUser, appointmentId: string) {
    if (!isValidUuid(appointmentId)) throw validationError('Dados inválidos.', [{ field: 'sessionId', message: 'Identificador de sessão inválido.' }]);
    const existing = await this.rules.findAppointmentAuthorized(user, appointmentId);
    const changes = await this.prisma.sessionPackageChange.findMany({ where: { sessionId: existing.id },
      include: { changedBy: { select: { id: true, name: true, role: true } } }, orderBy: [{ changedAt: 'asc' }, { id: 'asc' }] });
    return { items: changes.map((change) => ({ ...change, changedAt: change.changedAt.toISOString() })) };
  }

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
        reason: change.reason ?? null,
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
    const { status, scope: scopeRaw, correction: correctionRaw, reason: reasonRaw } = input as Record<string, unknown>;
    const validStatuses = Object.values(StateAppointment) as string[];
    if (typeof status !== 'string' || !validStatuses.includes(status)) {
      throw validationError('Dados inválidos.', [{ field: 'status', message: 'Status de sessão inválido.' }]);
    }
    if (correctionRaw !== undefined && typeof correctionRaw !== 'boolean') {
      throw validationError('Dados inválidos.', [{ field: 'correction', message: 'O indicador de correção deve ser booleano.' }]);
    }
    if (reasonRaw !== undefined && reasonRaw !== null && typeof reasonRaw !== 'string') {
      throw validationError('Dados inválidos.', [{ field: 'reason', message: 'Justificativa inválida.' }]);
    }
    const reason = typeof reasonRaw === 'string' ? reasonRaw.trim() : '';
    if (reason.length > 500 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(reason)) {
      throw validationError('Dados inválidos.', [{ field: 'reason', message: 'Informe uma justificativa de até 500 caracteres.' }]);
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
      const isAdministrativeCorrection =
        correctionRaw === true && (user.role === Role.ADMIN || user.role === Role.USER);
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
      if (user.role !== Role.ADMIN && user.role !== Role.USER) {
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
        if (existing.status === StateAppointment.COMPLETED && nextStatus !== StateAppointment.COMPLETED) {
          const linkedEvolutions = await tx.evolution.count({ where: { sessionId: existing.id } });
          if (linkedEvolutions > 0 && reason.length < 3) {
            throw validationError('Justificativa obrigatória para corrigir status de atendimento com evolução registrada.', [
              { field: 'reason', message: 'Informe a justificativa da correção (mínimo 3 caracteres). As evoluções vinculadas serão preservadas.' },
            ]);
          }
        }
        // Confere o status atual e a profissional na gravação, evitando duas transições a partir do mesmo estado.
        const result = await tx.session.updateMany({
          where: { id: existing.id, status: existing.status, professionalId: existing.professionalId, packageId: existing.packageId,
            ...(requiresFinishedSession ? { endsAt: { lte: now } } : {}) },
          data: { status: nextStatus, statusUpdatedAt: now, statusUpdatedById: user.professionalId },
        });
        if (result.count !== 1) throw this.rules.conflictUpdate();
        await tx.sessionStatusChange.create({
          data: {
            sessionId: existing.id, previousStatus: existing.status, newStatus: nextStatus,
            reason: reason || null,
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
