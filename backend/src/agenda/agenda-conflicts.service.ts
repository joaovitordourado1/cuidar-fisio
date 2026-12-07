import { ConflictException, Injectable } from '@nestjs/common';
import { SessionStatus as StateAppointment } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { OccurrenceConflictDetail } from './agenda.types';

@Injectable()
export class AgendaConflictsService {
  constructor(private readonly prisma: PrismaService) {}

  async checkConflicts(
    professionalId: string,
    patientId: string,
    intervals: { startsAt: Date; endsAt: Date }[],
    excludedAppointmentIds: string[] = [],
  ) {
    if (intervals.length === 0) return;

    const earliestStart = new Date(Math.min(...intervals.map((interval) => interval.startsAt.getTime())));
    const latestEnd = new Date(Math.max(...intervals.map((interval) => interval.endsAt.getTime())));

    const candidates = await this.prisma.session.findMany({
      where: {
        OR: [{ professionalId }, { patientId }],
        ...(excludedAppointmentIds.length > 0 ? { id: { notIn: excludedAppointmentIds } } : {}),
        status: { not: StateAppointment.CANCELLED },
        startsAt: { lt: latestEnd },
        endsAt: { gt: earliestStart },
      },
      orderBy: { startsAt: 'asc' },
      select: { id: true, patientId: true, professionalId: true, startsAt: true, endsAt: true },
    });

    const conflicts: OccurrenceConflictDetail[] = [];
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
          ...(match.professionalId === professionalId ? { conflictingSessionId: match.id } : {}),
        });
      }
    }

    if (conflicts.length > 0) {
      throw this.conflictTime(conflicts);
    }
  }

  isConflictConstraintError(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String(error);
    const postgresCode = (error as { meta?: { code?: string } })?.meta?.code;
    return (
      postgresCode === '23P01' ||
      message.includes('Session_professionalId_interval_excl') ||
      message.includes('Session_patientId_interval_excl') ||
      message.includes('23P01')
    );
  }

  conflictTime(details: OccurrenceConflictDetail[] = []) {
    return new ConflictException({
      error: {
        code: 'SCHEDULE_CONFLICT',
        message:
          details.length > 1
            ? `Conflito de horário em ${details.length} ocorrência(s) da série.`
            : 'Horário indisponível para a profissional ou paciente.',
        details: details,
      },
    });
  }
}
