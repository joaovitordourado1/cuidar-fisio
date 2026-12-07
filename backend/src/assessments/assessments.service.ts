import { hasUuidFormat, positiveInteger, parseCivilDate } from '../validation/fields';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AssessmentType, Prisma, Role, SessionStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedRequest } from '../access/access.types';
import { requireClinicId } from '../access/roles.policy';
import { type AssessmentMeasurement, validateAmendmentMeta, validateAssessment, validateAssessmentAmendment } from './assessment.validation';
import { resolveCivilDayInterval } from '../agenda/agenda.validation';

type User = AuthenticatedRequest['user'];
const assessmentRevisionSelect = {
  id: true, version: true, templateVersion: true, assessmentDate: true, complaint: true, history: true, goals: true,
  findings: true, limitations: true, treatmentPlan: true, measurements: true,
  respiratoryPattern: true, respiratoryEffort: true, motorMovement: true, motorBalance: true,
  reason: true, createdAt: true, author: { select: { id: true, name: true } },
} satisfies Prisma.AssessmentRevisionSelect;
const select = { id: true, patientId: true, type: true, templateVersion: true, assessmentDate: true, complaint: true,
  history: true, goals: true, findings: true, limitations: true, treatmentPlan: true, measurements: true,
  respiratoryPattern: true, respiratoryEffort: true, motorMovement: true,
  motorBalance: true, version: true, createdAt: true, author: { select: { id: true, name: true } },
  revisions: { select: assessmentRevisionSelect, orderBy: { version: 'asc' as const } } } satisfies Prisma.AssessmentSelect;
type AssessmentRecord = Prisma.AssessmentGetPayload<{ select: typeof select }>;
const evolutionRevisionSelect = {
  id: true, version: true, evolutionDate: true, notes: true, reason: true, createdAt: true,
  author: { select: { id: true, name: true } },
} satisfies Prisma.EvolutionRevisionSelect;
const evolutionInclude = { author: { select: { id: true, name: true } }, session: { select: {
  id: true, startsAt: true, endsAt: true, timeZone: true, status: true, professional: { select: { id: true, name: true } },
  statusChanges: {
    select: { previousStatus: true, newStatus: true, reason: true, changedAt: true, changedBy: { select: { id: true, name: true } } },
    orderBy: [{ changedAt: 'desc' as const }, { id: 'desc' as const }],
    take: 1,
  },
} }, revisions: { select: evolutionRevisionSelect, orderBy: { version: 'asc' as const } } } satisfies Prisma.EvolutionInclude;

function normalizeMeasurements(value: Prisma.JsonValue | null): AssessmentMeasurement[] {
  return Array.isArray(value) ? (value as AssessmentMeasurement[]) : [];
}

function present(record: AssessmentRecord) {
  const specific = record.type === AssessmentType.RESPIRATORY
    ? { pattern: record.respiratoryPattern, effort: record.respiratoryEffort }
    : { movement: record.motorMovement, balance: record.motorBalance };
  return { id: record.id, patientId: record.patientId, type: record.type, templateVersion: record.templateVersion,
    assessmentDate: record.assessmentDate.toISOString().slice(0, 10), complaint: record.complaint,
    history: record.history, goals: record.goals, findings: record.findings, limitations: record.limitations,
    treatmentPlan: record.treatmentPlan, measurements: normalizeMeasurements(record.measurements),
    specific, version: record.version,
    author: record.author, createdAt: record.createdAt.toISOString(),
    revisions: record.revisions.map((rev) => ({
      id: rev.id,
      version: rev.version,
      templateVersion: rev.templateVersion,
      assessmentDate: rev.assessmentDate.toISOString().slice(0, 10),
      complaint: rev.complaint,
      history: rev.history,
      goals: rev.goals,
      findings: rev.findings,
      limitations: rev.limitations,
      treatmentPlan: rev.treatmentPlan,
      measurements: normalizeMeasurements(rev.measurements),
      specific: record.type === AssessmentType.RESPIRATORY
        ? { pattern: rev.respiratoryPattern, effort: rev.respiratoryEffort }
        : { movement: rev.motorMovement, balance: rev.motorBalance },
      reason: rev.reason,
      author: rev.author,
      createdAt: rev.createdAt.toISOString(),
    })) };
}
function notFound(): never {
  throw new NotFoundException({ error: { code: 'NOT_FOUND', message: 'Prontuário não encontrado.', details: [] } });
}
function number(value: unknown, fallback: number, max: number, field: string): number {
  if (value === undefined) return fallback;
  const numberValue = typeof value === 'string' ? positiveInteger(value, max) : null;
  if (numberValue === null) {
    throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Parâmetro inválido.', details: [{ field: field, message: `Informe um inteiro entre 1 e ${max}.` }] } });
  }
  return numberValue;
}

