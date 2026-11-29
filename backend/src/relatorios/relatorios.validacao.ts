import {
  converterHorarioLocalParaUtc,
  DetalheCampo,
  erroValidacao,
  extrairPartesHorarioLocal,
  fusoValido,
  resolverIntervaloDiaCivil,
  uuidValido,
} from '../agenda/agenda.validacao';
import { inteiroPositivo, interpretarDataCivil } from '../validacao/campos';

const FUSO_PADRAO = 'America/Fortaleza';
const PADRAO_COMPETENCIA_MES = /^(\d{4})-(\d{2})$/;

export function interpretarPaginacao(
  consulta: Record<string, unknown>,
  chavesExtrasPermitidas: string[] = ['fromDate', 'toDate', 'date', 'timeZone'],
): {
  page: number;
  limit: number;
  fromInstant?: Date;
  toInstant?: Date;
  fromDate?: string;
  toDate?: string;
} {
  const permitidas = new Set(['page', 'limit', ...chavesExtrasPermitidas]);
  for (const chave of Object.keys(consulta)) {
    if (!permitidas.has(chave)) {
      throw erroValidacao('Parâmetro inválido.', [
        { field: chave, message: 'Parâmetro de consulta não suportado.' },
      ]);
    }
  }

  const detalhes: DetalheCampo[] = [];
  let page = 1;
  if (consulta.page !== undefined && consulta.page !== '') {
    const texto = typeof consulta.page === 'number' ? String(consulta.page) : consulta.page;
    const valor = typeof texto === 'string' ? inteiroPositivo(texto, 10000) : null;
    if (valor === null) {
      detalhes.push({ field: 'page', message: 'Informe um inteiro entre 1 e 10000.' });
    } else {
      page = valor;
    }
  }

  let limit = 20;
  if (consulta.limit !== undefined && consulta.limit !== '') {
    const texto = typeof consulta.limit === 'number' ? String(consulta.limit) : consulta.limit;
    const valor = typeof texto === 'string' ? inteiroPositivo(texto, 50) : null;
    if (valor === null) {
      detalhes.push({ field: 'limit', message: 'Informe um inteiro entre 1 e 50.' });
    } else {
      limit = valor;
    }
  }

  let timeZone = FUSO_PADRAO;
  if (consulta.timeZone !== undefined && consulta.timeZone !== '') {
    if (!fusoValido(consulta.timeZone)) {
      detalhes.push({ field: 'timeZone', message: 'Fuso horário IANA inválido.' });
    } else {
      timeZone = consulta.timeZone;
    }
  }

  let fromDate: string | undefined;
  let toDate: string | undefined;
  let fromInstant: Date | undefined;
  let toInstant: Date | undefined;

  if (consulta.date !== undefined && consulta.date !== '') {
    if (typeof consulta.date !== 'string' || !interpretarDataCivil(consulta.date)) {
      detalhes.push({ field: 'date', message: 'Informe uma data válida no formato YYYY-MM-DD.' });
    } else if (detalhes.every((d) => d.field !== 'timeZone')) {
      fromDate = consulta.date;
      toDate = consulta.date;
      const intervalo = resolverIntervaloDiaCivil(consulta.date, timeZone, 1)!;
      fromInstant = intervalo.from;
      toInstant = intervalo.to;
    }
  } else {
    if (consulta.fromDate !== undefined && consulta.fromDate !== '') {
      if (typeof consulta.fromDate !== 'string' || !interpretarDataCivil(consulta.fromDate)) {
        detalhes.push({ field: 'fromDate', message: 'Informe uma data inicial válida no formato YYYY-MM-DD.' });
      } else if (detalhes.every((d) => d.field !== 'timeZone')) {
        fromDate = consulta.fromDate;
        fromInstant = resolverIntervaloDiaCivil(consulta.fromDate, timeZone, 1)!.from;
      }
    }

    if (consulta.toDate !== undefined && consulta.toDate !== '') {
      if (typeof consulta.toDate !== 'string' || !interpretarDataCivil(consulta.toDate)) {
        detalhes.push({ field: 'toDate', message: 'Informe uma data final válida no formato YYYY-MM-DD.' });
      } else if (detalhes.every((d) => d.field !== 'timeZone')) {
        toDate = consulta.toDate;
        toInstant = resolverIntervaloDiaCivil(consulta.toDate, timeZone, 1)!.to;
      }
    }

    if (fromDate && toDate && toDate < fromDate) {
      detalhes.push({ field: 'toDate', message: 'A data final deve ser igual ou posterior à data inicial.' });
    }
  }

  if (detalhes.length > 0) {
    throw erroValidacao('Parâmetro inválido.', detalhes);
  }

  return {
    page,
    limit,
    ...(fromInstant ? { fromInstant } : {}),
    ...(toInstant ? { toInstant } : {}),
    ...(fromDate ? { fromDate } : {}),
    ...(toDate ? { toDate } : {}),
  };
}

