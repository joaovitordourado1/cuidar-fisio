import { hasUuidFormat, positiveInteger } from '../validation/fields';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthenticatedRequest } from '../access/access.types';
import { requireClinicId } from '../access/roles.policy';
import { PrismaService } from '../prisma/prisma.service';
import { parsePatientBody, validatePatient } from './patient.validation';

type User = AuthenticatedRequest['user'];

const patientSelect = { id: true, name: true, birthDate: true, cpf: true, phone: true, address: true, guardian: true } satisfies Prisma.PatientSelect;
type PatientRecord = Prisma.PatientGetPayload<{ select: typeof patientSelect }>;

function present(patient: PatientRecord) {
  return { ...patient, birthDate: patient.birthDate?.toISOString().slice(0, 10) ?? null };
}
function notFound(): never {
  throw new NotFoundException({ error: { code: 'NOT_FOUND', message: 'Paciente não encontrado.', details: [] } });
}
function validateId(id: string) { if (!hasUuidFormat(id)) notFound(); }
function pagination(value: unknown, fallback: number, max: number, field: string): number {
  if (value === undefined) return fallback;
  const text = typeof value === 'number' ? String(value) : value;
  const numberValue = typeof text === 'string' ? positiveInteger(text, max) : null;
  if (numberValue === null) {
    throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Parâmetro inválido.', details: [{ field: field, message: `Informe um inteiro entre 1 e ${max}.` }] } });
  }
  return numberValue;
}

@Injectable()
export class PatientsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: User, query: Record<string, unknown>) {
    if (Object.keys(query).some((key) => !['page', 'limit'].includes(key))) {
      throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Parâmetro inválido.', details: [] } });
    }
    return this.findPatients(user, query, true);
  }

  async find(user: User, body: unknown) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Dados de busca inválidos.', details: [] } });
    }
    const query = body as Record<string, unknown>;
    if (typeof query.q !== 'string' || !query.q.trim()) {
      throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Informe um nome para a busca.', details: [] } });
    }
    return this.findPatients(user, query, false);
  }

  private async findPatients(user: User, query: Record<string, unknown>, includeGuardian: boolean) {
    const clinicId = requireClinicId(user);
    if (Object.keys(query).some((key) => !['q', 'page', 'limit'].includes(key)) ||
        (query.q !== undefined && (typeof query.q !== 'string' || query.q.length > 100 || /[\x00-\x1f\x7f]/.test(query.q)))) {
      throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Parâmetro de busca inválido.', details: [] } });
    }
    // LIKE trata %, _ e barra invertida como caracteres especiais; busque-os literalmente.
    const q = typeof query.q === 'string' ? query.q.trim().replace(/[\\%_]/g, '\\$&') : '';
    const page = pagination(query.page, 1, 10000, 'page');
    const limit = pagination(query.limit, 20, 50, 'limit');
    const found = await this.prisma.patient.findMany({
      where: { clinicId, ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}) },
      select: { id: true, name: true, guardian: includeGuardian }, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit + 1,
    });
    return { items: found.slice(0, limit), page, limit: limit, hasMore: found.length > limit };
  }

  async get(user: User, id: string) {
    const clinicId = requireClinicId(user);
    validateId(id);
    const patient = await this.prisma.patient.findFirst({ where: { id, clinicId }, select: patientSelect });
    if (!patient) return notFound();
    return present(patient);
  }

  async create(user: User, body: unknown) {
    const clinicId = requireClinicId(user);
    const data = validatePatient(parsePatientBody(body, false));
    try { return present(await this.prisma.patient.create({ data: { ...data, clinicId }, select: patientSelect })); }
    catch (error) { return this.handleErrorDatabase(error); }
  }

  async update(user: User, id: string, body: unknown) {
    const clinicId = requireClinicId(user);
    validateId(id);
    const changes = parsePatientBody(body, true);
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const previous = await tx.patient.findFirst({ where: { id, clinicId }, select: patientSelect });
        if (!previous) return notFound();
        const current = present(previous);
        const data = validatePatient({ ...current, ...changes });
        return tx.patient.update({ where: { id }, data: data, select: patientSelect });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      return present(result);
    } catch (error) { return this.handleErrorDatabase(error); }
  }

  private handleErrorDatabase(error: unknown): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictException({ error: { code: 'PATIENT_CONFLICT', message: 'Já existe um cadastro com este CPF.', details: [] } });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
      throw new ConflictException({ error: { code: 'CONFLICT', message: 'O cadastro foi alterado. Tente novamente.', details: [] } });
    }
    throw error;
  }
}
