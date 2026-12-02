import { hasUuidFormat, positiveInteger, parseCivilDate } from '../validation/fields';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AssessmentType, Prisma, Role, SessionStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedRequest } from '../access/access.types';
import { validateAssessment } from './assessment.validation';
import { resolveCivilDayInterval } from '../agenda/agenda.validation';

type User = AuthenticatedRequest['user'];
const select = { id: true, patientId: true, type: true, assessmentDate: true, complaint: true,
  history: true, goals: true, respiratoryPattern: true, respiratoryEffort: true, motorMovement: true,
  motorBalance: true, createdAt: true, author: { select: { id: true, name: true } } } satisfies Prisma.AssessmentSelect;
type AssessmentRecord = Prisma.AssessmentGetPayload<{ select: typeof select }>;
const evolutionInclude = { author: { select: { id: true, name: true } }, session: { select: {
  id: true, startsAt: true, endsAt: true, timeZone: true, status: true, professional: { select: { id: true, name: true } },
} } } satisfies Prisma.EvolutionInclude;

function present(record: AssessmentRecord) {
  const specific = record.type === AssessmentType.RESPIRATORY
    ? { pattern: record.respiratoryPattern, effort: record.respiratoryEffort }
    : { movement: record.motorMovement, balance: record.motorBalance };
  return { id: record.id, patientId: record.patientId, type: record.type,
    assessmentDate: record.assessmentDate.toISOString().slice(0, 10), complaint: record.complaint,
    history: record.history, goals: record.goals, specific, author: record.author, createdAt: record.createdAt.toISOString() };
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
    if (!hasUuidFormat(patientId) || (user.role !== Role.ADMIN && user.role !== Role.PARTNER)) return notFound();
    const patient = await tx.patient.findFirst({
      where: { id: patientId, ...(user.role === Role.PARTNER ? {
        sessions: { some: { professionalId: user.professionalId, status: { not: SessionStatus.CANCELLED } } },
      } : {}) },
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
        return tx.assessment.create({ data: { ...data, patientId: patientId, authorId: user.professionalId }, select });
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
          data: { ...data, patientId: patientId, authorId: user.professionalId },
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
}

function presentEvolution(record: Prisma.EvolutionGetPayload<{ include: typeof evolutionInclude }>) {
  return { id: record.id, patientId: record.patientId, sessionId: record.sessionId,
    evolutionDate: record.evolutionDate.toISOString().slice(0, 10), notes: record.notes,
    author: record.author, createdAt: record.createdAt.toISOString(), session: { ...record.session,
      startsAt: record.session.startsAt.toISOString(), endsAt: record.session.endsAt.toISOString() } };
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
