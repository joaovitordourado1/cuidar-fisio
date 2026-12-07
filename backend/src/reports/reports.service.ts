import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  Prisma,
  Role as Role,
  SessionStatus as StateAppointment,
} from '@prisma/client';
import { requireClinicId } from '../access/roles.policy';
import { CurrentUser } from '../agenda/agenda.types';
import { extractLocalTimeParts } from '../agenda/agenda.validation';
import { PrismaService } from '../prisma/prisma.service';
import { hasUuidFormat } from '../validation/fields';
import {
  parseMonthlySummaryQuery,
  parsePatientSessionsQuery,
  parseWeeklySummaryQuery,
  parsePagination,
} from './reports.validation';

export interface SerializedPatientAttendanceItem {
  sessionId: string;
  patientId: string;
  attendanceDate: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  status: 'COMPLETED';
  professional: {
    id: string;
    name: string;
  };
  packageId: string | null;
}

export interface SerializedPatientSessionItem {
  sessionId: string;
  patientId: string;
  sessionDate: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  status: 'CONFIRMED' | 'COMPLETED' | 'MISSED' | 'CANCELLED';
  serviceLocation: 'CLINIC' | 'HOME' | null;
  professional: {
    id: string;
    name: string;
  };
  packageId: string | null;
  consumptionReason: 'COMPLETED_ATTENDANCE' | 'UNNOTIFIED_HEALTH_PLAN_ABSENCE' | null;
}

export interface SerializedPendingEvolutionItem {
  sessionId: string;
  sessionDate: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  serviceLocation: 'CLINIC' | 'HOME' | null;
  patient: { id: string; name: string };
  professional: { id: string; name: string };
}

export interface WeeklyOperationalSummary {
  weekStart: string;
  weekEnd: string;
  timeZone: string;
  scope: {
    role: Role;
    professionalId: string | null;
  };
  totals: {
    completed: number;
    missed: number;
    cancelled: number;
    confirmed: number;
    totalScheduled: number;
  };
  absentPatients: {
    patientId: string;
    patientName: string;
    missedCount: number;
    cancelledCount: number;
  }[];
}

export interface MonthlyOperationalSummary {
  month: string;
  timeZone: string;
  scope: {
    role: Role;
    professionalId: string | null;
  };
  totals: {
    completed: number;
    missed: number;
    cancelled: number;
    confirmed: number;
    totalScheduled: number;
  };
}

