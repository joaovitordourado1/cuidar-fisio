import type { Dispatch, SetStateAction } from 'react';
import type { DadosFormularioSessao, DetalheErroApi, EscopoEdicaoSerie, ProfissionalAutenticado, SessaoApi, StatusSessao } from '../types/agenda';
import { ErroClienteApi } from '../lib/api';
import { extrairDataCivilLocal, extrairHorarioLocal, montarOcorrenciasSemanaisLocais, temSobreposicaoIntervalos } from '../lib/date-time';

interface EstadoAgendaLocal {
  sessoes: SessaoApi[];
  usuarioAtual: ProfissionalAutenticado;
  definirSessoes: Dispatch<SetStateAction<SessaoApi[]>>;
  definirDataSelecionada: (data: string) => void;
  mostrarAviso: (mensagem: string) => void;
}

export function salvarAgendamentoLocal(
  dadosEnvio: DadosFormularioSessao,
  { sessoes, usuarioAtual, definirSessoes, definirDataSelecionada, mostrarAviso }: EstadoAgendaLocal,
) {
  if (usuarioAtual.role === 'PARTNER' && dadosEnvio.professionalId !== usuarioAtual.id) {
    throw new Error('Acesso negado: você só pode alterar a própria agenda.');
  }

  const inicioUtc = new Date(dadosEnvio.startsAt).toISOString();
  const fimUtc = new Date(dadosEnvio.endsAt).toISOString();

  if (!dadosEnvio.sessionId && dadosEnvio.repeatMonths && dadosEnvio.repeatMonths > 0) {
    if (usuarioAtual.role !== 'ADMIN') {
      throw new Error('Apenas a administradora pode criar séries recorrentes.');
    }
    const dataCivil = extrairDataCivilLocal(inicioUtc, dadosEnvio.timeZone);
    const horarioInicio = extrairHorarioLocal(inicioUtc, dadosEnvio.timeZone);
    const horarioFim = extrairHorarioLocal(fimUtc, dadosEnvio.timeZone);
    const ocorrencias = montarOcorrenciasSemanaisLocais(
      dataCivil,
      horarioInicio,
      horarioFim,
      dadosEnvio.repeatMonths as 1 | 2 | 3,
    );

    const conflitos: DetalheErroApi[] = [];
    ocorrencias.forEach((ocorrencia, indice) => {
      const correspondencia = sessoes.find(
        (s) =>
          s.professionalId === dadosEnvio.professionalId &&
          s.status !== 'CANCELLED' &&
          temSobreposicaoIntervalos(ocorrencia.startsAt, ocorrencia.endsAt, s.startsAt, s.endsAt),
      );
      if (correspondencia) {
        conflitos.push({
          field: `occurrences[${indice}]`,
          message: 'Conflito de horário.',
          startsAt: ocorrencia.startsAt,
          endsAt: ocorrencia.endsAt,
          conflictingSessionId: correspondencia.id,
        });
      }
    });

    if (conflitos.length > 0) {
      throw new ErroClienteApi(409, {
        error: {
          code: 'SCHEDULE_CONFLICT',
          message: `Conflito de horário em ${conflitos.length} ocorrência(s) da série.`,
          details: conflitos,
        },
      });
    }

    const idSerie = crypto.randomUUID();
    const listaCriada: SessaoApi[] = ocorrencias.map((ocorrencia) => ({
      id: crypto.randomUUID(),
      patientId: dadosEnvio.patientId,
      professionalId: dadosEnvio.professionalId,
      packageId: dadosEnvio.packageId ?? null,
      seriesId: idSerie,
      startsAt: ocorrencia.startsAt,
      endsAt: ocorrencia.endsAt,
      timeZone: dadosEnvio.timeZone,
      status: 'CONFIRMED',
    }));
    definirSessoes((anterior) => [...anterior, ...listaCriada]);
    definirDataSelecionada(dataCivil);
    mostrarAviso(`Série semanal criada com ${listaCriada.length} ocorrências.`);
    return;
  }

  if (dadosEnvio.sessionId) {
    const ancora = sessoes.find((s) => s.id === dadosEnvio.sessionId);
    if (!ancora) return;
    const escopo = dadosEnvio.scope || 'SINGLE';

    if (escopo !== 'SINGLE' && ancora.seriesId) {
      const diferencaMs = new Date(inicioUtc).getTime() - new Date(ancora.startsAt).getTime();
      const duracaoMs = new Date(fimUtc).getTime() - new Date(inicioUtc).getTime();
      const destinos = sessoes.filter((s) => {
        if (s.seriesId !== ancora.seriesId || s.status !== 'CONFIRMED') return false;
        if (s.id === ancora.id) return true;
        if (escopo === 'THIS_AND_FUTURE') return s.startsAt >= ancora.startsAt;
        return true;
      });
      const idsDestino = new Set(destinos.map((t) => t.id));
      const conflitos: DetalheErroApi[] = [];

      const deslocado = destinos.map((t) => {
        const novoInicio = new Date(new Date(t.startsAt).getTime() + diferencaMs).toISOString();
        const novoFim = new Date(new Date(novoInicio).getTime() + duracaoMs).toISOString();
        const correspondencia = sessoes.find(
          (outro) =>
            !idsDestino.has(outro.id) &&
            outro.professionalId === dadosEnvio.professionalId &&
            outro.status !== 'CANCELLED' &&
            temSobreposicaoIntervalos(novoInicio, novoFim, outro.startsAt, outro.endsAt),
        );
        if (correspondencia) {
          conflitos.push({
            field: 'startsAt',
            message: 'Conflito de horário.',
            startsAt: novoInicio,
            endsAt: novoFim,
            conflictingSessionId: correspondencia.id,
          });
        }
        return { id: t.id, startsAt: novoInicio, endsAt: novoFim };
      });

      if (conflitos.length > 0) {
        throw new ErroClienteApi(409, {
          error: {
            code: 'SCHEDULE_CONFLICT',
            message: `Conflito de horário em ${conflitos.length} ocorrência(s) da série.`,
            details: conflitos,
          },
        });
      }

      const mapaDeslocamentos = new Map(deslocado.map((item) => [item.id, item]));
      definirSessoes((anterior) =>
        anterior.map((s) => {
          const up = mapaDeslocamentos.get(s.id);
          return up
            ? {
                ...s,
                professionalId: dadosEnvio.professionalId,
                startsAt: up.startsAt,
                endsAt: up.endsAt,
                timeZone: dadosEnvio.timeZone,
              }
            : s;
        }),
      );
      definirDataSelecionada(extrairDataCivilLocal(inicioUtc, dadosEnvio.timeZone));
      mostrarAviso(`${deslocado.length} ocorrências da série remarcadas.`);
      return;
    }
  }

  const conflito = sessoes.find(
    (s) =>
      s.id !== dadosEnvio.sessionId &&
      s.professionalId === dadosEnvio.professionalId &&
      s.status !== 'CANCELLED' &&
      temSobreposicaoIntervalos(inicioUtc, fimUtc, s.startsAt, s.endsAt),
  );
  if (conflito) {
    throw new Error('Horário indisponível para a profissional.');
  }

  if (dadosEnvio.sessionId) {
    definirSessoes((anterior) =>
      anterior.map((s) =>
        s.id === dadosEnvio.sessionId
          ? {
              ...s,
              professionalId: dadosEnvio.professionalId,
              startsAt: inicioUtc,
              endsAt: fimUtc,
              timeZone: dadosEnvio.timeZone,
            }
          : s,
      ),
    );
    mostrarAviso('Horário remarcado.');
  } else {
    const criado: SessaoApi = {
      id: crypto.randomUUID(),
      patientId: dadosEnvio.patientId,
      professionalId: dadosEnvio.professionalId,
      packageId: dadosEnvio.packageId ?? null,
      seriesId: null,
      startsAt: inicioUtc,
      endsAt: fimUtc,
      timeZone: dadosEnvio.timeZone,
      status: 'CONFIRMED',
    };
    definirSessoes((anterior) => [...anterior, criado]);
    mostrarAviso('Agendamento criado.');
  }
  definirDataSelecionada(extrairDataCivilLocal(inicioUtc, dadosEnvio.timeZone));
}

