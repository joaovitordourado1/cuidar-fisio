import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ServicoPrisma } from '../prisma/prisma.service';
import { interpretarCorpoPaciente, validarPaciente } from './patient.validation';

const patientSelect = { id: true, name: true, birthDate: true, cpf: true, phone: true, address: true, guardian: true } satisfies Prisma.PatientSelect;
type PatientRecord = Prisma.PatientGetPayload<{ select: typeof patientSelect }>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function present(paciente: PatientRecord) {
  return { ...paciente, birthDate: paciente.birthDate?.toISOString().slice(0, 10) ?? null };
}
function notFound(): never {
  throw new NotFoundException({ error: { code: 'NOT_FOUND', message: 'Paciente não encontrado.', details: [] } });
}
function validateId(id: string) { if (!uuid.test(id)) notFound(); }
function pagination(valor: unknown, fallback: number, max: number, campo: string): number {
  if (valor === undefined) return fallback;
  if ((typeof valor !== 'string' && typeof valor !== 'number') || !/^[1-9]\d*$/.test(String(valor)) || !Number.isSafeInteger(Number(valor)) || Number(valor) > max) {
    throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Parâmetro inválido.', details: [{ field: campo, message: `Informe um inteiro entre 1 e ${max}.` }] } });
  }
  return Number(valor);
}

@Injectable()
export class ServicoPacientes {
  constructor(private readonly prisma: ServicoPrisma) {}

  async listar(consulta: Record<string, unknown>) {
    if (Object.keys(consulta).some((chave) => !['page', 'limit'].includes(chave))) {
      throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Parâmetro inválido.', details: [] } });
    }
    return this.encontrar(consulta);
  }

  async buscar(corpo: unknown) {
    if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) {
      throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Dados de busca inválidos.', details: [] } });
    }
    const consulta = corpo as Record<string, unknown>;
    if (typeof consulta.q !== 'string' || !consulta.q.trim()) {
      throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Informe um nome para a busca.', details: [] } });
    }
    return this.encontrar(consulta);
  }

  private async encontrar(consulta: Record<string, unknown>) {
    if (Object.keys(consulta).some((chave) => !['q', 'page', 'limit'].includes(chave)) ||
        (consulta.q !== undefined && (typeof consulta.q !== 'string' || consulta.q.length > 100 || /[\x00-\x1f\x7f]/.test(consulta.q)))) {
      throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Parâmetro de busca inválido.', details: [] } });
    }
    // LIKE trata %, _ e barra invertida como caracteres especiais; busque-os literalmente.
    const q = typeof consulta.q === 'string' ? consulta.q.trim().replace(/[\\%_]/g, '\\$&') : '';
    const page = pagination(consulta.page, 1, 10000, 'page');
    const limite = pagination(consulta.limit, 20, 50, 'limit');
    const found = await this.prisma.patient.findMany({
      where: q ? { name: { contains: q, mode: 'insensitive' } } : undefined,
      select: { id: true, name: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip: (page - 1) * limite, take: limite + 1,
    });
    return { items: found.slice(0, limite), page, limit: limite, hasMore: found.length > limite };
  }

  async obter(id: string) {
    validateId(id);
    const paciente = await this.prisma.patient.findUnique({ where: { id }, select: patientSelect });
    if (!paciente) return notFound();
    return present(paciente);
  }

  async criar(corpo: unknown) {
    const dados = validarPaciente(interpretarCorpoPaciente(corpo, false));
    try { return present(await this.prisma.patient.create({ data: dados, select: patientSelect })); }
    catch (erro) { return this.tratarErroBanco(erro); }
  }

  async atualizar(id: string, corpo: unknown) {
    validateId(id);
    const changes = interpretarCorpoPaciente(corpo, true);
    try {
      const resultado = await this.prisma.$transaction(async (transacao) => {
        const previous = await transacao.patient.findUnique({ where: { id }, select: patientSelect });
        if (!previous) return notFound();
        const atual = present(previous);
        const dados = validarPaciente({ ...atual, ...changes });
        return transacao.patient.update({ where: { id }, data: dados, select: patientSelect });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      return present(resultado);
    } catch (erro) { return this.tratarErroBanco(erro); }
  }

  private tratarErroBanco(erro: unknown): never {
    if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === 'P2002') {
      throw new ConflictException({ error: { code: 'PATIENT_CONFLICT', message: 'Já existe um cadastro com este CPF.', details: [] } });
    }
    if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === 'P2034') {
      throw new ConflictException({ error: { code: 'CONFLICT', message: 'O cadastro foi alterado. Tente novamente.', details: [] } });
    }
    throw erro;
  }
}
