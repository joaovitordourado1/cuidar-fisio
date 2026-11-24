import { ConflictException, Injectable } from '@nestjs/common';
import { SessionStatus as EstadoAtendimento } from '@prisma/client';
import { PrismaService as ServicoPrisma } from '../prisma/prisma.service';
import { DetalheConflitoOcorrencia } from './agenda.tipos';

@Injectable()
export class ServicoConflitosAgenda {
  constructor(private readonly prisma: ServicoPrisma) {}

  async verificarConflitos(
    idProfissional: string,
    intervalos: { startsAt: Date; endsAt: Date }[],
    idsAtendimentosExcluidos: string[] = [],
  ) {
    if (intervalos.length === 0) return;

    const inicioMinimo = new Date(Math.min(...intervalos.map((intervalo) => intervalo.startsAt.getTime())));
    const fimMaximo = new Date(Math.max(...intervalos.map((intervalo) => intervalo.endsAt.getTime())));

    const candidatos = await this.prisma.session.findMany({
      where: {
        professionalId: idProfissional,
        ...(idsAtendimentosExcluidos.length > 0 ? { id: { notIn: idsAtendimentosExcluidos } } : {}),
        status: { not: EstadoAtendimento.CANCELLED },
        startsAt: { lt: fimMaximo },
        endsAt: { gt: inicioMinimo },
      },
      orderBy: { startsAt: 'asc' },
      select: { id: true, startsAt: true, endsAt: true },
    });

    const conflitos: DetalheConflitoOcorrencia[] = [];
    for (let indice = 0; indice < intervalos.length; indice++) {
      const destino = intervalos[indice];
      const correspondencia = candidatos.find(
        (existente) => existente.startsAt < destino.endsAt && existente.endsAt > destino.startsAt,
      );
      if (correspondencia) {
        conflitos.push({
          field: intervalos.length > 1 ? `occurrences[${indice}]` : 'startsAt',
          message: `Conflito de horário em ${destino.startsAt.toISOString()}–${destino.endsAt.toISOString()}.`,
          startsAt: destino.startsAt.toISOString(),
          endsAt: destino.endsAt.toISOString(),
          conflictingSessionId: correspondencia.id,
        });
      }
    }

    if (conflitos.length > 0) {
      throw this.conflitoHorario(conflitos);
    }
  }

  ehErroRestricaoConflito(erro: unknown): boolean {
    const mensagem = erro instanceof Error ? erro.message : String(erro);
    const codigoPostgres = (erro as { meta?: { code?: string } })?.meta?.code;
    return (
      codigoPostgres === '23P01' ||
      mensagem.includes('Session_professionalId_interval_excl') ||
      mensagem.includes('23P01')
    );
  }

  conflitoHorario(detalhes: DetalheConflitoOcorrencia[] = []) {
    return new ConflictException({
      error: {
        code: 'SCHEDULE_CONFLICT',
        message:
          detalhes.length > 1
            ? `Conflito de horário em ${detalhes.length} ocorrência(s) da série.`
            : 'Horário indisponível para a profissional.',
        details: detalhes,
      },
    });
  }
}
