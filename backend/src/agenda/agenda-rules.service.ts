import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Role as Role, Session as Appointment, SessionStatus as StateAppointment, ServiceLocation } from '@prisma/client';
import { requireClinicId } from '../access/roles.policy';
import { PrismaService } from '../prisma/prisma.service';
import { AgendaConflictsService } from './agenda-conflicts.service';
import { SerializedSession, CurrentUser } from './agenda.types';
import {
  FieldDetail,
  validationError,
  isValidTimeZone,
  parseZonedInstant,
  isValidUuid,
} from './agenda.validation';

@Injectable()
export class AgendaRulesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly conflicts: AgendaConflictsService,
  ) {}

  validateCreationData(
    body: Record<string, unknown>,
    initialDetails: FieldDetail[] = [],
  ) {
    const details: FieldDetail[] = [...initialDetails];
    const patientId = body.patientId;
    const professionalId = body.professionalId;
    const packageId = body.packageId;
    const timeZone = body.timeZone;
    const serviceLocation = body.serviceLocation;
    const startsAt = parseZonedInstant(body.startsAt);
    const end = parseZonedInstant(body.endsAt);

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
    if (!end) {
      details.push({ field: 'endsAt', message: 'Informe um instante RFC 3339 válido com fuso horário.' });
    }
    if (startsAt && end && end <= startsAt) {
      details.push({ field: 'endsAt', message: 'Deve ser posterior ao início.' });
    }
    if (startsAt && startsAt.getTime() < Date.now()) {
      details.push({ field: 'startsAt', message: 'Não é permitido agendar em uma data ou horário que já passou.' });
    }
    if (!isValidTimeZone(timeZone)) {
      details.push({ field: 'timeZone', message: 'Fuso horário IANA inválido.' });
    }
    if (serviceLocation !== ServiceLocation.CLINIC && serviceLocation !== ServiceLocation.HOME) {
      details.push({ field: 'serviceLocation', message: 'Informe clínica ou domicílio.' });
    }

    if (
      details.length > 0 ||
      !isValidUuid(patientId) ||
      !isValidUuid(professionalId) ||
      !startsAt ||
      !end ||
      !isValidTimeZone(timeZone)
      || (serviceLocation !== ServiceLocation.CLINIC && serviceLocation !== ServiceLocation.HOME)
    ) {
      throw validationError('Dados inválidos.', details);
    }

    return {
      patientId: patientId,
      professionalId: professionalId,
      packageId: (packageId as string | null | undefined) ?? null,
      startsAt: startsAt,
      endsAt: end,
      timeZone: timeZone,
      serviceLocation,
    };
  }

  async findAppointmentAuthorized(user: CurrentUser, appointmentId: string): Promise<Appointment> {
    const clinicId = requireClinicId(user);
    const appointment = await this.prisma.session.findUnique({
      where: { id: appointmentId },
      include: {
        patient: { select: { clinicId: true } },
        professional: { select: { clinicId: true } },
      },
    });
    if (
      !appointment ||
      appointment.patient.clinicId !== clinicId ||
      appointment.professional.clinicId !== clinicId
    ) {
      throw new NotFoundException({ error: { code: 'NOT_FOUND', message: 'Sessão não encontrada.', details: [] } });
    }
    if (user.role === Role.PARTNER && appointment.professionalId !== user.professionalId) {
      throw this.accessDenied();
    }
    return appointment;
  }

  async validateReferences(
    clinicId: string,
    patientId: string,
    professionalId: string,
    packageId: string | null,
  ) {
    const [patient, professional, packageRecord] = await Promise.all([
      this.prisma.patient.findFirst({ where: { id: patientId, clinicId } }),
      this.prisma.professional.findFirst({ where: { id: professionalId, clinicId } }),
      packageId ? this.prisma.package.findUnique({ where: { id: packageId } }) : Promise.resolve(null),
    ]);
    const details: FieldDetail[] = [];
    if (!patient) details.push({ field: 'patientId', message: 'Paciente não encontrado.' });
    if (!professional) details.push({ field: 'professionalId', message: 'Profissional não encontrada.' });
    if (packageId && (!packageRecord || packageRecord.patientId !== patientId)) {
      details.push({ field: 'packageId', message: 'Pacote inválido para o paciente informado.' });
    }
    if (details.length > 0) {
      throw validationError('Dados inválidos.', details);
    }
  }

  handleErrorPersistence(error: unknown): Error {
    const message = error instanceof Error ? error.message : String(error);
    const code = (error as { code?: string; meta?: { code?: string } })?.code;
    const postgresCode = (error as { meta?: { code?: string } })?.meta?.code;

    if (code === 'P2034' || postgresCode === '40P01') {
      return this.conflictUpdate();
    }
    if (this.conflicts.isConflictConstraintError(error) || code === 'P2002') {
      return this.conflicts.conflictTime();
    }
    if (postgresCode === '23514' || message.includes('Session_valid_interval_check')) {
      return validationError('Dados inválidos.', [{ field: 'endsAt', message: 'Deve ser posterior ao início.' }]);
    }
    if (code === 'P2003') {
      return validationError('Dados inválidos.');
    }
    return error instanceof Error ? error : new Error('Erro interno.');
  }

  accessDenied() {
    return new ForbiddenException({
      error: {
        code: 'FORBIDDEN',
        message: 'Acesso negado.',
        details: [],
      },
    });
  }

  conflictUpdate() {
    return new ConflictException({
      error: { code: 'CONFLICT', message: 'O atendimento foi alterado por outra operação. Atualize os dados e tente novamente.', details: [] },
    });
  }

  serializeAppointment(appointment: Appointment): SerializedSession {
    return {
      id: appointment.id,
      patientId: appointment.patientId,
      professionalId: appointment.professionalId,
      packageId: appointment.packageId,
      seriesId: appointment.seriesId ?? null,
      startsAt: appointment.startsAt.toISOString(),
      endsAt: appointment.endsAt.toISOString(),
      timeZone: appointment.timeZone,
      serviceLocation: appointment.serviceLocation,
      status: appointment.status,
      statusUpdatedAt: appointment.statusUpdatedAt ? appointment.statusUpdatedAt.toISOString() : null,
      statusUpdatedById: appointment.statusUpdatedById ?? null,
    };
  }
}
