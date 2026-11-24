import { BadRequestException } from '@nestjs/common';

export interface DetalheCampo {
  field: string;
  message: string;
  startsAt?: string;
  endsAt?: string;
  conflictingSessionId?: string;
}

export type EscopoEdicaoSerie = 'SINGLE' | 'THIS_AND_FUTURE' | 'ALL';

const PADRAO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PADRAO_RFC3339_COM_FUSO = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;
const PADRAO_DATA_CIVIL = /^(\d{4})-(\d{2})-(\d{2})$/;
const FUSO_PADRAO = 'America/Fortaleza';

export function erroValidacao(mensagem: string, detalhes: DetalheCampo[] = []): BadRequestException {
  return new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: mensagem, details: detalhes } });
}

export function uuidValido(valor: unknown): valor is string {
  return typeof valor === 'string' && PADRAO_UUID.test(valor);
}

export function fusoValido(valor: unknown): valor is string {
  if (typeof valor !== 'string' || !valor.trim() || valor.length > 64) return false;
  try {
    Intl.DateTimeFormat('pt-BR', { timeZone: valor });
    return true;
  } catch {
    return false;
  }
}

export function mesesRepeticaoValidos(valor: unknown): valor is 1 | 2 | 3 {
  return valor === 1 || valor === 2 || valor === 3;
}

export function interpretarEscopoSerie(escopoBruto: unknown): EscopoEdicaoSerie | null {
  if (escopoBruto === undefined || escopoBruto === null || escopoBruto === '') return 'SINGLE';
  if (typeof escopoBruto !== 'string') return null;
  const maiusculo = escopoBruto.toUpperCase();
  if (maiusculo === 'SINGLE' || maiusculo === 'ONE') return 'SINGLE';
  if (maiusculo === 'THIS_AND_FUTURE' || maiusculo === 'FUTURE') return 'THIS_AND_FUTURE';
  if (maiusculo === 'ALL' || maiusculo === 'SERIES') return 'ALL';
  return null;
}

function dataCalendarioValida(ano: number, mes: number, dia: number): boolean {
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return false;
  const verificacao = new Date(Date.UTC(ano, mes - 1, dia));
  return verificacao.getUTCFullYear() === ano && verificacao.getUTCMonth() === mes - 1 && verificacao.getUTCDate() === dia;
}

export function interpretarInstanteComFuso(valor: unknown): Date | null {
  if (typeof valor !== 'string') return null;
  const correspondencia = PADRAO_RFC3339_COM_FUSO.exec(valor);
  if (!correspondencia) return null;
  const ano = Number(correspondencia[1]);
  const mes = Number(correspondencia[2]);
  const dia = Number(correspondencia[3]);
  const hora = Number(correspondencia[4]);
  const minuto = Number(correspondencia[5]);
  const segundo = Number(correspondencia[6]);
  if (!dataCalendarioValida(ano, mes, dia) || hora > 23 || minuto > 59 || segundo > 59) return null;
  const interpretado = new Date(valor);
  return Number.isNaN(interpretado.getTime()) ? null : interpretado;
}

export interface PartesHorarioNoFuso {
  ano: number;
  mes: number;
  dia: number;
  hora: number;
  minuto: number;
  segundo: number;
}

