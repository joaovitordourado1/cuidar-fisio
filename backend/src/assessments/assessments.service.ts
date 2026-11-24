import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AssessmentType, Prisma, Role, SessionStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedRequest } from '../access/access.types';
import { validateAssessment } from './assessment.validation';

type User = AuthenticatedRequest['user'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const select = { id: true, patientId: true, type: true, assessmentDate: true, complaint: true,
  history: true, goals: true, respiratoryPattern: true, respiratoryEffort: true, motorMovement: true,
  motorBalance: true, createdAt: true, author: { select: { id: true, name: true } } } satisfies Prisma.AssessmentSelect;
type AssessmentRecord = Prisma.AssessmentGetPayload<{ select: typeof select }>;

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
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) > max) {
    throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Parâmetro inválido.', details: [{ field, message: `Informe um inteiro entre 1 e ${max}.` }] } });
  }
  return Number(value);
}

@Injectable()
export class AssessmentsService {
  constructor(private readonly prisma: PrismaService) {}

  private async authorizedPatient(tx: Prisma.TransactionClient, patientId: string, user: User) {
    if (!uuid.test(patientId) || (user.role !== Role.ADMIN && user.role !== Role.PARTNER)) return notFound();
    const patient = await tx.patient.findFirst({
      where: { id: patientId, ...(user.role === Role.PARTNER ? {
        sessions: { some: { professionalId: user.professionalId, status: { not: SessionStatus.CANCELLED } } },
      } : {}) },
      select: { id: true },
    });
    if (!patient) return notFound();
  }

  async list(patientId: string, user: User, query: Record<string, unknown>) {
    if (Object.keys(query).some((key) => !['page', 'limit'].includes(key))) {
      throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Parâmetro inválido.', details: [] } });
    }
    const page = number(query.page, 1, 10000, 'page');
    const limit = number(query.limit, 20, 50, 'limit');
    return this.prisma.$transaction(async (tx) => {
      await this.authorizedPatient(tx, patientId, user);
      const records = await tx.assessment.findMany({ where: { patientId }, select,
        orderBy: [{ assessmentDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * limit, take: limit + 1 });
      return { items: records.slice(0, limit).map(present), page, limit, hasMore: records.length > limit };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async create(patientId: string, user: User, body: unknown) {
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        await this.authorizedPatient(tx, patientId, user);
        const data = validateAssessment(body);
        return tx.assessment.create({ data: { ...data, patientId, authorId: user.professionalId }, select });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      return present(result);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new ConflictException({ error: { code: 'CONFLICT', message: 'Não foi possível concluir a operação. Tente novamente.', details: [] } });
      }
      throw error;
    }
  }
}
