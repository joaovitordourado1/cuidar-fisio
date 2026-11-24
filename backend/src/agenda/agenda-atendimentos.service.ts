import { Injectable } from '@nestjs/common';
import { Role as Perfil, SessionStatus as EstadoAtendimento } from '@prisma/client';
import { PrismaService as ServicoPrisma } from '../prisma/prisma.service';
import { ServicoConflitosAgenda } from './agenda-conflitos.service';
import { ServicoRecorrenciasAgenda } from './agenda-recorrencias.service';
import { ServicoRegrasAgenda } from './agenda-regras.service';
import { SessaoSerializada, UsuarioAtual } from './agenda.tipos';
import {
  DetalheCampo,
  erroValidacao,
  fusoValido,
  interpretarConsultaSessoes,
  interpretarEscopoSerie,
  interpretarInstanteComFuso,
  uuidValido,
} from './agenda.validacao';

@Injectable()
export class ServicoAtendimentosAgenda {
  constructor(
    private readonly prisma: ServicoPrisma,
    private readonly regras: ServicoRegrasAgenda,
    private readonly recorrencias: ServicoRecorrenciasAgenda,
    private readonly conflitos: ServicoConflitosAgenda,
  ) {}

  async listarAtendimentos(usuario: UsuarioAtual, consultaBruta: unknown) {
    const consulta = consultaBruta && typeof consultaBruta === 'object' && !Array.isArray(consultaBruta)
      ? (consultaBruta as Record<string, unknown>)
      : {};
    const { from: inicio, to: fim, professionalId: idProfissional, patientId: idPaciente, seriesId: idSerie, status } = interpretarConsultaSessoes(consulta);

    if (usuario.role === Perfil.PARTNER && idProfissional && idProfissional !== usuario.professionalId) {
      throw this.regras.acessoNegado();
    }

    const idProfissionalEfetiva = usuario.role === Perfil.PARTNER ? usuario.professionalId : idProfissional;

    const atendimentos = await this.prisma.session.findMany({
      where: {
        ...(idProfissionalEfetiva ? { professionalId: idProfissionalEfetiva } : {}),
        ...(idPaciente ? { patientId: idPaciente } : {}),
        ...(idSerie ? { seriesId: idSerie } : {}),
        ...(status ? { status: status as EstadoAtendimento } : {}),
        startsAt: { lt: fim },
        endsAt: { gt: inicio },
      },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });

    return { items: atendimentos.map((sessao) => this.regras.serializarAtendimento(sessao)) };
  }