export function extrairPartesHorarioLocal(instante: Date, fusoHorario: string): PartesHorarioNoFuso {
  const formatador = new Intl.DateTimeFormat('en-US', {
    timeZone: fusoHorario,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const partes = Object.fromEntries(formatador.formatToParts(instante).map((parte) => [parte.type, parte.value]));
  return {
    ano: Number(partes.year),
    mes: Number(partes.month),
    dia: Number(partes.day),
    hora: Number(partes.hour),
    minuto: Number(partes.minute),
    segundo: Number(partes.second),
  };
}

export function converterHorarioLocalParaUtc(
  ano: number,
  mes: number,
  dia: number,
  hora: number,
  minuto: number,
  segundo: number,
  fusoHorario: string,
): Date {
  const formatador = new Intl.DateTimeFormat('en-US', {
    timeZone: fusoHorario,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  let estimativa = Date.UTC(ano, mes - 1, dia, hora, minuto, segundo);
  for (let indice = 0; indice < 3; indice++) {
    const partes = Object.fromEntries(formatador.formatToParts(new Date(estimativa)).map((parte) => [parte.type, parte.value]));
    const horarioNoFusoComoUtc = Date.UTC(
      Number(partes.year),
      Number(partes.month) - 1,
      Number(partes.day),
      Number(partes.hour),
      Number(partes.minute),
      Number(partes.second),
    );
    const destinoEmUtc = Date.UTC(ano, mes - 1, dia, hora, minuto, segundo);
    estimativa += destinoEmUtc - horarioNoFusoComoUtc;
  }
  return new Date(estimativa);
}

/**
 * Gera ocorrências semanais (a cada 7 dias civis) por 1 a 3 meses,
 * preservando exatamente a hora, o minuto, o segundo local e a duração em ms de cada ocorrência.
 */
export function gerarIntervalosSemanais(
  inicio: Date,
  fim: Date,
  fusoHorario: string,
  mesesRepeticao: 1 | 2 | 3,
): { startsAt: Date; endsAt: Date }[] {
  const duracaoMs = fim.getTime() - inicio.getTime();
  const partesBase = extrairPartesHorarioLocal(inicio, fusoHorario);

  const dataCivilInicialUtc = new Date(Date.UTC(partesBase.ano, partesBase.mes - 1, partesBase.dia));
  const dataCivilLimiteUtc = new Date(Date.UTC(partesBase.ano, partesBase.mes - 1 + mesesRepeticao, partesBase.dia));

  const ocorrencias: { startsAt: Date; endsAt: Date }[] = [];
  let cursor = new Date(dataCivilInicialUtc.getTime());

  while (cursor < dataCivilLimiteUtc) {
    const inicioOcorrencia = converterHorarioLocalParaUtc(
      cursor.getUTCFullYear(),
      cursor.getUTCMonth() + 1,
      cursor.getUTCDate(),
      partesBase.hora,
      partesBase.minuto,
      partesBase.segundo,
      fusoHorario,
    );
    const fimOcorrencia = new Date(inicioOcorrencia.getTime() + duracaoMs);
    ocorrencias.push({ startsAt: inicioOcorrencia, endsAt: fimOcorrencia });
    cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), cursor.getUTCDate() + 7));
  }

  return ocorrencias;
}

/**
 * Calcula o deslocamento de dias civis e o novo horário local (hora, minuto, segundo) e nova duração
 * ao remarcar uma ocorrência âncora para o intervalo entre o novo início e o novo fim.
 */
export function deslocarOcorrenciaNoFuso(
  inicioOcorrencia: Date,
  inicioAntigoAncora: Date,
  novoInicioAncora: Date,
  novoFimAncora: Date,
  fusoHorario: string,
): { startsAt: Date; endsAt: Date } {
  const duracaoMs = novoFimAncora.getTime() - novoInicioAncora.getTime();
  const partesAntigaAncora = extrairPartesHorarioLocal(inicioAntigoAncora, fusoHorario);
  const partesNovaAncora = extrairPartesHorarioLocal(novoInicioAncora, fusoHorario);
  const partesOcorrenciaAntiga = extrairPartesHorarioLocal(inicioOcorrencia, fusoHorario);

  const dataCivilAntigaAncoraMs = Date.UTC(partesAntigaAncora.ano, partesAntigaAncora.mes - 1, partesAntigaAncora.dia);
  const dataCivilNovaAncoraMs = Date.UTC(partesNovaAncora.ano, partesNovaAncora.mes - 1, partesNovaAncora.dia);
  const diferencaDias = Math.round((dataCivilNovaAncoraMs - dataCivilAntigaAncoraMs) / 86400000);

  const dataCivilDestino = new Date(
    Date.UTC(partesOcorrenciaAntiga.ano, partesOcorrenciaAntiga.mes - 1, partesOcorrenciaAntiga.dia + diferencaDias),
  );

  const inicioDeslocado = converterHorarioLocalParaUtc(
    dataCivilDestino.getUTCFullYear(),
    dataCivilDestino.getUTCMonth() + 1,
    dataCivilDestino.getUTCDate(),
    partesNovaAncora.hora,
    partesNovaAncora.minuto,
    partesNovaAncora.segundo,
    fusoHorario,
  );
  const fimDeslocado = new Date(inicioDeslocado.getTime() + duracaoMs);
  return { startsAt: inicioDeslocado, endsAt: fimDeslocado };
}

export function resolverIntervaloDiaCivil(textoData: string, fusoHorario: string, dias = 1): { from: Date; to: Date } | null {
  const correspondencia = PADRAO_DATA_CIVIL.exec(textoData);
  if (!correspondencia) return null;
  const ano = Number(correspondencia[1]);
  const mes = Number(correspondencia[2]);
  const dia = Number(correspondencia[3]);
  if (!dataCalendarioValida(ano, mes, dia)) return null;
  const verificacaoFim = new Date(Date.UTC(ano, mes - 1, dia + dias));
  const inicio = converterHorarioLocalParaUtc(ano, mes, dia, 0, 0, 0, fusoHorario);
  const fim = converterHorarioLocalParaUtc(
    verificacaoFim.getUTCFullYear(),
    verificacaoFim.getUTCMonth() + 1,
    verificacaoFim.getUTCDate(),
    0,
    0,
    0,
    fusoHorario,
  );
  return { from: inicio, to: fim };
}

export function interpretarConsultaSessoes(consulta: Record<string, unknown>): {
  from: Date;
  to: Date;
  professionalId?: string;
  patientId?: string;
  seriesId?: string;
  status?: string;
} {
  const detalhes: DetalheCampo[] = [];
  const temInicio = consulta.from !== undefined && consulta.from !== '';
  const temFim = consulta.to !== undefined && consulta.to !== '';
  const temData = consulta.date !== undefined && consulta.date !== '';
  const temSemana = consulta.week !== undefined && consulta.week !== '';

  let fusoHorario = FUSO_PADRAO;
  if (consulta.timeZone !== undefined && consulta.timeZone !== '') {
    if (!fusoValido(consulta.timeZone)) {
      detalhes.push({ field: 'timeZone', message: 'Fuso horário IANA inválido.' });
    } else {
      fusoHorario = consulta.timeZone;
    }
  }

  let idProfissional: string | undefined;
  if (consulta.professionalId !== undefined && consulta.professionalId !== '') {
    if (!uuidValido(consulta.professionalId)) {
      detalhes.push({ field: 'professionalId', message: 'Identificador de profissional inválido.' });
    } else {
      idProfissional = consulta.professionalId;
    }
  }

  let idPaciente: string | undefined;
  if (consulta.patientId !== undefined && consulta.patientId !== '') {
    if (!uuidValido(consulta.patientId)) {
      detalhes.push({ field: 'patientId', message: 'Identificador de paciente inválido.' });
    } else {
      idPaciente = consulta.patientId;
    }
  }

  let idSerie: string | undefined;
  if (consulta.seriesId !== undefined && consulta.seriesId !== '') {
    if (!uuidValido(consulta.seriesId)) {
      detalhes.push({ field: 'seriesId', message: 'Identificador de série inválido.' });
    } else {
      idSerie = consulta.seriesId;
    }
  }

  let status: string | undefined;
  if (consulta.status !== undefined && consulta.status !== '') {
    if (
      typeof consulta.status !== 'string' ||
      !['CONFIRMED', 'COMPLETED', 'MISSED', 'CANCELLED'].includes(consulta.status)
    ) {
      detalhes.push({ field: 'status', message: 'Status de sessão inválido.' });
    } else {
      status = consulta.status;
    }
  }

  let inicio: Date | null = null;
  let fim: Date | null = null;

  const quantidadeModos = (temInicio || temFim ? 1 : 0) + (temData ? 1 : 0) + (temSemana ? 1 : 0);
  if (quantidadeModos === 0) {
    detalhes.push({ field: 'from', message: 'Informe o período (from e to) ou uma data/semana.' });
    detalhes.push({ field: 'to', message: 'Informe o fim do período (to).' });
  } else if (quantidadeModos > 1) {
    detalhes.push({ field: 'from', message: 'Informe apenas um modo de filtro temporal: from/to, date ou week.' });
  } else if (temInicio || temFim) {
    inicio = interpretarInstanteComFuso(consulta.from);
    fim = interpretarInstanteComFuso(consulta.to);
    if (!inicio) detalhes.push({ field: 'from', message: 'Informe um instante RFC 3339 válido com fuso horário.' });
    if (!fim) detalhes.push({ field: 'to', message: 'Informe um instante RFC 3339 válido com fuso horário.' });
    if (inicio && fim && fim <= inicio) {
      detalhes.push({ field: 'to', message: 'Deve ser posterior ao início.' });
    }
  } else if (temData) {
    if (typeof consulta.date !== 'string') {
      detalhes.push({ field: 'date', message: 'Informe uma data válida no formato YYYY-MM-DD.' });
    } else if (detalhes.every((detalhe) => detalhe.field !== 'timeZone')) {
      const intervaloConsulta = resolverIntervaloDiaCivil(consulta.date, fusoHorario, 1);
      if (!intervaloConsulta) detalhes.push({ field: 'date', message: 'Informe uma data válida no formato YYYY-MM-DD.' });
      else ({ from: inicio, to: fim } = intervaloConsulta);
    }
  } else if (temSemana) {
    if (typeof consulta.week !== 'string') {
      detalhes.push({ field: 'week', message: 'Informe uma data de referência válida no formato YYYY-MM-DD.' });
    } else if (detalhes.every((detalhe) => detalhe.field !== 'timeZone')) {
      const correspondencia = PADRAO_DATA_CIVIL.exec(consulta.week);
      if (!correspondencia || !dataCalendarioValida(Number(correspondencia[1]), Number(correspondencia[2]), Number(correspondencia[3]))) {
        detalhes.push({ field: 'week', message: 'Informe uma data de referência válida no formato YYYY-MM-DD.' });
      } else {
        const dataReferencia = new Date(Date.UTC(Number(correspondencia[1]), Number(correspondencia[2]) - 1, Number(correspondencia[3])));
        const diaDaSemana = dataReferencia.getUTCDay();
        const deslocamentoSegunda = -((diaDaSemana + 6) % 7);
        const segundaFeira = new Date(Date.UTC(dataReferencia.getUTCFullYear(), dataReferencia.getUTCMonth(), dataReferencia.getUTCDate() + deslocamentoSegunda));
        const textoSegunda = segundaFeira.toISOString().slice(0, 10);
        const intervaloConsulta = resolverIntervaloDiaCivil(textoSegunda, fusoHorario, 7);
        if (intervaloConsulta) ({ from: inicio, to: fim } = intervaloConsulta);
      }
    }
  }

  if (detalhes.length > 0 || !inicio || !fim) {
    throw erroValidacao('Dados inválidos.', detalhes);
  }

  return { from: inicio, to: fim, professionalId: idProfissional, patientId: idPaciente, seriesId: idSerie, status };
}
