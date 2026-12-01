import { temFormatoUuid, inteiroPositivo, interpretarDataCivil } from '../validacao/campos';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AssessmentType, Prisma, Role, SessionStatus } from '@prisma/client';
import { ServicoPrisma } from '../prisma/prisma.service';
import { RequisicaoAutenticada } from '../access/access.types';
import { validarAvaliacao } from './assessment.validation';

type User = RequisicaoAutenticada['user'];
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
  const numero = typeof valor === 'string' ? inteiroPositivo(valor, max) : null;
  if (numero === null) {
    throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Parâmetro inválido.', details: [{ field: campo, message: `Informe um inteiro entre 1 e ${max}.` }] } });
  }
  return numero;
}

@Injectable()
export class ServicoAvaliacoes {
  constructor(private readonly prisma: ServicoPrisma) {}

  private async pacienteAutorizado(transacao: Prisma.TransactionClient, idPaciente: string, usuario: User) {
    if (!temFormatoUuid(idPaciente) || (usuario.role !== Role.ADMIN && usuario.role !== Role.PARTNER)) return notFound();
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
  private sessoesPermitidas(idPaciente: string, usuario: User): Prisma.SessionWhereInput {
    return {
      patientId: idPaciente,
      status: { not: SessionStatus.CANCELLED },
      ...(usuario.role === Role.PARTNER ? { professionalId: usuario.professionalId } : {}),
    };
  }

  async listarSessoesParaEvolucao(idPaciente: string, usuario: User) {
    return this.prisma.$transaction(async (tx) => {
      await this.pacienteAutorizado(tx, idPaciente, usuario);
      const items = await tx.session.findMany({
        where: this.sessoesPermitidas(idPaciente, usuario),
        select: { id: true, startsAt: true, timeZone: true },
        orderBy: [{ startsAt: 'desc' }, { id: 'desc' }],
        take: 50,
      });
      return { items };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async listarEvolucoes(idPaciente: string, usuario: User, consulta: Record<string, unknown>) {
    if (Object.keys(consulta).some((chave) => !['page', 'limit'].includes(chave))) {
      throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Parâmetro inválido.', details: [] } });
    }
    const page = number(consulta.page, 1, 10000, 'page');
    const limit = number(consulta.limit, 20, 50, 'limit');
    return this.prisma.$transaction(async (tx) => {
      await this.pacienteAutorizado(tx, idPaciente, usuario);
      const registros = await tx.evolution.findMany({
        where: { patientId: idPaciente },
        include: { author: { select: { id: true, name: true } } },
        orderBy: [{ evolutionDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit + 1,
      });
      return { items: registros.slice(0, limit).map(apresentarEvolucao), page, limit, hasMore: registros.length > limit };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async criarEvolucao(idPaciente: string, usuario: User, corpo: unknown) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.pacienteAutorizado(tx, idPaciente, usuario);
        const dados = validarEvolucao(corpo);
        const sessao = await tx.session.findFirst({
          where: { id: dados.sessionId, ...this.sessoesPermitidas(idPaciente, usuario) },
          select: { id: true },
        });
        if (!sessao) return notFound();
        const registro = await tx.evolution.create({
          data: { ...dados, patientId: idPaciente, authorId: usuario.professionalId },
          include: { author: { select: { id: true, name: true } } },
        });
        return apresentarEvolucao(registro);
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (erro) {
      if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === 'P2034') {
        throw new ConflictException({ error: { code: 'CONFLICT', message: 'Não foi possível concluir a operação. Tente novamente.', details: [] } });
      }
      throw erro;
    }
  }
}

function apresentarEvolucao(registro: Prisma.EvolutionGetPayload<{ include: { author: { select: { id: true; name: true } } } }>) {
  return { id: registro.id, patientId: registro.patientId, sessionId: registro.sessionId,
    evolutionDate: registro.evolutionDate.toISOString().slice(0, 10), notes: registro.notes,
    author: registro.author, createdAt: registro.createdAt.toISOString() };
}

function validarEvolucao(corpo: unknown) {
  const dados = corpo && typeof corpo === 'object' && !Array.isArray(corpo) ? corpo as Record<string, unknown> : {};
  const details: { field: string; message: string }[] = [];
  if (Object.keys(dados).some((chave) => !['sessionId', 'evolutionDate', 'notes'].includes(chave))) {
    details.push({ field: 'body', message: 'A evolução contém campos não permitidos.' });
  }
  const sessionId = typeof dados.sessionId === 'string' && temFormatoUuid(dados.sessionId) ? dados.sessionId : null;
  const evolutionDate = interpretarDataCivil(dados.evolutionDate);
  const notes = typeof dados.notes === 'string' && dados.notes.length <= 2000 &&
    !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(dados.notes) ? dados.notes.trim() : '';
  if (!sessionId) details.push({ field: 'sessionId', message: 'Selecione um atendimento válido.' });
  if (!evolutionDate) details.push({ field: 'evolutionDate', message: 'Informe uma data válida.' });
  if (!notes) details.push({ field: 'notes', message: 'Informe a evolução em até 2000 caracteres.' });
  if (!sessionId || !evolutionDate || !notes || details.length) {
    throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Dados inválidos.', details } });
  }
  return { sessionId, evolutionDate, notes };
}
