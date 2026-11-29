import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  Package as Pacote,
  PackageConsumption as ConsumoPacote,
  PackageConsumptionReason as MotivoConsumoPacote,
  PackageCoverageType as ModalidadeCoberturaPacote,
  Prisma,
  Role as Perfil,
  Session as Atendimento,
  SessionStatus as EstadoAtendimento,
} from '@prisma/client';
import { UsuarioAtual } from '../agenda/agenda.tipos';
import { erroValidacao, uuidValido } from '../agenda/agenda.validacao';
import { ServicoPrisma } from '../prisma/prisma.service';
import { calcularMotivoConsumoPacote, validarCriacaoPacote } from './pacotes.validacao';

export interface ConsumoPacoteSerializado {
  id: string;
  packageId: string;
  sessionId: string;
  sessionStatus: EstadoAtendimento;
  sessionStartsAt: string;
  sessionEndsAt: string;
  reason: MotivoConsumoPacote;
  recordedById: string;
  recordedAt: string;
}

export interface PacoteSerializado {
  id: string;
  patientId: string;
  coverageType: ModalidadeCoberturaPacote;
  totalSessions: number;
  usedSessions: number;
  remainingSessions: number;
  completedSessionsCount: number;
  healthPlanBillableAbsencesCount: number;
  consumptions: ConsumoPacoteSerializado[];
}

type PacoteComConsumos = Pacote & {
  consumptions: (ConsumoPacote & {
    session: Pick<Atendimento, 'id' | 'status' | 'startsAt' | 'endsAt'>;
  })[];
};

@Injectable()
export class ServicoPacotes {
  constructor(private readonly prisma: ServicoPrisma) {}