export function interpretarConsultaResumoSemanal(consulta: Record<string, unknown>): {
  weekStart: string;
  weekEnd: string;
  from: Date;
  to: Date;
  timeZone: string;
  professionalId?: string;
} {
  const permitidas = new Set(['week', 'timeZone', 'professionalId']);
  const detalhes: DetalheCampo[] = [];

  for (const chave of Object.keys(consulta)) {
    if (!permitidas.has(chave)) {
      detalhes.push({ field: chave, message: 'Parâmetro de consulta não suportado.' });
    }
  }

  let timeZone = FUSO_PADRAO;
  if (consulta.timeZone !== undefined && consulta.timeZone !== '') {
    if (!fusoValido(consulta.timeZone)) {
      detalhes.push({ field: 'timeZone', message: 'Fuso horário IANA inválido.' });
    } else {
      timeZone = consulta.timeZone;
    }
  }

  let professionalId: string | undefined;
  if (consulta.professionalId !== undefined && consulta.professionalId !== '') {
    if (!uuidValido(consulta.professionalId)) {
      detalhes.push({ field: 'professionalId', message: 'Identificador de profissional inválido.' });
    } else {
      professionalId = consulta.professionalId;
    }
  }

  let textoReferencia: string;
  if (consulta.week === undefined || consulta.week === '') {
    const partesHoje = extrairPartesHorarioLocal(new Date(), timeZone);
    textoReferencia = `${partesHoje.ano}-${String(partesHoje.mes).padStart(2, '0')}-${String(partesHoje.dia).padStart(2, '0')}`;
  } else if (typeof consulta.week !== 'string' || !interpretarDataCivil(consulta.week)) {
    detalhes.push({ field: 'week', message: 'Informe uma data de referência válida no formato YYYY-MM-DD.' });
    textoReferencia = '2026-12-01';
  } else {
    textoReferencia = consulta.week;
  }

  if (detalhes.length > 0) {
    throw erroValidacao('Dados inválidos.', detalhes);
  }

  const [ano, mes, dia] = textoReferencia.split('-').map(Number);
  const dataRefUtc = new Date(Date.UTC(ano, mes - 1, dia));
  const diaDaSemana = dataRefUtc.getUTCDay();
  const deslocamentoSegunda = -((diaDaSemana + 6) % 7);
  const segundaUtc = new Date(Date.UTC(ano, mes - 1, dia + deslocamentoSegunda));
  const domingoUtc = new Date(Date.UTC(ano, mes - 1, dia + deslocamentoSegunda + 6));

  const weekStart = segundaUtc.toISOString().slice(0, 10);
  const weekEnd = domingoUtc.toISOString().slice(0, 10);
  const intervalo = resolverIntervaloDiaCivil(weekStart, timeZone, 7)!;

  return {
    weekStart,
    weekEnd,
    from: intervalo.from,
    to: intervalo.to,
    timeZone,
    professionalId,
  };
}

export function interpretarConsultaResumoMensal(consulta: Record<string, unknown>): {
  month: string;
  from: Date;
  to: Date;
  timeZone: string;
  professionalId?: string;
} {
  const permitidas = new Set(['month', 'timeZone', 'professionalId']);
  const detalhes: DetalheCampo[] = [];

  for (const chave of Object.keys(consulta)) {
    if (!permitidas.has(chave)) {
      detalhes.push({ field: chave, message: 'Parâmetro de consulta não suportado.' });
    }
  }

  let timeZone = FUSO_PADRAO;
  if (consulta.timeZone !== undefined && consulta.timeZone !== '') {
    if (!fusoValido(consulta.timeZone)) {
      detalhes.push({ field: 'timeZone', message: 'Fuso horário IANA inválido.' });
    } else {
      timeZone = consulta.timeZone;
    }
  }

  let professionalId: string | undefined;
  if (consulta.professionalId !== undefined && consulta.professionalId !== '') {
    if (!uuidValido(consulta.professionalId)) {
      detalhes.push({ field: 'professionalId', message: 'Identificador de profissional inválido.' });
    } else {
      professionalId = consulta.professionalId;
    }
  }

  let ano: number;
  let mes: number;

  if (consulta.month === undefined || consulta.month === '') {
    const partesHoje = extrairPartesHorarioLocal(new Date(), timeZone);
    ano = partesHoje.ano;
    mes = partesHoje.mes;
  } else if (typeof consulta.month !== 'string') {
    detalhes.push({ field: 'month', message: 'Informe o mês de referência no formato YYYY-MM.' });
    ano = 2026;
    mes = 12;
  } else {
    const correspondencia = PADRAO_COMPETENCIA_MES.exec(consulta.month);
    if (!correspondencia) {
      detalhes.push({ field: 'month', message: 'Informe o mês de referência no formato YYYY-MM.' });
      ano = 2026;
      mes = 12;
    } else {
      ano = Number(correspondencia[1]);
      mes = Number(correspondencia[2]);
      if (ano < 1900 || ano > 2100 || mes < 1 || mes > 12) {
        detalhes.push({ field: 'month', message: 'Informe um mês válido entre 01 e 12.' });
      }
    }
  }

  if (detalhes.length > 0) {
    throw erroValidacao('Dados inválidos.', detalhes);
  }

  const proximoMesUtc = new Date(Date.UTC(ano, mes, 1));
  const from = converterHorarioLocalParaUtc(ano, mes, 1, 0, 0, 0, timeZone);
  const to = converterHorarioLocalParaUtc(
    proximoMesUtc.getUTCFullYear(),
    proximoMesUtc.getUTCMonth() + 1,
    1,
    0,
    0,
    0,
    timeZone,
  );
  const month = `${ano}-${String(mes).padStart(2, '0')}`;

  return {
    month,
    from,
    to,
    timeZone,
    professionalId,
  };
}
