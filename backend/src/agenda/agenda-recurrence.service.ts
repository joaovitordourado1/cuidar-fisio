import { Injectable } from '@nestjs/common';
import { Role as Role, Session as Appointment, SessionStatus as StateAppointment } from '@prisma/client';
import { requireClinicId } from '../access/roles.policy';
import { PrismaService } from '../prisma/prisma.service';
import { AgendaConflictsService } from './agenda-conflicts.service';
import { AgendaRulesService } from './agenda-rules.service';
import { SerializedSeriesResult, SerializedSession, CurrentUser } from './agenda.types';
import {
  FieldDetail,
  SeriesEditScope,
  shiftOccurrenceInTimeZone,
  validationError,
  generateWeeklyIntervals,
  areValidRepeatMonths,
} from './agenda.validation';

@Injectable()
export class AgendaRecurrenceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rules: AgendaRulesService,
    private readonly conflicts: AgendaConflictsService,
  ) {}

  async createSeriesRecurring(user: CurrentUser, input: unknown): Promise<SerializedSeriesResult> {
    if (user.role !== Role.ADMIN && user.role !== Role.USER) {
      throw this.rules.accessDenied();
    }
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw validationError('Dados inválidos.');
    }
    const body = input as Record<string, unknown>;
    const repeatMonths = body.repeatMonths;
    const initialDetails: FieldDetail[] = [];

    if (!areValidRepeatMonths(repeatMonths)) {
      initialDetails.push({
        field: 'repeatMonths',
        message: 'A repetição semanal deve ser de 1, 2 ou 3 meses.',
      });
    }

    const validated = this.rules.validateCreationData(body, initialDetails);
    const validMonths = repeatMonths as 1 | 2 | 3;

    const clinicId = requireClinicId(user);
    await this.rules.validateReferences(clinicId, validated.patientId, validated.professionalId, validated.packageId);

    const intervals = generateWeeklyIntervals(
      validated.startsAt,
      validated.endsAt,
      validated.timeZone,
      validMonths,
    );
    const durationMinutes = Math.round(
      (validated.endsAt.getTime() - validated.startsAt.getTime()) / 60000,
    );

    await this.conflicts.checkConflicts(validated.professionalId, validated.patientId, intervals);

    const now = new Date();
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const series = await tx.sessionSeries.create({
          data: {
            patientId: validated.patientId,
            professionalId: validated.professionalId,
            packageId: validated.packageId,
            repeatMonths: validMonths,
            durationMinutes: durationMinutes,
            timeZone: validated.timeZone,
            serviceLocation: validated.serviceLocation,
          },
        });

        const appointments: Appointment[] = [];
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
              serviceLocation: validated.serviceLocation,
              status: StateAppointment.CONFIRMED,
              statusUpdatedAt: now,
              statusUpdatedById: user.professionalId,
            },
          });
          await tx.sessionStatusChange.create({
            data: {
              sessionId: item.id,
              previousStatus: null,
              newStatus: StateAppointment.CONFIRMED,
              changedById: user.professionalId,
              changedAt: now,
            },
          });
          appointments.push(item);
        }

        return { series: series, sessions: appointments };
      });

      return {
        seriesId: created.series.id,
        repeatMonths: created.series.repeatMonths,
        items: created.sessions.map((session) => this.rules.serializeAppointment(session)),
      };
    } catch (error) {
      if (this.conflicts.isConflictConstraintError(error)) {
        await this.conflicts.checkConflicts(validated.professionalId, validated.patientId, intervals);
      }
      throw this.rules.handleErrorPersistence(error);
    }
  }

  async rescheduleOccurrencesFromSeries(
    anchor: Appointment,
    scope: Exclude<SeriesEditScope, 'SINGLE'>,
    newAnchorStart: Date,
    newAnchorEnd: Date,
    effectiveTimeZone: string,
    targetProfessionalId: string,
  ): Promise<SerializedSession & { updatedItems: SerializedSession[] }> {
    const now = new Date();
    const seriesAppointments = await this.prisma.session.findMany({
      where: { seriesId: anchor.seriesId! },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });

    this.validateCurrentAnchor(anchor, seriesAppointments);

    const editableAppointments = seriesAppointments.filter((appointment) => {
      if (appointment.status !== StateAppointment.CONFIRMED) {
        return false;
      }
      if (appointment.id === anchor.id) {
        return true;
      }
      if (scope === 'THIS_AND_FUTURE') {
        return appointment.startsAt >= anchor.startsAt;
      }
      const initialLimit = anchor.startsAt < now ? anchor.startsAt : now;
      return appointment.startsAt >= initialLimit;
    });

    if (editableAppointments.length === 0) {
      throw validationError(
        'Atendimentos históricos ou encerrados não podem ser reescritos em série.',
        [{ field: 'scope', message: 'Nenhuma ocorrência editável encontrada no alcance selecionado.' }],
      );
    }

    const plannedChanges = editableAppointments.map((appointment) => {
      const shifted = shiftOccurrenceInTimeZone(
        appointment.startsAt,
        anchor.startsAt,
        newAnchorStart,
        newAnchorEnd,
        effectiveTimeZone,
      );
      return {
        id: appointment.id,
        startsAt: shifted.startsAt,
        endsAt: shifted.endsAt,
        startPrevious: appointment.startsAt,
        endPrevious: appointment.endsAt,
        professionalPrevious: appointment.professionalId,
      };
    });

    const editableIds = plannedChanges.map((change) => change.id);
    await this.conflicts.checkConflicts(
      targetProfessionalId,
      anchor.patientId,
      plannedChanges.map((change) => ({ startsAt: change.startsAt, endsAt: change.endsAt })),
      editableIds,
    );

    const newDurationMinutes = Math.round(
      (newAnchorEnd.getTime() - newAnchorStart.getTime()) / 60000,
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

        const differenceMs = newAnchorStart.getTime() - anchor.startsAt.getTime();
        const sortedChanges =
          differenceMs >= 0 ? [...plannedChanges].reverse() : [...plannedChanges];

        // Se qualquer ocorrência mudou desde a leitura, a transação reverte a série inteira.
        for (const item of sortedChanges) {
          const result = await tx.session.updateMany({
            where: {
              id: item.id, status: StateAppointment.CONFIRMED, startsAt: item.startPrevious,
              endsAt: item.endPrevious, professionalId: item.professionalPrevious
            },
            data: {
              startsAt: item.startsAt,
              endsAt: item.endsAt,
              timeZone: effectiveTimeZone,
              professionalId: targetProfessionalId,
            },
          });
          if (result.count !== 1) throw this.rules.conflictUpdate();
        }

        return tx.session.findMany({
          where: { id: { in: editableIds } },
          orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
        });
      });

      const serializedList = updatedList.map((session) => this.rules.serializeAppointment(session));
      const serializedAnchor =
        serializedList.find((session) => session.id === anchor.id) || serializedList[0];

      return {
        ...serializedAnchor,
        updatedItems: serializedList,
      };
    } catch (error) {
      if (this.conflicts.isConflictConstraintError(error)) {
        await this.conflicts.checkConflicts(
          targetProfessionalId,
          anchor.patientId,
          plannedChanges.map((change) => ({ startsAt: change.startsAt, endsAt: change.endsAt })),
          editableIds,
        );
      }
      throw this.rules.handleErrorPersistence(error);
    }
  }

  async cancelOccurrencesFromSeries(
    user: CurrentUser,
    anchor: Appointment,
    scope: Exclude<SeriesEditScope, 'SINGLE'>,
  ): Promise<SerializedSession & { updatedItems: SerializedSession[] }> {
    const now = new Date();
    const seriesAppointments = await this.prisma.session.findMany({
      where: { seriesId: anchor.seriesId! },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });

    this.validateCurrentAnchor(anchor, seriesAppointments);

    const cancellable = seriesAppointments.filter((appointment) => {
      if (appointment.status !== StateAppointment.CONFIRMED) return false;
      if (appointment.id === anchor.id) return true;
      if (scope === 'THIS_AND_FUTURE') {
        return appointment.startsAt >= anchor.startsAt;
      }
      const initialLimit = anchor.startsAt < now ? anchor.startsAt : now;
      return appointment.startsAt >= initialLimit;
    });

    const targetIds = cancellable.map((session) => session.id);
    if (targetIds.length > 0) {
      try {
        await this.prisma.$transaction(async (tx) => {
          for (const session of cancellable) {
            const result = await tx.session.updateMany({
              where: {
                id: session.id, status: StateAppointment.CONFIRMED, startsAt: session.startsAt,
                endsAt: session.endsAt, professionalId: session.professionalId,
              },
              data: { status: StateAppointment.CANCELLED, statusUpdatedAt: now, statusUpdatedById: user.professionalId },
            });
            if (result.count !== 1) throw this.rules.conflictUpdate();
          }
          await tx.sessionStatusChange.createMany({
            data: cancellable.map((session) => ({
              sessionId: session.id,
              previousStatus: session.status,
              newStatus: StateAppointment.CANCELLED,
              changedById: user.professionalId,
              changedAt: now,
            })),
          });
        });
      } catch (error) {
        throw this.rules.handleErrorPersistence(error);
      }
    }

    const updatedAppointments = await this.prisma.session.findMany({
      where: { id: { in: targetIds.length > 0 ? targetIds : [anchor.id] } },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });

    const serializedList = updatedAppointments.map((session) => this.rules.serializeAppointment(session));
    const serializedAnchor =
      serializedList.find((session) => session.id === anchor.id) || serializedList[0];

    return {
      ...serializedAnchor,
      updatedItems: serializedList,
    };
  }

  private validateCurrentAnchor(anchor: Appointment, sessions: Appointment[]) {
    const current = sessions.find((session) => session.id === anchor.id);
    if (!current || current.status !== StateAppointment.CONFIRMED || current.professionalId !== anchor.professionalId ||
      current.startsAt.getTime() !== anchor.startsAt.getTime() || current.endsAt.getTime() !== anchor.endsAt.getTime()) {
      throw this.rules.conflictUpdate();
    }
  }
}