  async criarAtendimento(
    usuario: UsuarioAtual,
    entrada: unknown,
  ): Promise<SessaoSerializada | (SessaoSerializada & { seriesId: string; items: SessaoSerializada[] })> {
    if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada)) {
      throw erroValidacao('Dados inválidos.');
    }
    const corpo = entrada as Record<string, unknown>;

    if (corpo.repeatMonths !== undefined && corpo.repeatMonths !== null && corpo.repeatMonths !== 0) {
      const resultadoSerie = await this.recorrencias.criarSerieRecorrente(usuario, corpo);
      const primeiro = resultadoSerie.items[0];
      return {
        ...primeiro,
        seriesId: resultadoSerie.seriesId,
        items: resultadoSerie.items,
      };
    }

    const validado = this.regras.validarDadosCriacao(corpo);

    if (usuario.role === Perfil.PARTNER && validado.professionalId !== usuario.professionalId) {
      throw this.regras.acessoNegado();
    }

    await this.regras.validarReferencias(validado.patientId, validado.professionalId, validado.packageId);
    await this.conflitos.verificarConflitos(validado.professionalId, [
      { startsAt: validado.startsAt, endsAt: validado.endsAt },
    ]);

    const agora = new Date();
    try {
      const criado = await this.prisma.session.create({
        data: {
          patientId: validado.patientId,
          professionalId: validado.professionalId,
          packageId: validado.packageId,
          startsAt: validado.startsAt,
          endsAt: validado.endsAt,
          timeZone: validado.timeZone,
          status: EstadoAtendimento.CONFIRMED,
          statusUpdatedAt: agora,
          statusUpdatedById: usuario.professionalId,
          statusChanges: {
            create: {
              previousStatus: null,
              newStatus: EstadoAtendimento.CONFIRMED,
              changedById: usuario.professionalId,
              changedAt: agora,
            },
          },
        },
      });
      return this.regras.serializarAtendimento(criado);
    } catch (erro) {
      throw this.regras.tratarErroPersistencia(erro);
    }
  }

  async remarcarAtendimento(
    usuario: UsuarioAtual,
    idAtendimento: string,
    entrada: unknown,
  ): Promise<SessaoSerializada | (SessaoSerializada & { updatedItems: SessaoSerializada[] })> {
    if (!uuidValido(idAtendimento)) {
      throw erroValidacao('Dados inválidos.', [{ field: 'sessionId', message: 'Identificador de sessão inválido.' }]);
    }
    if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada)) {
      throw erroValidacao('Dados inválidos.');
    }
    const corpo = entrada as Record<string, unknown>;
    const detalhes: DetalheCampo[] = [];

    const inicio = interpretarInstanteComFuso(corpo.startsAt);
    const fim = interpretarInstanteComFuso(corpo.endsAt);

    if (!inicio) {
      detalhes.push({ field: 'startsAt', message: 'Informe um instante RFC 3339 válido com fuso horário.' });
    }
    if (!fim) {
      detalhes.push({ field: 'endsAt', message: 'Informe um instante RFC 3339 válido com fuso horário.' });
    }
    if (inicio && fim && fim <= inicio) {
      detalhes.push({ field: 'endsAt', message: 'Deve ser posterior ao início.' });
    }
    if (inicio && inicio.getTime() < Date.now()) {
      detalhes.push({ field: 'startsAt', message: 'Não é permitido remarcar para uma data ou horário que já passou.' });
    }

    let proximoFuso: string | undefined;
    if (corpo.timeZone !== undefined) {
      if (!fusoValido(corpo.timeZone)) {
        detalhes.push({ field: 'timeZone', message: 'Fuso horário IANA inválido.' });
      } else {
        proximoFuso = corpo.timeZone;
      }
    }

    let proximoIdProfissional: string | undefined;
    if (corpo.professionalId !== undefined) {
      if (!uuidValido(corpo.professionalId)) {
        detalhes.push({ field: 'professionalId', message: 'Identificador de profissional inválido.' });
      } else {
        proximoIdProfissional = corpo.professionalId;
      }
    }

    const escopo = interpretarEscopoSerie(corpo.scope);
    if (!escopo) {
      detalhes.push({
        field: 'scope',
        message: 'Alcance inválido. Use SINGLE, THIS_AND_FUTURE ou ALL.',
      });
    }

    if (detalhes.length > 0 || !inicio || !fim || !escopo) {
      throw erroValidacao('Dados inválidos.', detalhes);
    }

    const existente = await this.regras.buscarAtendimentoAutorizado(usuario, idAtendimento);
    if (existente.status !== EstadoAtendimento.CONFIRMED) {
      throw erroValidacao('Atendimento já encerrado não pode ser remarcado.', [
        { field: 'status', message: 'Sessões com status Realizado, Faltou ou Desmarcado não podem ser alteradas.' },
      ]);
    }
    const idProfissionalDestino = proximoIdProfissional ?? existente.professionalId;
    const fusoEfetivo = proximoFuso ?? existente.timeZone;

    if (usuario.role === Perfil.PARTNER && idProfissionalDestino !== usuario.professionalId) {
      throw this.regras.acessoNegado();
    }

    if (escopo !== 'SINGLE' && usuario.role !== Perfil.ADMIN) {
      throw this.regras.acessoNegado();
    }

    if (proximoIdProfissional && proximoIdProfissional !== existente.professionalId) {
      const profissionalDestino = await this.prisma.professional.findUnique({ where: { id: proximoIdProfissional } });
      if (!profissionalDestino) {
        throw erroValidacao('Dados inválidos.', [{ field: 'professionalId', message: 'Profissional não encontrada.' }]);
      }
    }

    if (escopo === 'SINGLE' || !existente.seriesId) {
      await this.conflitos.verificarConflitos(
        idProfissionalDestino,
        [{ startsAt: inicio, endsAt: fim }],
        [existente.id],
      );

      try {
        const atualizado = await this.prisma.$transaction(async (transacao) => {
          const resultado = await transacao.session.updateMany({
            where: {
              id: existente.id, status: EstadoAtendimento.CONFIRMED, professionalId: existente.professionalId,
              startsAt: existente.startsAt, endsAt: existente.endsAt
            },
            data: { startsAt: inicio, endsAt: fim, timeZone: fusoEfetivo, professionalId: idProfissionalDestino },
          });
          if (resultado.count !== 1) throw this.regras.conflitoAtualizacao();
          return transacao.session.findUniqueOrThrow({ where: { id: existente.id } });
        });
        return this.regras.serializarAtendimento(atualizado);
      } catch (erro) {
        throw this.regras.tratarErroPersistencia(erro);
      }
    }

    return this.recorrencias.remarcarOcorrenciasDaSerie(
      existente,
      escopo,
      inicio,
      fim,
      fusoEfetivo,
      idProfissionalDestino,
    );
  }
}
