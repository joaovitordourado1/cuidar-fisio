import { Injectable } from '@nestjs/common';
import { Role as Role, SessionStatus as StateAppointment } from '@prisma/client';
import { requireClinicId } from '../access/roles.policy';
import { PrismaService } from '../prisma/prisma.service';
import { AgendaConflictsService } from './agenda-conflicts.service';
import { AgendaRecurrenceService } from './agenda-recurrence.service';
import { AgendaRulesService } from './agenda-rules.service';
import { SerializedSession, CurrentUser } from './agenda.types';
import {
  FieldDetail,
  validationError,
  isValidTimeZone,
  parseSessionsQuery,
  parseSeriesScope,
  parseZonedInstant,
  isValidUuid,
} from './agenda.validation';

@Injectable()
export class AgendaAppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rules: AgendaRulesService,
    private readonly recurrences: AgendaRecurrenceService,
    private readonly conflicts: AgendaConflictsService,
  ) {}

  async listAppointments(user: CurrentUser, rawQuery: unknown) {
    const clinicId = requireClinicId(user);
    const query = rawQuery && typeof rawQuery === 'object' && !Array.isArray(rawQuery)
      ? (rawQuery as Record<string, unknown>)
      : {};
    const { from: startsAt, to: end, professionalId: professionalId, patientId: patientId, seriesId: idSeries, status } = parseSessionsQuery(query);

    if (user.role === Role.PARTNER && professionalId && professionalId !== user.professionalId) {
      throw this.rules.accessDenied();
    }

    const effectiveProfessionalId = user.role === Role.PARTNER ? user.professionalId : professionalId;

    const appointments = await this.prisma.session.findMany({
      where: {
        patient: { clinicId },
        professional: { clinicId },
        ...(effectiveProfessionalId ? { professionalId: effectiveProfessionalId } : {}),
        ...(patientId ? { patientId: patientId } : {}),
        ...(idSeries ? { seriesId: idSeries } : {}),
        ...(status ? { status: status as StateAppointment } : {}),
        startsAt: { lt: end },
        endsAt: { gt: startsAt },
      },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });

    return { items: appointments.map((session) => this.rules.serializeAppointment(session)) };
  }

  async createAppointment(
    user: CurrentUser,
    input: unknown,
  ): Promise<SerializedSession | (SerializedSession & { seriesId: string; items: SerializedSession[] })> {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw validationError('Dados inválidos.');
    }
    const body = input as Record<string, unknown>;

    if (body.repeatMonths !== undefined && body.repeatMonths !== null && body.repeatMonths !== 0) {
      const seriesResult = await this.recurrences.createSeriesRecurring(user, body);
      const first = seriesResult.items[0];
      return {
        ...first,
        seriesId: seriesResult.seriesId,
        items: seriesResult.items,
      };
    }

    const validated = this.rules.validateCreationData(body);

    if (user.role === Role.PARTNER && validated.professionalId !== user.professionalId) {
      throw this.rules.accessDenied();
    }

    const clinicId = requireClinicId(user);
    await this.rules.validateReferences(clinicId, validated.patientId, validated.professionalId, validated.packageId);
    await this.conflicts.checkConflicts(validated.professionalId, validated.patientId, [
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
          serviceLocation: validated.serviceLocation,
          status: StateAppointment.CONFIRMED,
          statusUpdatedAt: now,
          statusUpdatedById: user.professionalId,
          statusChanges: {
            create: {
              previousStatus: null,
              newStatus: StateAppointment.CONFIRMED,
              changedById: user.professionalId,
              changedAt: now,
            },
          },
        },
      });
      return this.rules.serializeAppointment(created);
    } catch (error) {
      throw this.rules.handleErrorPersistence(error);
    }
  }

  async rescheduleAppointment(
    user: CurrentUser,
    appointmentId: string,
    input: unknown,
  ): Promise<SerializedSession | (SerializedSession & { updatedItems: SerializedSession[] })> {
    if (!isValidUuid(appointmentId)) {
      throw validationError('Dados inválidos.', [{ field: 'sessionId', message: 'Identificador de sessão inválido.' }]);
    }
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw validationError('Dados inválidos.');
    }
    const body = input as Record<string, unknown>;
    const details: FieldDetail[] = [];

    const startsAt = parseZonedInstant(body.startsAt);
    const end = parseZonedInstant(body.endsAt);

    if (!startsAt) {
      details.push({ field: 'startsAt', message: 'Informe um instante RFC 3339 válido com fuso horário.' });
    }
    if (!end) {
      details.push({ field: 'endsAt', message: 'Informe um instante RFC 3339 válido com fuso horário.' });
    }
    if (startsAt && end && end <= startsAt) {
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

    if (details.length > 0 || !startsAt || !end || !scope) {
      throw validationError('Dados inválidos.', details);
    }

    const existing = await this.rules.findAppointmentAuthorized(user, appointmentId);
    if (existing.status !== StateAppointment.CONFIRMED) {
      throw validationError('Atendimento já encerrado não pode ser remarcado.', [
        { field: 'status', message: 'Sessões com status Realizado, Faltou ou Desmarcado não podem ser alteradas.' },
      ]);
    }
    const targetProfessionalId = nextProfessionalId ?? existing.professionalId;
    const effectiveTimeZone = nextTimeZone ?? existing.timeZone;

    if (user.role === Role.PARTNER && targetProfessionalId !== user.professionalId) {
      throw this.rules.accessDenied();
    }

    if (scope !== 'SINGLE' && user.role !== Role.ADMIN && user.role !== Role.USER) {
      throw this.rules.accessDenied();
    }

    const clinicId = requireClinicId(user);
    if (nextProfessionalId && nextProfessionalId !== existing.professionalId) {
      const targetProfessional = await this.prisma.professional.findFirst({
        where: { id: nextProfessionalId, clinicId },
      });
      if (!targetProfessional) {
        throw validationError('Dados inválidos.', [{ field: 'professionalId', message: 'Profissional não encontrada.' }]);
      }
    }

    if (scope === 'SINGLE' || !existing.seriesId) {
      await this.conflicts.checkConflicts(
        targetProfessionalId,
        existing.patientId,
        [{ startsAt: startsAt, endsAt: end }],
        [existing.id],
      );

      try {
        const updated = await this.prisma.$transaction(async (tx) => {
          const result = await tx.session.updateMany({
            where: {
              id: existing.id, status: StateAppointment.CONFIRMED, professionalId: existing.professionalId,
              startsAt: existing.startsAt, endsAt: existing.endsAt
            },
            data: { startsAt: startsAt, endsAt: end, timeZone: effectiveTimeZone, professionalId: targetProfessionalId },
          });
          if (result.count !== 1) throw this.rules.conflictUpdate();
          return tx.session.findUniqueOrThrow({ where: { id: existing.id } });
        });
        return this.rules.serializeAppointment(updated);
      } catch (error) {
        throw this.rules.handleErrorPersistence(error);
      }
    }

    return this.recurrences.rescheduleOccurrencesFromSeries(
      existing,
      scope,
      startsAt,
      end,
      effectiveTimeZone,
      targetProfessionalId,
    );
  }
}
