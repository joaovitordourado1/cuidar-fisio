import { Injectable } from '@nestjs/common';
import { Role as Perfil, SessionStatus as EstadoAtendimento } from '@prisma/client';
import { ServicoPacotes } from '../pacotes/pacotes.service';
import { ServicoPrisma } from '../prisma/prisma.service';
import { ServicoRecorrenciasAgenda } from './agenda-recorrencias.service';
import { ServicoRegrasAgenda } from './agenda-regras.service';
import { AlteracaoStatusSerializada, SessaoSerializada, UsuarioAtual } from './agenda.tipos';
import {
  erroValidacao,
  interpretarEscopoSerie,
  uuidValido,
} from './agenda.validacao';

@Injectable()
export class ServicoFrequenciaAgenda {
  constructor(
    private readonly prisma: ServicoPrisma,
    private readonly regras: ServicoRegrasAgenda,
    private readonly recorrencias: ServicoRecorrenciasAgenda,
    private readonly pacotes: ServicoPacotes,
  ) {}

  async listarHistoricoStatus(usuario: UsuarioAtual, idAtendimento: string): Promise<{ items: AlteracaoStatusSerializada[] }> {
    if (!uuidValido(idAtendimento)) {
      throw erroValidacao('Dados inválidos.', [{ field: 'sessionId', message: 'Identificador de sessão inválido.' }]);
    }
    const existente = await this.regras.buscarAtendimentoAutorizado(usuario, idAtendimento);
    const alteracoes = await this.prisma.sessionStatusChange.findMany({
      where: { sessionId: existente.id },
      include: { changedBy: { select: { id: true, name: true, role: true } } },
      orderBy: [{ changedAt: 'asc' }, { id: 'asc' }],
    });

    return {
      items: alteracoes.map((alteracao) => ({
        id: alteracao.id,
        sessionId: alteracao.sessionId,
        previousStatus: alteracao.previousStatus,
        newStatus: alteracao.newStatus,
        changedById: alteracao.changedById,
        changedBy: alteracao.changedBy,
        changedAt: alteracao.changedAt.toISOString(),
      })),
    };
  }

  async alterarStatus(
    usuario: UsuarioAtual,
    idAtendimento: string,
    entrada: unknown,
  ): Promise<SessaoSerializada | (SessaoSerializada & { updatedItems: SessaoSerializada[] })> {
    if (!uuidValido(idAtendimento)) {
      throw erroValidacao('Dados inválidos.', [{ field: 'sessionId', message: 'Identificador de sessão inválido.' }]);
    }
    if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada)) {
      throw erroValidacao('Dados inválidos.', [{ field: 'status', message: 'Status inválido.' }]);
    }
    const { status, scope: escopoBruto, correction: correcaoBruta } = entrada as Record<string, unknown>;
    const statusValidos = Object.values(EstadoAtendimento) as string[];
    if (typeof status !== 'string' || !statusValidos.includes(status)) {
      throw erroValidacao('Dados inválidos.', [{ field: 'status', message: 'Status de sessão inválido.' }]);
    }
    if (correcaoBruta !== undefined && typeof correcaoBruta !== 'boolean') {
      throw erroValidacao('Dados inválidos.', [{ field: 'correction', message: 'O indicador de correção deve ser booleano.' }]);
    }

    const escopo = interpretarEscopoSerie(escopoBruto);
    if (!escopo) {
      throw erroValidacao('Dados inválidos.', [
        { field: 'scope', message: 'Alcance inválido. Use SINGLE, THIS_AND_FUTURE ou ALL.' },
      ]);
    }

    const existente = await this.regras.buscarAtendimentoAutorizado(usuario, idAtendimento);
    const proximoStatus = status as EstadoAtendimento;

    // Salvar o mesmo status que já está registrado na sessão é idempotente e não duplica débito nem auditoria
    if (existente.status === proximoStatus && correcaoBruta === true) {
      return this.regras.serializarAtendimento(existente);
    }

    if (existente.status !== EstadoAtendimento.CONFIRMED) {
      const ehCorrecaoAdministrativa = correcaoBruta === true && usuario.role === Perfil.ADMIN;
      if (!ehCorrecaoAdministrativa) {
        throw erroValidacao('Atendimento já encerrado (Realizado, Faltou ou Desmarcado) não pode ter o status alterado.', [
          { field: 'status', message: 'Sessões com status Realizado, Faltou ou Desmarcado não podem mais ser alteradas.' },
        ]);
      }
      if (escopo !== 'SINGLE') {
        throw erroValidacao('Dados inválidos.', [
          { field: 'scope', message: 'A correção de status deve ser aplicada individualmente (SINGLE).' },
        ]);
      }
    }

    if (escopo !== 'SINGLE' && existente.seriesId) {
      if (usuario.role !== Perfil.ADMIN) {
        throw this.regras.acessoNegado();
      }
      if (proximoStatus !== EstadoAtendimento.CANCELLED) {
        throw erroValidacao('Dados inválidos.', [
          { field: 'status', message: 'Alteração de status em série é permitida apenas para cancelamento (CANCELLED).' },
        ]);
      }
      return this.recorrencias.cancelarOcorrenciasDaSerie(usuario, existente, escopo);
    }

    if (existente.status === proximoStatus) {
      return this.regras.serializarAtendimento(existente);
    }

    const agora = new Date();
    try {
      const atualizado = await this.prisma.$transaction(async (transacao) => {
        // Confere o status atual e a profissional na gravação, evitando duas transições a partir do mesmo estado.
        const resultado = await transacao.session.updateMany({
          where: { id: existente.id, status: existente.status, professionalId: existente.professionalId },
          data: { status: proximoStatus, statusUpdatedAt: agora, statusUpdatedById: usuario.professionalId },
        });
        if (resultado.count !== 1) throw this.regras.conflitoAtualizacao();
        await transacao.sessionStatusChange.create({
          data: {
            sessionId: existente.id, previousStatus: existente.status, newStatus: proximoStatus,
            changedById: usuario.professionalId, changedAt: agora
          },
        });
        await this.pacotes.sincronizarConsumoNaTransacao(
          transacao,
          existente,
          proximoStatus,
          usuario.professionalId,
          agora,
        );
        return transacao.session.findUniqueOrThrow({ where: { id: existente.id } });
      });
      return this.regras.serializarAtendimento(atualizado);
    } catch (erro) {
      throw this.regras.tratarErroPersistencia(erro);
    }
  }

  async cancelarAtendimento(usuario: UsuarioAtual, idAtendimento: string, corpoBruto?: unknown) {
    const escopo =
      corpoBruto && typeof corpoBruto === 'object' && !Array.isArray(corpoBruto)
        ? (corpoBruto as Record<string, unknown>).scope
        : undefined;
    return this.alterarStatus(usuario, idAtendimento, { status: EstadoAtendimento.CANCELLED, scope: escopo });
  }
}
