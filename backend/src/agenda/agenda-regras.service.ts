import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Role as Perfil, Session as Atendimento, SessionStatus as EstadoAtendimento } from '@prisma/client';
import { PrismaService as ServicoPrisma } from '../prisma/prisma.service';
import { ServicoConflitosAgenda } from './agenda-conflitos.service';
import { SessaoSerializada, UsuarioAtual } from './agenda.tipos';
import {
  DetalheCampo,
  erroValidacao,
  fusoValido,
  interpretarInstanteComFuso,
  uuidValido,
} from './agenda.validacao';

@Injectable()
export class ServicoRegrasAgenda {
  constructor(
    private readonly prisma: ServicoPrisma,
    private readonly conflitos: ServicoConflitosAgenda,
  ) {}

  validarDadosCriacao(
    corpo: Record<string, unknown>,
    detalhesIniciais: DetalheCampo[] = [],
  ) {
    const detalhes: DetalheCampo[] = [...detalhesIniciais];
    const idPaciente = corpo.patientId;
    const idProfissional = corpo.professionalId;
    const idPacote = corpo.packageId;
    const fusoHorario = corpo.timeZone;
    const inicio = interpretarInstanteComFuso(corpo.startsAt);
    const fim = interpretarInstanteComFuso(corpo.endsAt);

    if (!uuidValido(idPaciente)) {
      detalhes.push({ field: 'patientId', message: 'Identificador de paciente inválido.' });
    }
    if (!uuidValido(idProfissional)) {
      detalhes.push({ field: 'professionalId', message: 'Identificador de profissional inválido.' });
    }
    if (idPacote !== undefined && idPacote !== null && !uuidValido(idPacote)) {
      detalhes.push({ field: 'packageId', message: 'Identificador de pacote inválido.' });
    }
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
      detalhes.push({ field: 'startsAt', message: 'Não é permitido agendar em uma data ou horário que já passou.' });
    }
    if (!fusoValido(fusoHorario)) {
      detalhes.push({ field: 'timeZone', message: 'Fuso horário IANA inválido.' });
    }

    if (
      detalhes.length > 0 ||
      !uuidValido(idPaciente) ||
      !uuidValido(idProfissional) ||
      !inicio ||
      !fim ||
      !fusoValido(fusoHorario)
    ) {
      throw erroValidacao('Dados inválidos.', detalhes);
    }

    return {
      patientId: idPaciente,
      professionalId: idProfissional,
      packageId: (idPacote as string | null | undefined) ?? null,
      startsAt: inicio,
      endsAt: fim,
      timeZone: fusoHorario,
    };
  }

  async buscarAtendimentoAutorizado(usuario: UsuarioAtual, idAtendimento: string): Promise<Atendimento> {
    const atendimento = await this.prisma.session.findUnique({ where: { id: idAtendimento } });
    if (!atendimento) {
      throw new NotFoundException({ error: { code: 'NOT_FOUND', message: 'Sessão não encontrada.', details: [] } });
    }
    if (usuario.role === Perfil.PARTNER && atendimento.professionalId !== usuario.professionalId) {
      throw this.acessoNegado();
    }
    return atendimento;
  }

  async validarReferencias(idPaciente: string, idProfissional: string, idPacote: string | null) {
    const [paciente, profissional, pacote] = await Promise.all([
      this.prisma.patient.findUnique({ where: { id: idPaciente } }),
      this.prisma.professional.findUnique({ where: { id: idProfissional } }),
      idPacote ? this.prisma.package.findUnique({ where: { id: idPacote } }) : Promise.resolve(null),
    ]);
    const detalhes: DetalheCampo[] = [];
    if (!paciente) detalhes.push({ field: 'patientId', message: 'Paciente não encontrado.' });
    if (!profissional) detalhes.push({ field: 'professionalId', message: 'Profissional não encontrada.' });
    if (idPacote && (!pacote || pacote.patientId !== idPaciente)) {
      detalhes.push({ field: 'packageId', message: 'Pacote inválido para o paciente informado.' });
    }
    if (detalhes.length > 0) {
      throw erroValidacao('Dados inválidos.', detalhes);
    }
  }

  tratarErroPersistencia(erro: unknown): Error {
    const mensagem = erro instanceof Error ? erro.message : String(erro);
    const codigo = (erro as { code?: string; meta?: { code?: string } })?.code;
    const codigoPostgres = (erro as { meta?: { code?: string } })?.meta?.code;

    if (codigo === 'P2034' || codigoPostgres === '40P01') {
      return this.conflitoAtualizacao();
    }
    if (this.conflitos.ehErroRestricaoConflito(erro) || codigo === 'P2002') {
      return this.conflitos.conflitoHorario();
    }
    if (codigoPostgres === '23514' || mensagem.includes('Session_valid_interval_check')) {
      return erroValidacao('Dados inválidos.', [{ field: 'endsAt', message: 'Deve ser posterior ao início.' }]);
    }
    if (codigo === 'P2003') {
      return erroValidacao('Dados inválidos.');
    }
    return erro instanceof Error ? erro : new Error('Erro interno.');
  }

  acessoNegado() {
    return new ForbiddenException({
      error: {
        code: 'FORBIDDEN',
        message: 'Acesso negado.',
        details: [],
      },
    });
  }

  conflitoAtualizacao() {
    return new ConflictException({
      error: { code: 'CONFLICT', message: 'O atendimento foi alterado por outra operação. Atualize os dados e tente novamente.', details: [] },
    });
  }

  serializarAtendimento(atendimento: Atendimento): SessaoSerializada {
    return {
      id: atendimento.id,
      patientId: atendimento.patientId,
      professionalId: atendimento.professionalId,
      packageId: atendimento.packageId,
      seriesId: atendimento.seriesId ?? null,
      startsAt: atendimento.startsAt.toISOString(),
      endsAt: atendimento.endsAt.toISOString(),
      timeZone: atendimento.timeZone,
      status: atendimento.status,
      statusUpdatedAt: atendimento.statusUpdatedAt ? atendimento.statusUpdatedAt.toISOString() : null,
      statusUpdatedById: atendimento.statusUpdatedById ?? null,
    };
  }
}