function validateClinicalDate(date: Date, birthDate: Date | null, field: string) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Fortaleza', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const value = date.toISOString().slice(0, 10);
  if (value > today || (birthDate && value < birthDate.toISOString().slice(0, 10))) {
    throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Dados inválidos.', details: [{ field, message: 'A data não pode ser futura nem anterior ao nascimento conhecido.' }] } });
  }
}

@Injectable()
export class AssessmentsService {
  constructor(private readonly prisma: PrismaService) {}

  private async patientAuthorized(tx: Prisma.TransactionClient, patientId: string, user: User) {
    if (
      !hasUuidFormat(patientId) ||
      (user.role !== Role.USER && user.role !== Role.PARTNER)
    )
      return notFound();
    const clinicId = requireClinicId(user);
    const patient = await tx.patient.findFirst({
      where: {
        id: patientId,
        clinicId,
        ...(user.role === Role.PARTNER
          ? {
              sessions: {
                some: {
                  professionalId: user.professionalId,
                  status: { not: SessionStatus.CANCELLED },
                },
              },
            }
          : {}),
      },
      select: { id: true, birthDate: true },
    });
    if (!patient) return notFound();
    return patient;
  }

  async list(patientId: string, user: User, query: Record<string, unknown>) {
    if (Object.keys(query).some((key) => !['page', 'limit'].includes(key))) {
      throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Parâmetro inválido.', details: [] } });
    }
    const page = number(query.page, 1, 10000, 'page');
    const limit = number(query.limit, 20, 50, 'limit');
    return this.prisma.$transaction(async (tx) => {
      await this.patientAuthorized(tx, patientId, user);
      const records = await tx.assessment.findMany({ where: { patientId: patientId }, select,
        orderBy: [{ assessmentDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * limit, take: limit + 1 });
      return { items: records.slice(0, limit).map(present), page, limit: limit, hasMore: records.length > limit };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async create(patientId: string, user: User, body: unknown) {
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const patient = await this.patientAuthorized(tx, patientId, user);
        const data = validateAssessment(body);
        validateClinicalDate(data.assessmentDate, patient.birthDate, 'assessmentDate');
        return tx.assessment.create({
          data: {
            ...data,
            measurements: data.measurements.length ? (data.measurements as Prisma.InputJsonValue) : Prisma.JsonNull,
            patientId: patientId,
            authorId: user.professionalId,
            version: 1,
            revisions: {
              create: {
                version: 1,
                templateVersion: data.templateVersion,
                assessmentDate: data.assessmentDate,
                complaint: data.complaint,
                history: data.history,
                goals: data.goals,
                findings: data.findings,
                limitations: data.limitations,
                treatmentPlan: data.treatmentPlan,
                measurements: data.measurements.length ? (data.measurements as Prisma.InputJsonValue) : Prisma.JsonNull,
                respiratoryPattern: data.respiratoryPattern,
                respiratoryEffort: data.respiratoryEffort,
                motorMovement: data.motorMovement,
                motorBalance: data.motorBalance,
                reason: null,
                authorId: user.professionalId,
              },
            },
          },
          select,
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      return present(result);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new ConflictException({ error: { code: 'CONFLICT', message: 'Não foi possível concluir a operação. Tente novamente.', details: [] } });
      }
      throw error;
    }
  }

  async amendAssessment(patientId: string, assessmentId: string, user: User, body: unknown) {
    if (!hasUuidFormat(assessmentId)) return notFound();
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const patient = await this.patientAuthorized(tx, patientId, user);
        const existing = await tx.assessment.findFirst({
          where: { id: assessmentId, patientId },
          include: { revisions: { select: { version: true } } },
        });
        if (!existing) return notFound();
        if (user.role !== Role.USER && existing.authorId !== user.professionalId) {
          throw new ForbiddenException({ error: { code: 'FORBIDDEN', message: 'Somente a autora ou a administradora pode retificar esta avaliação.', details: [] } });
        }
        const data = validateAssessmentAmendment(body, existing.type);
        validateClinicalDate(data.assessmentDate, patient.birthDate, 'assessmentDate');
        if (existing.version !== data.expectedVersion) {
          throw new ConflictException({ error: { code: 'CONFLICT', message: 'Esta avaliação foi alterada por outra ação. Atualize o histórico antes de retificar.', details: [] } });
        }
        if (!existing.revisions.some((rev) => rev.version === 1)) {
          await tx.assessmentRevision.create({
            data: {
              assessmentId: existing.id,
              version: 1,
              templateVersion: existing.templateVersion,
              assessmentDate: existing.assessmentDate,
              complaint: existing.complaint,
              history: existing.history,
              goals: existing.goals,
              findings: existing.findings,
              limitations: existing.limitations,
              treatmentPlan: existing.treatmentPlan,
              measurements: existing.measurements === null ? Prisma.JsonNull : (existing.measurements as Prisma.InputJsonValue),
              respiratoryPattern: existing.respiratoryPattern,
              respiratoryEffort: existing.respiratoryEffort,
              motorMovement: existing.motorMovement,
              motorBalance: existing.motorBalance,
              reason: null,
              authorId: existing.authorId,
              createdAt: existing.createdAt,
            },
          });
        }
        const nextVersion = existing.version + 1;
        const measurementsJson = data.measurements.length ? (data.measurements as Prisma.InputJsonValue) : Prisma.JsonNull;
        await tx.assessmentRevision.create({
          data: {
            assessmentId: existing.id,
            version: nextVersion,
            templateVersion: data.templateVersion,
            assessmentDate: data.assessmentDate,
            complaint: data.complaint,
            history: data.history,
            goals: data.goals,
            findings: data.findings,
            limitations: data.limitations,
            treatmentPlan: data.treatmentPlan,
            measurements: measurementsJson,
            respiratoryPattern: data.respiratoryPattern,
            respiratoryEffort: data.respiratoryEffort,
            motorMovement: data.motorMovement,
            motorBalance: data.motorBalance,
            reason: data.reason,
            authorId: user.professionalId,
          },
        });
        return tx.assessment.update({
          where: { id: existing.id },
          data: {
            templateVersion: data.templateVersion,
            assessmentDate: data.assessmentDate,
            complaint: data.complaint,
            history: data.history,
            goals: data.goals,
            findings: data.findings,
            limitations: data.limitations,
            treatmentPlan: data.treatmentPlan,
            measurements: measurementsJson,
            respiratoryPattern: data.respiratoryPattern,
            respiratoryEffort: data.respiratoryEffort,
            motorMovement: data.motorMovement,
            motorBalance: data.motorBalance,
            version: nextVersion,
          },
          select,
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      return present(result);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new ConflictException({ error: { code: 'CONFLICT', message: 'Não foi possível concluir a operação. Tente novamente.', details: [] } });
      }
      throw error;
    }
  }
  private sessionsAllowed(patientId: string, user: User): Prisma.SessionWhereInput {
    return {
      patientId: patientId,
      status: SessionStatus.COMPLETED,
      ...(user.role === Role.PARTNER ? { professionalId: user.professionalId } : {}),
    };
  }

  async listEvolutionSessions(patientId: string, user: User, query: Record<string, unknown>) {
    if (Object.keys(query).some((key) => !['page', 'limit', 'fromDate', 'toDate'].includes(key))) {
      throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Parâmetro inválido.', details: [] } });
    }
    const page = number(query.page, 1, 10000, 'page');
    const limit = number(query.limit, 20, 50, 'limit');
    const fromDate = query.fromDate === undefined || query.fromDate === '' ? null : parseCivilDate(query.fromDate);
    const toDate = query.toDate === undefined || query.toDate === '' ? null : parseCivilDate(query.toDate);
    if ((query.fromDate && !fromDate) || (query.toDate && !toDate) || (fromDate && toDate && fromDate > toDate)) {
      throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Período inválido.', details: [{ field: 'fromDate', message: 'Informe um período válido.' }] } });
    }
    const from = fromDate ? resolveCivilDayInterval(fromDate.toISOString().slice(0, 10), 'America/Fortaleza')!.from : undefined;
    const to = toDate ? resolveCivilDayInterval(toDate.toISOString().slice(0, 10), 'America/Fortaleza')!.to : undefined;
    return this.prisma.$transaction(async (tx) => {
      await this.patientAuthorized(tx, patientId, user);
      const items = await tx.session.findMany({
        where: { ...this.sessionsAllowed(patientId, user), ...(from || to ? { startsAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } } : {}) },
        select: { id: true, startsAt: true, endsAt: true, timeZone: true, status: true, professional: { select: { id: true, name: true } } },
        orderBy: [{ startsAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit + 1,
      });
      return { items: items.slice(0, limit), page, limit, hasMore: items.length > limit };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async listEvolutions(patientId: string, user: User, query: Record<string, unknown>) {
    if (Object.keys(query).some((key) => !['page', 'limit'].includes(key))) {
      throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Parâmetro inválido.', details: [] } });
    }
    const page = number(query.page, 1, 10000, 'page');
    const limit = number(query.limit, 20, 50, 'limit');
    return this.prisma.$transaction(async (tx) => {
      await this.patientAuthorized(tx, patientId, user);
      const records = await tx.evolution.findMany({
        where: { patientId: patientId },
        include: evolutionInclude,
        orderBy: [{ evolutionDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit + 1,
      });
      return { items: records.slice(0, limit).map(presentEvolution), page, limit, hasMore: records.length > limit };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async createEvolution(patientId: string, user: User, body: unknown) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const patient = await this.patientAuthorized(tx, patientId, user);
        const data = validateEvolution(body);
        validateClinicalDate(data.evolutionDate, patient.birthDate, 'evolutionDate');
        const session = await tx.session.findFirst({
          where: { id: data.sessionId, ...this.sessionsAllowed(patientId, user) },
          select: { id: true },
        });
        if (!session) return notFound();
        const record = await tx.evolution.create({
          data: {
            ...data,
            patientId: patientId,
            authorId: user.professionalId,
            version: 1,
            revisions: {
              create: {
                version: 1,
                evolutionDate: data.evolutionDate,
                notes: data.notes,
                reason: null,
                authorId: user.professionalId,
              },
            },
          },
          include: evolutionInclude,
        });
        return presentEvolution(record);
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new ConflictException({ error: { code: 'CONFLICT', message: 'Não foi possível concluir a operação. Tente novamente.', details: [] } });
      }
      throw error;
    }
  }

  async amendEvolution(patientId: string, evolutionId: string, user: User, body: unknown) {
    if (!hasUuidFormat(evolutionId)) return notFound();
    try {
      return await this.prisma.$transaction(async (tx) => {
        const patient = await this.patientAuthorized(tx, patientId, user);
        const existing = await tx.evolution.findFirst({
          where: { id: evolutionId, patientId },
          include: { revisions: { select: { version: true } } },
        });
        if (!existing) return notFound();
        if (user.role !== Role.USER && existing.authorId !== user.professionalId) {
          throw new ForbiddenException({ error: { code: 'FORBIDDEN', message: 'Somente a autora ou a administradora pode retificar esta evolução.', details: [] } });
        }
        const data = validateEvolutionAmendment(body);
        validateClinicalDate(data.evolutionDate, patient.birthDate, 'evolutionDate');
        if (existing.version !== data.expectedVersion) {
          throw new ConflictException({ error: { code: 'CONFLICT', message: 'Esta evolução foi alterada por outra ação. Atualize o histórico antes de retificar.', details: [] } });
        }
        if (!existing.revisions.some((rev) => rev.version === 1)) {
          await tx.evolutionRevision.create({
            data: {
              evolutionId: existing.id,
              version: 1,
              evolutionDate: existing.evolutionDate,
              notes: existing.notes,
              reason: null,
              authorId: existing.authorId,
              createdAt: existing.createdAt,
            },
          });
        }
        const nextVersion = existing.version + 1;
        await tx.evolutionRevision.create({
          data: {
            evolutionId: existing.id,
            version: nextVersion,
            evolutionDate: data.evolutionDate,
            notes: data.notes,
            reason: data.reason,
            authorId: user.professionalId,
          },
        });
        const updated = await tx.evolution.update({
          where: { id: existing.id },
          data: { evolutionDate: data.evolutionDate, notes: data.notes, version: nextVersion },
          include: evolutionInclude,
        });
        return presentEvolution(updated);
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new ConflictException({ error: { code: 'CONFLICT', message: 'Não foi possível concluir a operação. Tente novamente.', details: [] } });
      }
      throw error;
    }
  }
}

function presentEvolution(record: Prisma.EvolutionGetPayload<{ include: typeof evolutionInclude }>) {
  const latestChange = record.session.statusChanges[0] ?? null;
  const statusDivergence = record.session.status !== SessionStatus.COMPLETED
    ? {
        currentStatus: record.session.status,
        reason: latestChange?.reason ?? null,
        changedAt: latestChange?.changedAt?.toISOString() ?? null,
        changedBy: latestChange?.changedBy ?? null,
      }
    : null;
  return { id: record.id, patientId: record.patientId, sessionId: record.sessionId,
    evolutionDate: record.evolutionDate.toISOString().slice(0, 10), notes: record.notes,
    version: record.version, author: record.author, createdAt: record.createdAt.toISOString(),
    statusDivergence,
    session: {
      id: record.session.id,
      startsAt: record.session.startsAt.toISOString(),
      endsAt: record.session.endsAt.toISOString(),
      timeZone: record.session.timeZone,
      status: record.session.status,
      professional: record.session.professional,
    },
    revisions: record.revisions.map((rev) => ({
      id: rev.id,
      version: rev.version,
      evolutionDate: rev.evolutionDate.toISOString().slice(0, 10),
      notes: rev.notes,
      reason: rev.reason,
      author: rev.author,
      createdAt: rev.createdAt.toISOString(),
    })) };
}

function validateEvolutionAmendment(body: unknown) {
  const data = body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : {};
  const details: { field: string; message: string }[] = [];
  if (Object.keys(data).some((key) => !['expectedVersion', 'reason', 'evolutionDate', 'notes'].includes(key))) {
    details.push({ field: 'body', message: 'A retificação contém campos não permitidos.' });
  }
  const { expectedVersion, reason } = validateAmendmentMeta(data, details);
  const evolutionDate = parseCivilDate(data.evolutionDate);
  const notes = typeof data.notes === 'string' && data.notes.length <= 2000 &&
    !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(data.notes) ? data.notes.trim() : '';
  if (!evolutionDate) details.push({ field: 'evolutionDate', message: 'Informe uma data válida.' });
  if (!notes) details.push({ field: 'notes', message: 'Informe a evolução em até 2000 caracteres.' });
  if (!expectedVersion || !reason || !evolutionDate || !notes || details.length) {
    throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Dados inválidos.', details } });
  }
  return { expectedVersion, reason, evolutionDate, notes };
}

function validateEvolution(body: unknown) {
  const data = body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : {};
  const details: { field: string; message: string }[] = [];
  if (Object.keys(data).some((key) => !['sessionId', 'evolutionDate', 'notes'].includes(key))) {
    details.push({ field: 'body', message: 'A evolução contém campos não permitidos.' });
  }
  const sessionId = typeof data.sessionId === 'string' && hasUuidFormat(data.sessionId) ? data.sessionId : null;
  const evolutionDate = parseCivilDate(data.evolutionDate);
  const notes = typeof data.notes === 'string' && data.notes.length <= 2000 &&
    !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(data.notes) ? data.notes.trim() : '';
  if (!sessionId) details.push({ field: 'sessionId', message: 'Selecione um atendimento válido.' });
  if (!evolutionDate) details.push({ field: 'evolutionDate', message: 'Informe uma data válida.' });
  if (!notes) details.push({ field: 'notes', message: 'Informe a evolução em até 2000 caracteres.' });
  if (!sessionId || !evolutionDate || !notes || details.length) {
    throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Dados inválidos.', details } });
  }
  return { sessionId, evolutionDate, notes };
}