  async listarPacotes(usuario: UsuarioAtual, consultaBruta: unknown): Promise<{ items: PacoteSerializado[] }> {
    const consulta =
      consultaBruta && typeof consultaBruta === 'object' && !Array.isArray(consultaBruta)
        ? (consultaBruta as Record<string, unknown>)
        : {};
    let idPaciente: string | undefined;

    if (consulta.patientId !== undefined && consulta.patientId !== '') {
      if (!uuidValido(consulta.patientId)) {
        throw erroValidacao('Dados inválidos.', [
          { field: 'patientId', message: 'Identificador de paciente inválido.' },
        ]);
      }
      idPaciente = consulta.patientId;
    }

    if (usuario.role === Perfil.PARTNER && idPaciente) {
      const temVinculo = await this.parceiraTemVinculoComPaciente(usuario.professionalId, idPaciente);
      if (!temVinculo) {
        return { items: [] };
      }
    }

    const filtroParceira: Prisma.PackageWhereInput =
      usuario.role === Perfil.PARTNER
        ? {
            patient: {
              sessions: {
                some: {
                  professionalId: usuario.professionalId,
                  status: { not: EstadoAtendimento.CANCELLED },
                },
              },
            },
          }
        : {};

    const pacotes = await this.prisma.package.findMany({
      where: {
        ...(idPaciente ? { patientId: idPaciente } : {}),
        ...filtroParceira,
      },
      include: {
        consumptions: {
          include: {
            session: { select: { id: true, status: true, startsAt: true, endsAt: true } },
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });

    return {
      items: pacotes.map((pacote) => this.serializarPacote(pacote)),
    };
  }

  async obterPacote(usuario: UsuarioAtual, idPacote: string): Promise<PacoteSerializado> {
    if (!uuidValido(idPacote)) {
      throw erroValidacao('Dados inválidos.', [
        { field: 'packageId', message: 'Identificador de pacote inválido.' },
      ]);
    }

    const pacote = await this.prisma.package.findUnique({
      where: { id: idPacote },
      include: {
        consumptions: {
          include: {
            session: { select: { id: true, status: true, startsAt: true, endsAt: true } },
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
    });

    if (!pacote) {
      throw this.naoEncontrado();
    }

    if (usuario.role === Perfil.PARTNER) {
      const temVinculo = await this.parceiraTemVinculoComPaciente(
        usuario.professionalId,
        pacote.patientId,
      );
      if (!temVinculo) {
        throw this.naoEncontrado();
      }
    }

    return this.serializarPacote(pacote);
  }

  async criarPacote(usuario: UsuarioAtual, entrada: unknown): Promise<PacoteSerializado> {
    if (usuario.role !== Perfil.ADMIN) {
      throw new ForbiddenException({
        error: { code: 'FORBIDDEN', message: 'Acesso negado.', details: [] },
      });
    }

    const validado = validarCriacaoPacote(entrada);
    const paciente = await this.prisma.patient.findUnique({
      where: { id: validado.patientId },
    });
    if (!paciente) {
      throw erroValidacao('Dados inválidos.', [
        { field: 'patientId', message: 'Paciente não encontrado.' },
      ]);
    }

    const criado = await this.prisma.package.create({
      data: {
        patientId: validado.patientId,
        totalSessions: validado.totalSessions,
        coverageType: validado.coverageType,
      },
      include: {
        consumptions: {
          include: {
            session: { select: { id: true, status: true, startsAt: true, endsAt: true } },
          },
        },
      },
    });

    return this.serializarPacote(criado);
  }

  /**
   * Sincroniza o registro de consumo de uma sessão dentro da mesma transação de mudança de status.
   * Mantém chave única por `sessionId` na tabela `PackageConsumption` como fonte única da verdade do saldo,
   * evitando consumo duplicado e ajustando o saldo imediatamente em correções.
   */
  async sincronizarConsumoNaTransacao(
    transacao: Prisma.TransactionClient,
    atendimento: Pick<Atendimento, 'id' | 'packageId'>,
    novoStatus: EstadoAtendimento,
    idProfissionalAutora: string,
    instante: Date,
  ): Promise<void> {
    if (!atendimento.packageId) return;

    const pacote = await transacao.package.findUnique({
      where: { id: atendimento.packageId },
      include: { consumptions: { select: { id: true, sessionId: true } } },
    });
    if (!pacote) return;

    const motivoEsperado = calcularMotivoConsumoPacote(novoStatus, pacote.coverageType);
    const consumoExistente = pacote.consumptions.find(
      (item) => item.sessionId === atendimento.id,
    );

    if (motivoEsperado === null) {
      if (consumoExistente) {
        await transacao.packageConsumption.delete({
          where: { sessionId: atendimento.id },
        });
      }
      return;
    }

    if (consumoExistente) {
      await transacao.packageConsumption.update({
        where: { sessionId: atendimento.id },
        data: {
          reason: motivoEsperado,
          recordedById: idProfissionalAutora,
          updatedAt: instante,
        },
      });
      return;
    }

    if (pacote.consumptions.length >= pacote.totalSessions) {
      throw erroValidacao('O pacote selecionado já atingiu o limite total de sessões.', [
        { field: 'packageId', message: 'Não há saldo de sessões disponível neste pacote.' },
      ]);
    }

    await transacao.packageConsumption.create({
      data: {
        packageId: pacote.id,
        sessionId: atendimento.id,
        reason: motivoEsperado,
        recordedById: idProfissionalAutora,
        createdAt: instante,
        updatedAt: instante,
      },
    });
  }

  private async parceiraTemVinculoComPaciente(
    idProfissional: string,
    idPaciente: string,
  ): Promise<boolean> {
    const atendimento = await this.prisma.session.findFirst({
      where: {
        professionalId: idProfissional,
        patientId: idPaciente,
        status: { not: EstadoAtendimento.CANCELLED },
      },
      select: { id: true },
    });
    return Boolean(atendimento);
  }

  private naoEncontrado() {
    return new NotFoundException({
      error: { code: 'NOT_FOUND', message: 'Pacote não encontrado.', details: [] },
    });
  }

  private serializarPacote(pacote: PacoteComConsumos): PacoteSerializado {
    const sessoesRealizadas = pacote.consumptions.filter(
      (item) => item.reason === MotivoConsumoPacote.COMPLETED_ATTENDANCE,
    ).length;
    const faltasConvenioContabilizadas = pacote.consumptions.filter(
      (item) => item.reason === MotivoConsumoPacote.UNNOTIFIED_HEALTH_PLAN_ABSENCE,
    ).length;
    const sessoesUsadas = pacote.consumptions.length;
    const sessoesRestantes = Math.max(0, pacote.totalSessions - sessoesUsadas);

    return {
      id: pacote.id,
      patientId: pacote.patientId,
      coverageType: pacote.coverageType,
      totalSessions: pacote.totalSessions,
      usedSessions: sessoesUsadas,
      remainingSessions: sessoesRestantes,
      completedSessionsCount: sessoesRealizadas,
      healthPlanBillableAbsencesCount: faltasConvenioContabilizadas,
      consumptions: pacote.consumptions.map((item) => ({
        id: item.id,
        packageId: item.packageId,
        sessionId: item.sessionId,
        sessionStatus: item.session.status,
        sessionStartsAt: item.session.startsAt.toISOString(),
        sessionEndsAt: item.session.endsAt.toISOString(),
        reason: item.reason,
        recordedById: item.recordedById,
        recordedAt: item.updatedAt.toISOString(),
      })),
    };
  }
}