export function alterarStatusLocal(
  idSessao: string,
  proximoStatus: StatusSessao,
  escopo: EscopoEdicaoSerie,
  { sessoes, usuarioAtual, definirSessoes, mostrarAviso }: EstadoAgendaLocal,
  correcao = false,
) {
  const destino = sessoes.find((s) => s.id === idSessao);
  if (!destino) return;

  if (destino.status !== 'CONFIRMED' && !(correcao && usuarioAtual.role === 'ADMIN')) {
    throw new Error('Atendimento já encerrado (Realizado, Faltou ou Desmarcado) não pode mais ser alterado.');
  }

  if (usuarioAtual.role === 'PARTNER' && destino.professionalId !== usuarioAtual.id) {
    throw new Error('Acesso negado: você só pode alterar a própria agenda.');
  }

  const agoraIso = new Date().toISOString();

  if (escopo !== 'SINGLE' && destino.seriesId && proximoStatus === 'CANCELLED') {
    definirSessoes((anterior) =>
      anterior.map((s) => {
        if (s.seriesId !== destino.seriesId || s.status !== 'CONFIRMED') return s;
        if (escopo === 'THIS_AND_FUTURE' && s.startsAt < destino.startsAt) return s;
        return {
          ...s,
          status: 'CANCELLED',
          statusUpdatedAt: agoraIso,
          statusUpdatedById: usuarioAtual.id,
        };
      }),
    );
    mostrarAviso('Ocorrências da série canceladas.');
    return;
  }

  definirSessoes((anterior) =>
    anterior.map((s) =>
      s.id === idSessao
        ? {
            ...s,
            status: proximoStatus,
            statusUpdatedAt: agoraIso,
            statusUpdatedById: usuarioAtual.id,
          }
        : s,
    ),
  );
  mostrarAviso('Status atualizado.');
}
