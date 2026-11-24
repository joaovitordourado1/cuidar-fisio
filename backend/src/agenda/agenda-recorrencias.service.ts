import { Injectable } from '@nestjs/common';
import { Role as Perfil, Session as Atendimento, SessionStatus as EstadoAtendimento } from '@prisma/client';
import { PrismaService as ServicoPrisma } from '../prisma/prisma.service';
import { ServicoConflitosAgenda } from './agenda-conflitos.service';
import { ServicoRegrasAgenda } from './agenda-regras.service';
import { ResultadoSerieSerializado, SessaoSerializada, UsuarioAtual } from './agenda.tipos';
import {
  DetalheCampo,
  EscopoEdicaoSerie,
  deslocarOcorrenciaNoFuso,
  erroValidacao,
  gerarIntervalosSemanais,
  mesesRepeticaoValidos,
} from './agenda.validacao';

@Injectable()
export class ServicoRecorrenciasAgenda {
  constructor(
    private readonly prisma: ServicoPrisma,
    private readonly regras: ServicoRegrasAgenda,
    private readonly conflitos: ServicoConflitosAgenda,
  ) {}

  async criarSerieRecorrente(usuario: UsuarioAtual, entrada: unknown): Promise<ResultadoSerieSerializado> {
    if (usuario.role !== Perfil.ADMIN) {
      throw this.regras.acessoNegado();
    }
    if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada)) {
      throw erroValidacao('Dados inválidos.');
    }
    const corpo = entrada as Record<string, unknown>;
    const mesesRepeticao = corpo.repeatMonths;
    const detalhesIniciais: DetalheCampo[] = [];

    if (!mesesRepeticaoValidos(mesesRepeticao)) {
      detalhesIniciais.push({
        field: 'repeatMonths',
        message: 'A repetição semanal deve ser de 1, 2 ou 3 meses.',
      });
    }

    const validado = this.regras.validarDadosCriacao(corpo, detalhesIniciais);
    const mesesValidos = mesesRepeticao as 1 | 2 | 3;

    await this.regras.validarReferencias(validado.patientId, validado.professionalId, validado.packageId);

    const intervalos = gerarIntervalosSemanais(
      validado.startsAt,
      validado.endsAt,
      validado.timeZone,
      mesesValidos,
    );
    const duracaoMinutos = Math.round(
      (validado.endsAt.getTime() - validado.startsAt.getTime()) / 60000,
    );

    await this.conflitos.verificarConflitos(validado.professionalId, intervalos);

    const agora = new Date();
    try {
      const criado = await this.prisma.$transaction(async (transacao) => {
        const serie = await transacao.sessionSeries.create({
          data: {
            patientId: validado.patientId,
            professionalId: validado.professionalId,
            packageId: validado.packageId,
            repeatMonths: mesesValidos,
            durationMinutes: duracaoMinutos,
            timeZone: validado.timeZone,
          },
        });

        const atendimentos: Atendimento[] = [];
        for (const intervalo of intervalos) {
          const item = await transacao.session.create({
            data: {
              patientId: validado.patientId,
              professionalId: validado.professionalId,
              packageId: validado.packageId,
              seriesId: serie.id,
              startsAt: intervalo.startsAt,
              endsAt: intervalo.endsAt,
              timeZone: validado.timeZone,
              status: EstadoAtendimento.CONFIRMED,
              statusUpdatedAt: agora,
              statusUpdatedById: usuario.professionalId,
            },
          });
          await transacao.sessionStatusChange.create({
            data: {
              sessionId: item.id,
              previousStatus: null,
              newStatus: EstadoAtendimento.CONFIRMED,
              changedById: usuario.professionalId,
              changedAt: agora,
            },
          });
          atendimentos.push(item);
        }

        return { series: serie, sessions: atendimentos };
      });

      return {
        seriesId: criado.series.id,
        repeatMonths: criado.series.repeatMonths,
        items: criado.sessions.map((sessao) => this.regras.serializarAtendimento(sessao)),
      };
    } catch (erro) {
      if (this.conflitos.ehErroRestricaoConflito(erro)) {
        await this.conflitos.verificarConflitos(validado.professionalId, intervalos);
      }
      throw this.regras.tratarErroPersistencia(erro);
    }
  }

  async remarcarOcorrenciasDaSerie(
    ancora: Atendimento,
    escopo: Exclude<EscopoEdicaoSerie, 'SINGLE'>,
    novoInicioAncora: Date,
    novoFimAncora: Date,
    fusoEfetivo: string,
    idProfissionalDestino: string,
  ): Promise<SessaoSerializada & { updatedItems: SessaoSerializada[] }> {
    const agora = new Date();
    const atendimentosDaSerie = await this.prisma.session.findMany({
      where: { seriesId: ancora.seriesId! },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });

    this.validarAncoraAtual(ancora, atendimentosDaSerie);

    const atendimentosEditaveis = atendimentosDaSerie.filter((atendimento) => {
      if (atendimento.status !== EstadoAtendimento.CONFIRMED) {
        return false;
      }
      if (atendimento.id === ancora.id) {
        return true;
      }
      if (escopo === 'THIS_AND_FUTURE') {
        return atendimento.startsAt >= ancora.startsAt;
      }
      const limiteInicial = ancora.startsAt < agora ? ancora.startsAt : agora;
      return atendimento.startsAt >= limiteInicial;
    });

    if (atendimentosEditaveis.length === 0) {
      throw erroValidacao(
        'Atendimentos históricos ou encerrados não podem ser reescritos em série.',
        [{ field: 'scope', message: 'Nenhuma ocorrência editável encontrada no alcance selecionado.' }],
      );
    }

    const alteracoesPlanejadas = atendimentosEditaveis.map((atendimento) => {
      const deslocado = deslocarOcorrenciaNoFuso(
        atendimento.startsAt,
        ancora.startsAt,
        novoInicioAncora,
        novoFimAncora,
        fusoEfetivo,
      );
      return {
        id: atendimento.id,
        startsAt: deslocado.startsAt,
        endsAt: deslocado.endsAt,
        inicioAnterior: atendimento.startsAt,
        fimAnterior: atendimento.endsAt,
        profissionalAnterior: atendimento.professionalId,
      };
    });

    const idsEditaveis = alteracoesPlanejadas.map((alteracao) => alteracao.id);
    await this.conflitos.verificarConflitos(
      idProfissionalDestino,
      alteracoesPlanejadas.map((alteracao) => ({ startsAt: alteracao.startsAt, endsAt: alteracao.endsAt })),
      idsEditaveis,
    );

    const novaDuracaoMinutos = Math.round(
      (novoFimAncora.getTime() - novoInicioAncora.getTime()) / 60000,
    );

    try {
      const listaAtualizada = await this.prisma.$transaction(async (transacao) => {
        await transacao.sessionSeries.update({
          where: { id: ancora.seriesId! },
          data: {
            professionalId: idProfissionalDestino,
            timeZone: fusoEfetivo,
            durationMinutes: novaDuracaoMinutos,
          },
        });

        const diferencaMs = novoInicioAncora.getTime() - ancora.startsAt.getTime();
        const alteracoesOrdenadas =
          diferencaMs >= 0 ? [...alteracoesPlanejadas].reverse() : [...alteracoesPlanejadas];

        // Se qualquer ocorrência mudou desde a leitura, a transação reverte a série inteira.
        for (const item of alteracoesOrdenadas) {
          const resultado = await transacao.session.updateMany({
            where: {
              id: item.id, status: EstadoAtendimento.CONFIRMED, startsAt: item.inicioAnterior,
              endsAt: item.fimAnterior, professionalId: item.profissionalAnterior
            },
            data: {
              startsAt: item.startsAt,
              endsAt: item.endsAt,
              timeZone: fusoEfetivo,
              professionalId: idProfissionalDestino,
            },
          });
          if (resultado.count !== 1) throw this.regras.conflitoAtualizacao();
        }

        return transacao.session.findMany({
          where: { id: { in: idsEditaveis } },
          orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
        });
      });

      const listaSerializada = listaAtualizada.map((sessao) => this.regras.serializarAtendimento(sessao));
      const ancoraSerializada =
        listaSerializada.find((sessao) => sessao.id === ancora.id) || listaSerializada[0];

      return {
        ...ancoraSerializada,
        updatedItems: listaSerializada,
      };
    } catch (erro) {
      if (this.conflitos.ehErroRestricaoConflito(erro)) {
        await this.conflitos.verificarConflitos(
          idProfissionalDestino,
          alteracoesPlanejadas.map((alteracao) => ({ startsAt: alteracao.startsAt, endsAt: alteracao.endsAt })),
          idsEditaveis,
        );
      }
      throw this.regras.tratarErroPersistencia(erro);
    }
  }

  async cancelarOcorrenciasDaSerie(
    usuario: UsuarioAtual,
    ancora: Atendimento,
    escopo: Exclude<EscopoEdicaoSerie, 'SINGLE'>,
  ): Promise<SessaoSerializada & { updatedItems: SessaoSerializada[] }> {
    const agora = new Date();
    const atendimentosDaSerie = await this.prisma.session.findMany({
      where: { seriesId: ancora.seriesId! },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });

    this.validarAncoraAtual(ancora, atendimentosDaSerie);

    const cancelaveis = atendimentosDaSerie.filter((atendimento) => {
      if (atendimento.status !== EstadoAtendimento.CONFIRMED) return false;
      if (atendimento.id === ancora.id) return true;
      if (escopo === 'THIS_AND_FUTURE') {
        return atendimento.startsAt >= ancora.startsAt;
      }
      const limiteInicial = ancora.startsAt < agora ? ancora.startsAt : agora;
      return atendimento.startsAt >= limiteInicial;
    });

    const idsDestino = cancelaveis.map((sessao) => sessao.id);
    if (idsDestino.length > 0) {
      try {
        await this.prisma.$transaction(async (transacao) => {
          for (const sessao of cancelaveis) {
            const resultado = await transacao.session.updateMany({
              where: {
                id: sessao.id, status: EstadoAtendimento.CONFIRMED, startsAt: sessao.startsAt,
                endsAt: sessao.endsAt, professionalId: sessao.professionalId,
              },
              data: { status: EstadoAtendimento.CANCELLED, statusUpdatedAt: agora, statusUpdatedById: usuario.professionalId },
            });
            if (resultado.count !== 1) throw this.regras.conflitoAtualizacao();
          }
          await transacao.sessionStatusChange.createMany({
            data: cancelaveis.map((sessao) => ({
              sessionId: sessao.id,
              previousStatus: sessao.status,
              newStatus: EstadoAtendimento.CANCELLED,
              changedById: usuario.professionalId,
              changedAt: agora,
            })),
          });
        });
      } catch (erro) {
        throw this.regras.tratarErroPersistencia(erro);
      }
    }

    const atendimentosAtualizados = await this.prisma.session.findMany({
      where: { id: { in: idsDestino.length > 0 ? idsDestino : [ancora.id] } },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });

    const listaSerializada = atendimentosAtualizados.map((sessao) => this.regras.serializarAtendimento(sessao));
    const ancoraSerializada =
      listaSerializada.find((sessao) => sessao.id === ancora.id) || listaSerializada[0];

    return {
      ...ancoraSerializada,
      updatedItems: listaSerializada,
    };
  }

  private validarAncoraAtual(ancora: Atendimento, sessoes: Atendimento[]) {
    const atual = sessoes.find((sessao) => sessao.id === ancora.id);
    if (!atual || atual.status !== EstadoAtendimento.CONFIRMED || atual.professionalId !== ancora.professionalId ||
      atual.startsAt.getTime() !== ancora.startsAt.getTime() || atual.endsAt.getTime() !== ancora.endsAt.getTime()) {
      throw this.regras.conflitoAtualizacao();
    }
  }
}
