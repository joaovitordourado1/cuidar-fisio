import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  Prisma,
  Role as Perfil,
  SessionStatus as EstadoAtendimento,
} from '@prisma/client';
import { UsuarioAtual } from '../agenda/agenda.tipos';
import { extrairPartesHorarioLocal } from '../agenda/agenda.validacao';
import { ServicoPrisma } from '../prisma/prisma.service';
import { temFormatoUuid } from '../validacao/campos';
import {
  interpretarConsultaResumoMensal,
  interpretarConsultaResumoSemanal,
  interpretarPaginacao,
} from './relatorios.validacao';

export interface ItemPresencaPacienteSerializado {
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

export interface ResumoSemanalOperacional {
  weekStart: string;
  weekEnd: string;
  timeZone: string;
  scope: {
    role: Perfil;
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

export interface ResumoMensalOperacional {
  month: string;
  timeZone: string;
  scope: {
    role: Perfil;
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

function formatarDataLocalSessao(instante: Date, fusoHorario: string): string {
  const partes = extrairPartesHorarioLocal(instante, fusoHorario);
  return `${partes.ano}-${String(partes.mes).padStart(2, '0')}-${String(partes.dia).padStart(2, '0')}`;
}

@Injectable()
export class ServicoRelatoriosOperacionais {
  constructor(private readonly prisma: ServicoPrisma) {}

  /**
   * US12: Histórico paginado de presenças do paciente sem janela fixa de 90 dias.
   * Retorna exclusivamente atendimentos realizados (COMPLETED) para emissão de atestados escolares;
   * faltas (MISSED), desmarcações (CANCELLED) e agendamentos futuros (CONFIRMED) ficam fora da lista.
   */
  async listarHistoricoPresencaPaciente(
    idPaciente: string,
    usuario: UsuarioAtual,
    consultaBruta: unknown,
  ): Promise<{
    patientId: string;
    patientName: string;
    totalCompleted: number;
    items: ItemPresencaPacienteSerializado[];
    page: number;
    limit: number;
    hasMore: boolean;
  }> {
    if (!temFormatoUuid(idPaciente)) {
      throw this.pacienteNaoEncontrado();
    }
    const consulta =
      consultaBruta && typeof consultaBruta === 'object' && !Array.isArray(consultaBruta)
        ? (consultaBruta as Record<string, unknown>)
        : {};
    const { page, limit, fromInstant, toInstant } = interpretarPaginacao(consulta);

    const paciente = await this.prisma.patient.findFirst({
      where: {
        id: idPaciente,
        ...(usuario.role === Perfil.PARTNER
          ? {
              sessions: {
                some: {
                  professionalId: usuario.professionalId,
                  status: { not: EstadoAtendimento.CANCELLED },
                },
              },
            }
          : {}),
      },
      select: { id: true, name: true },
    });

    if (!paciente) {
      throw this.pacienteNaoEncontrado();
    }

    const filtroPresenca: Prisma.SessionWhereInput = {
      patientId: idPaciente,
      status: EstadoAtendimento.COMPLETED,
      ...(fromInstant || toInstant
        ? {
            startsAt: {
              ...(fromInstant ? { gte: fromInstant } : {}),
              ...(toInstant ? { lt: toInstant } : {}),
            },
          }
        : {}),
    };

    const [totalCompleted, registros] = await Promise.all([
      this.prisma.session.count({ where: filtroPresenca }),
      this.prisma.session.findMany({
        where: filtroPresenca,
        include: {
          professional: { select: { id: true, name: true } },
        },
        orderBy: [{ startsAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit + 1,
      }),
    ]);

    const itensPagina = registros.slice(0, limit).map((sessao) => ({
      sessionId: sessao.id,
      patientId: sessao.patientId,
      attendanceDate: formatarDataLocalSessao(sessao.startsAt, sessao.timeZone),
      startsAt: sessao.startsAt.toISOString(),
      endsAt: sessao.endsAt.toISOString(),
      timeZone: sessao.timeZone,
      status: 'COMPLETED' as const,
      professional: sessao.professional,
      packageId: sessao.packageId,
    }));

    return {
      patientId: paciente.id,
      patientName: paciente.name,
      totalCompleted,
      items: itensPagina,
      page,
      limit,
      hasMore: registros.length > limit,
    };
  }

  /**
   * US26 e US23: Resumo semanal separando realizados (COMPLETED), faltas (MISSED) e desmarcações (CANCELLED).
   * A parceira consulta apenas os próprios totais operacionais, sem valores financeiros.
   */
  async obterResumoSemanal(
    usuario: UsuarioAtual,
    consultaBruta: unknown,
  ): Promise<ResumoSemanalOperacional> {
    const consulta =
      consultaBruta && typeof consultaBruta === 'object' && !Array.isArray(consultaBruta)
        ? (consultaBruta as Record<string, unknown>)
        : {};
    const { weekStart, weekEnd, from, to, timeZone, professionalId } =
      interpretarConsultaResumoSemanal(consulta);

    if (
      usuario.role === Perfil.PARTNER &&
      professionalId &&
      professionalId !== usuario.professionalId
    ) {
      throw this.acessoNegado();
    }

    const idProfissionalEfetiva =
      usuario.role === Perfil.PARTNER ? usuario.professionalId : professionalId ?? null;

    const sessoesSemana = await this.prisma.session.findMany({
      where: {
        ...(idProfissionalEfetiva ? { professionalId: idProfissionalEfetiva } : {}),
        startsAt: { lt: to },
        endsAt: { gt: from },
      },
      include: {
        patient: { select: { id: true, name: true } },
      },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });

    const completed = sessoesSemana.filter(
      (s) => s.status === EstadoAtendimento.COMPLETED,
    ).length;
    const missed = sessoesSemana.filter(
      (s) => s.status === EstadoAtendimento.MISSED,
    ).length;
    const cancelled = sessoesSemana.filter(
      (s) => s.status === EstadoAtendimento.CANCELLED,
    ).length;
    const confirmed = sessoesSemana.filter(
      (s) => s.status === EstadoAtendimento.CONFIRMED,
    ).length;

    const mapaAusencias = new Map<
      string,
      { patientId: string; patientName: string; missedCount: number; cancelledCount: number }
    >();

    for (const sessao of sessoesSemana) {
      if (
        sessao.status !== EstadoAtendimento.MISSED &&
        sessao.status !== EstadoAtendimento.CANCELLED
      ) {
        continue;
      }
      const entradaAtual = mapaAusencias.get(sessao.patientId) || {
        patientId: sessao.patientId,
        patientName: sessao.patient.name,
        missedCount: 0,
        cancelledCount: 0,
      };
      if (sessao.status === EstadoAtendimento.MISSED) {
        entradaAtual.missedCount += 1;
      } else {
        entradaAtual.cancelledCount += 1;
      }
      mapaAusencias.set(sessao.patientId, entradaAtual);
    }

    const absentPatients = Array.from(mapaAusencias.values()).sort((a, b) => {
      if (b.missedCount !== a.missedCount) return b.missedCount - a.missedCount;
      if (b.cancelledCount !== a.cancelledCount) return b.cancelledCount - a.cancelledCount;
      return a.patientName.localeCompare(b.patientName);
    });

    return {
      weekStart,
      weekEnd,
      timeZone,
      scope: {
        role: usuario.role,
        professionalId: idProfissionalEfetiva,
      },
      totals: {
        completed,
        missed,
        cancelled,
        confirmed,
        totalScheduled: sessoesSemana.length,
      },
      absentPatients,
    };
  }

  /**
   * US23: Total mensal de atendimentos da profissional parceira (ou da clínica para a administradora),
   * retornando estritamente contagens físicas sem qualquer valor financeiro.
   */
  async obterResumoMensal(
    usuario: UsuarioAtual,
    consultaBruta: unknown,
  ): Promise<ResumoMensalOperacional> {
    const consulta =
      consultaBruta && typeof consultaBruta === 'object' && !Array.isArray(consultaBruta)
        ? (consultaBruta as Record<string, unknown>)
        : {};
    const { month, from, to, timeZone, professionalId } =
      interpretarConsultaResumoMensal(consulta);

    if (
      usuario.role === Perfil.PARTNER &&
      professionalId &&
      professionalId !== usuario.professionalId
    ) {
      throw this.acessoNegado();
    }

    const idProfissionalEfetiva =
      usuario.role === Perfil.PARTNER ? usuario.professionalId : professionalId ?? null;

    const agrupamento = await this.prisma.session.groupBy({
      by: ['status'],
      where: {
        ...(idProfissionalEfetiva ? { professionalId: idProfissionalEfetiva } : {}),
        startsAt: { lt: to },
        endsAt: { gt: from },
      },
      _count: { _all: true },
    });

    const contagemPorStatus = new Map(
      agrupamento.map((item) => [item.status, item._count._all]),
    );
    const completed = contagemPorStatus.get(EstadoAtendimento.COMPLETED) || 0;
    const missed = contagemPorStatus.get(EstadoAtendimento.MISSED) || 0;
    const cancelled = contagemPorStatus.get(EstadoAtendimento.CANCELLED) || 0;
    const confirmed = contagemPorStatus.get(EstadoAtendimento.CONFIRMED) || 0;

    return {
      month,
      timeZone,
      scope: {
        role: usuario.role,
        professionalId: idProfissionalEfetiva,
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

  private pacienteNaoEncontrado() {
    return new NotFoundException({
      error: { code: 'NOT_FOUND', message: 'Paciente não encontrado.', details: [] },
    });
  }

  private acessoNegado() {
    return new ForbiddenException({
      error: { code: 'FORBIDDEN', message: 'Acesso negado.', details: [] },
    });
  }
}