function formatSessionLocalDate(instant: Date, timeZone: string): string {
  const parts = extractLocalTimeParts(instant, timeZone);
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

@Injectable()
export class OperationalReportsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * US12: Histórico paginado de presenças do paciente sem janela fixa de 90 dias.
   * Retorna exclusivamente atendimentos realizados (COMPLETED) para emissão de atestados escolares;
   * faltas (MISSED), desmarcações (CANCELLED) e agendamentos futuros (CONFIRMED) ficam fora da lista.
   */
  async listHistoryAttendancePatient(
    patientId: string,
    user: CurrentUser,
    rawQuery: unknown,
  ): Promise<{
    patientId: string;
    patientName: string;
    totalCompleted: number;
    items: SerializedPatientAttendanceItem[];
    page: number;
    limit: number;
    hasMore: boolean;
  }> {
    const clinicId = requireClinicId(user);
    if (!hasUuidFormat(patientId)) {
      throw this.patientNotFound();
    }
    const query =
      rawQuery && typeof rawQuery === 'object' && !Array.isArray(rawQuery)
        ? (rawQuery as Record<string, unknown>)
        : {};
    const { page, limit, fromInstant, toInstant } = parsePagination(query);

    const patient = await this.prisma.patient.findFirst({
      where: {
        id: patientId,
        clinicId,
        ...(user.role === Role.PARTNER
          ? {
              sessions: {
                some: {
                  professionalId: user.professionalId,
                  status: { not: StateAppointment.CANCELLED },
                },
              },
            }
          : {}),
      },
      select: { id: true, name: true },
    });

    if (!patient) {
      throw this.patientNotFound();
    }

    const attendanceFilter: Prisma.SessionWhereInput = {
      patientId: patientId,
      status: StateAppointment.COMPLETED,
      ...(fromInstant || toInstant
        ? {
            startsAt: {
              ...(fromInstant ? { gte: fromInstant } : {}),
              ...(toInstant ? { lt: toInstant } : {}),
            },
          }
        : {}),
    };

    const [totalCompleted, records] = await Promise.all([
      this.prisma.session.count({ where: attendanceFilter }),
      this.prisma.session.findMany({
        where: attendanceFilter,
        include: {
          professional: { select: { id: true, name: true } },
        },
        orderBy: [{ startsAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit + 1,
      }),
    ]);

    const pageItems = records.slice(0, limit).map((session) => ({
      sessionId: session.id,
      patientId: session.patientId,
      attendanceDate: formatSessionLocalDate(session.startsAt, session.timeZone),
      startsAt: session.startsAt.toISOString(),
      endsAt: session.endsAt.toISOString(),
      timeZone: session.timeZone,
      status: 'COMPLETED' as const,
      professional: session.professional,
      packageId: session.packageId,
    }));

    return {
      patientId: patient.id,
      patientName: patient.name,
      totalCompleted,
      items: pageItems,
      page,
      limit,
      hasMore: records.length > limit,
    };
  }

  /**
   * Histórico completo paginado de atendimentos do paciente, independente da janela da agenda.
   * Aceita filtros opcionais por período (fromDate/toDate/date) e status.
   */
  async listPatientSessions(
    patientId: string,
    user: CurrentUser,
    rawQuery: unknown,
  ): Promise<{
    patientId: string;
    patientName: string;
    totalSessions: number;
    items: SerializedPatientSessionItem[];
    page: number;
    limit: number;
    hasMore: boolean;
  }> {
    const clinicId = requireClinicId(user);
    if (!hasUuidFormat(patientId)) {
      throw this.patientNotFound();
    }
    const query =
      rawQuery && typeof rawQuery === 'object' && !Array.isArray(rawQuery)
        ? (rawQuery as Record<string, unknown>)
        : {};
    const { page, limit, fromInstant, toInstant, status } = parsePatientSessionsQuery(query);

    const patient = await this.prisma.patient.findFirst({
      where: {
        id: patientId,
        clinicId,
        ...(user.role === Role.PARTNER
          ? {
              sessions: {
                some: {
                  professionalId: user.professionalId,
                  status: { not: StateAppointment.CANCELLED },
                },
              },
            }
          : {}),
      },
      select: { id: true, name: true },
    });

    if (!patient) {
      throw this.patientNotFound();
    }

    const sessionFilter: Prisma.SessionWhereInput = {
      patientId,
      ...(user.role === Role.PARTNER ? { professionalId: user.professionalId } : {}),
      ...(status ? { status } : {}),
      ...(fromInstant || toInstant
        ? {
            startsAt: {
              ...(fromInstant ? { gte: fromInstant } : {}),
              ...(toInstant ? { lt: toInstant } : {}),
            },
          }
        : {}),
    };

    const [totalSessions, records] = await Promise.all([
      this.prisma.session.count({ where: sessionFilter }),
      this.prisma.session.findMany({
        where: sessionFilter,
        include: {
          professional: { select: { id: true, name: true } },
          consumption: { select: { reason: true } },
        },
        orderBy: [{ startsAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit + 1,
      }),
    ]);

    const pageItems: SerializedPatientSessionItem[] = records.slice(0, limit).map((session) => ({
      sessionId: session.id,
      patientId: session.patientId,
      sessionDate: formatSessionLocalDate(session.startsAt, session.timeZone),
      startsAt: session.startsAt.toISOString(),
      endsAt: session.endsAt.toISOString(),
      timeZone: session.timeZone,
      status: session.status,
      serviceLocation: session.serviceLocation ?? null,
      professional: session.professional,
      packageId: session.packageId,
      consumptionReason: session.consumption?.reason ?? null,
    }));

    return {
      patientId: patient.id,
      patientName: patient.name,
      totalSessions,
      items: pageItems,
      page,
      limit,
      hasMore: records.length > limit,
    };
  }

  /**
   * Lista sessões realizadas (COMPLETED) sem evolução clínica vinculada no escopo da profissional.
   */
  async listPendingEvolutions(
    user: CurrentUser,
    rawQuery: unknown,
  ): Promise<{
    totalPending: number;
    items: SerializedPendingEvolutionItem[];
    page: number;
    limit: number;
    hasMore: boolean;
  }> {
    const query =
      rawQuery && typeof rawQuery === 'object' && !Array.isArray(rawQuery)
        ? (rawQuery as Record<string, unknown>)
        : {};
    const { page, limit, fromInstant, toInstant } = parsePagination(query, [
      'fromDate',
      'toDate',
      'date',
      'timeZone',
      'professionalId',
    ]);
    const requestedProfessionalId =
      typeof query.professionalId === 'string' && query.professionalId !== ''
        ? query.professionalId
        : undefined;
    if (requestedProfessionalId && !hasUuidFormat(requestedProfessionalId)) {
      throw this.patientNotFound();
    }
    if (
      user.role === Role.PARTNER &&
      requestedProfessionalId &&
      requestedProfessionalId !== user.professionalId
    ) {
      throw this.accessDenied();
    }
    const clinicId = requireClinicId(user);
    const effectiveProfessionalId =
      user.role === Role.PARTNER ? user.professionalId : requestedProfessionalId ?? null;

    const where: Prisma.SessionWhereInput = {
      status: StateAppointment.COMPLETED,
      evolutions: { none: {} },
      patient: { clinicId },
      professional: { clinicId },
      ...(effectiveProfessionalId ? { professionalId: effectiveProfessionalId } : {}),
      ...(fromInstant || toInstant
        ? {
            startsAt: {
              ...(fromInstant ? { gte: fromInstant } : {}),
              ...(toInstant ? { lt: toInstant } : {}),
            },
          }
        : {}),
    };

    const [totalPending, records] = await Promise.all([
      this.prisma.session.count({ where }),
      this.prisma.session.findMany({
        where,
        include: {
          patient: { select: { id: true, name: true } },
          professional: { select: { id: true, name: true } },
        },
        orderBy: [{ startsAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit + 1,
      }),
    ]);

    return {
      totalPending,
      items: records.slice(0, limit).map((session) => ({
        sessionId: session.id,
        sessionDate: formatSessionLocalDate(session.startsAt, session.timeZone),
        startsAt: session.startsAt.toISOString(),
        endsAt: session.endsAt.toISOString(),
        timeZone: session.timeZone,
        serviceLocation: session.serviceLocation ?? null,
        patient: session.patient,
        professional: session.professional,
      })),
      page,
      limit,
      hasMore: records.length > limit,
    };
  }

  /**
   * US26 e US23: Resumo semanal separando realizados (COMPLETED), faltas (MISSED) e desmarcações (CANCELLED).
   * A parceira consulta apenas os próprios totais operacionais, sem valores financeiros.
   */
  async getSummaryWeekly(
    user: CurrentUser,
    rawQuery: unknown,
  ): Promise<WeeklyOperationalSummary> {
    const query =
      rawQuery && typeof rawQuery === 'object' && !Array.isArray(rawQuery)
        ? (rawQuery as Record<string, unknown>)
        : {};
    const { weekStart, weekEnd, from, to, timeZone, professionalId } =
      parseWeeklySummaryQuery(query);

    if (
      user.role === Role.PARTNER &&
      professionalId &&
      professionalId !== user.professionalId
    ) {
      throw this.accessDenied();
    }

    const clinicId = requireClinicId(user);
    const effectiveProfessionalId =
      user.role === Role.PARTNER ? user.professionalId : professionalId ?? null;

    const weekSessions = await this.prisma.session.findMany({
      where: {
        patient: { clinicId },
        professional: { clinicId },
        ...(effectiveProfessionalId ? { professionalId: effectiveProfessionalId } : {}),
        startsAt: { lt: to },
        endsAt: { gt: from },
      },
      include: {
        patient: { select: { id: true, name: true } },
      },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });

    const completed = weekSessions.filter(
      (s) => s.status === StateAppointment.COMPLETED,
    ).length;
    const missed = weekSessions.filter(
      (s) => s.status === StateAppointment.MISSED,
    ).length;
    const cancelled = weekSessions.filter(
      (s) => s.status === StateAppointment.CANCELLED,
    ).length;
    const confirmed = weekSessions.filter(
      (s) => s.status === StateAppointment.CONFIRMED,
    ).length;

    const absenceMap = new Map<
      string,
      { patientId: string; patientName: string; missedCount: number; cancelledCount: number }
    >();

    for (const session of weekSessions) {
      if (
        session.status !== StateAppointment.MISSED &&
        session.status !== StateAppointment.CANCELLED
      ) {
        continue;
      }
      const currentEntry = absenceMap.get(session.patientId) || {
        patientId: session.patientId,
        patientName: session.patient.name,
        missedCount: 0,
        cancelledCount: 0,
      };
      if (session.status === StateAppointment.MISSED) {
        currentEntry.missedCount += 1;
      } else {
        currentEntry.cancelledCount += 1;
      }
      absenceMap.set(session.patientId, currentEntry);
    }

    const absentPatients = Array.from(absenceMap.values()).sort((a, b) => {
      if (b.missedCount !== a.missedCount) return b.missedCount - a.missedCount;
      if (b.cancelledCount !== a.cancelledCount) return b.cancelledCount - a.cancelledCount;
      return a.patientName.localeCompare(b.patientName);
    });

    return {
      weekStart,
      weekEnd,
      timeZone,
      scope: {
        role: user.role,
        professionalId: effectiveProfessionalId,
      },
      totals: {
        completed,
        missed,
        cancelled,
        confirmed,
        totalScheduled: weekSessions.length,
      },
      absentPatients,
    };
  }

  /**
   * US23: Total mensal de atendimentos da profissional parceira (ou da clínica para a administradora),
   * retornando estritamente contagens físicas sem qualquer valor financeiro.
   */
  async getSummaryMonthly(
    user: CurrentUser,
    rawQuery: unknown,
  ): Promise<MonthlyOperationalSummary> {
    const query =
      rawQuery && typeof rawQuery === 'object' && !Array.isArray(rawQuery)
        ? (rawQuery as Record<string, unknown>)
        : {};
    const { month, from, to, timeZone, professionalId } =
      parseMonthlySummaryQuery(query);

    if (
      user.role === Role.PARTNER &&
      professionalId &&
      professionalId !== user.professionalId
    ) {
      throw this.accessDenied();
    }

    const clinicId = requireClinicId(user);
    const effectiveProfessionalId =
      user.role === Role.PARTNER ? user.professionalId : professionalId ?? null;

    const grouping = await this.prisma.session.groupBy({
      by: ['status'],
      where: {
        patient: { clinicId },
        professional: { clinicId },
        ...(effectiveProfessionalId ? { professionalId: effectiveProfessionalId } : {}),
        startsAt: { lt: to },
        endsAt: { gt: from },
      },
      _count: { _all: true },
    });

    const statusCounts = new Map(
      grouping.map((item) => [item.status, item._count._all]),
    );
    const completed = statusCounts.get(StateAppointment.COMPLETED) || 0;
    const missed = statusCounts.get(StateAppointment.MISSED) || 0;
    const cancelled = statusCounts.get(StateAppointment.CANCELLED) || 0;
    const confirmed = statusCounts.get(StateAppointment.CONFIRMED) || 0;

    return {
      month,
      timeZone,
      scope: {
        role: user.role,
        professionalId: effectiveProfessionalId,
      },
      totals: {
        completed,
        missed,
        cancelled,
        confirmed,
        totalScheduled: completed + missed + cancelled + confirmed,
      },
    };
  }

  private patientNotFound() {
    return new NotFoundException({
      error: { code: 'NOT_FOUND', message: 'Paciente não encontrado.', details: [] },
    });
  }

  private accessDenied() {
    return new ForbiddenException({
      error: { code: 'FORBIDDEN', message: 'Acesso negado.', details: [] },
    });
  }
}
