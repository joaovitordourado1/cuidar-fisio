import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AssessmentType, Prisma, Role, SessionStatus } from '@prisma/client';
import { ServicoPrisma } from '../prisma/prisma.service';
import { RequisicaoAutenticada } from '../access/access.types';
import { validarAvaliacao } from './assessment.validation';

type User = RequisicaoAutenticada['user'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const select = { id: true, patientId: true, type: true, assessmentDate: true, complaint: true,
  history: true, goals: true, respiratoryPattern: true, respiratoryEffort: true, motorMovement: true,
  motorBalance: true, createdAt: true, author: { select: { id: true, name: true } } } satisfies Prisma.AssessmentSelect;
type AssessmentRecord = Prisma.AssessmentGetPayload<{ select: typeof select }>;

function present(registro: AssessmentRecord) {
  const specific = registro.type === AssessmentType.RESPIRATORY
    ? { pattern: registro.respiratoryPattern, effort: registro.respiratoryEffort }
    : { movement: registro.motorMovement, balance: registro.motorBalance };
  return { id: registro.id, patientId: registro.patientId, type: registro.type,
    assessmentDate: registro.assessmentDate.toISOString().slice(0, 10), complaint: registro.complaint,
    history: registro.history, goals: registro.goals, specific, author: registro.author, createdAt: registro.createdAt.toISOString() };
}
function notFound(): never {
  throw new NotFoundException({ error: { code: 'NOT_FOUND', message: 'Prontuário não encontrado.', details: [] } });
}
function number(valor: unknown, fallback: number, max: number, campo: string): number {
  if (valor === undefined) return fallback;
  if (typeof valor !== 'string' || !/^[1-9]\d*$/.test(valor) || !Number.isSafeInteger(Number(valor)) || Number(valor) > max) {
    throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Parâmetro inválido.', details: [{ field: campo, message: `Informe um inteiro entre 1 e ${max}.` }] } });
  }
  return Number(valor);
}

@Injectable()
export class ServicoAvaliacoes {
  constructor(private readonly prisma: ServicoPrisma) {}

  private async pacienteAutorizado(transacao: Prisma.TransactionClient, idPaciente: string, usuario: User) {
    if (!uuid.test(idPaciente) || (usuario.role !== Role.ADMIN && usuario.role !== Role.PARTNER)) return notFound();
    const paciente = await transacao.patient.findFirst({
      where: { id: idPaciente, ...(usuario.role === Role.PARTNER ? {
        sessions: { some: { professionalId: usuario.professionalId, status: { not: SessionStatus.CANCELLED } } },
      } : {}) },
      select: { id: true },
    });
    if (!paciente) return notFound();
  }

  async listar(idPaciente: string, usuario: User, consulta: Record<string, unknown>) {
    if (Object.keys(consulta).some((chave) => !['page', 'limit'].includes(chave))) {
      throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Parâmetro inválido.', details: [] } });
    }
    const page = number(consulta.page, 1, 10000, 'page');
    const limite = number(consulta.limit, 20, 50, 'limit');
    return this.prisma.$transaction(async (transacao) => {
      await this.pacienteAutorizado(transacao, idPaciente, usuario);
      const registros = await transacao.assessment.findMany({ where: { patientId: idPaciente }, select,
        orderBy: [{ assessmentDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * limite, take: limite + 1 });
      return { items: registros.slice(0, limite).map(present), page, limit: limite, hasMore: registros.length > limite };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async criar(idPaciente: string, usuario: User, corpo: unknown) {
    try {
      const resultado = await this.prisma.$transaction(async (transacao) => {
        await this.pacienteAutorizado(transacao, idPaciente, usuario);
        const dados = validarAvaliacao(corpo);
        return transacao.assessment.create({ data: { ...dados, patientId: idPaciente, authorId: usuario.professionalId }, select });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      return present(resultado);
    } catch (erro) {
      if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === 'P2034') {
        throw new ConflictException({ error: { code: 'CONFLICT', message: 'Não foi possível concluir a operação. Tente novamente.', details: [] } });
      }
      throw erro;
    }
  }
}
