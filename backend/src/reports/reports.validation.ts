import {
  localTimeToUtc,
  FieldDetail,
  validationError,
  extractLocalTimeParts,
  isValidTimeZone,
  resolveCivilDayInterval,
  isValidUuid,
} from '../agenda/agenda.validation';
import { positiveInteger, parseCivilDate } from '../validation/fields';

const DEFAULT_TIMEZONE = 'America/Fortaleza';
const MONTH_PATTERN = /^(\d{4})-(\d{2})$/;

export function parsePagination(
  query: Record<string, unknown>,
  allowedExtraKeys: string[] = ['fromDate', 'toDate', 'date', 'timeZone'],
): {
  page: number;
  limit: number;
  fromInstant?: Date;
  toInstant?: Date;
  fromDate?: string;
  toDate?: string;
} {
  const allowed = new Set(['page', 'limit', ...allowedExtraKeys]);
  for (const key of Object.keys(query)) {
    if (!allowed.has(key)) {
      throw validationError('Parâmetro inválido.', [
        { field: key, message: 'Parâmetro de consulta não suportado.' },
      ]);
    }
  }

  const details: FieldDetail[] = [];
  let page = 1;
  if (query.page !== undefined && query.page !== '') {
    const text = typeof query.page === 'number' ? String(query.page) : query.page;
    const value = typeof text === 'string' ? positiveInteger(text, 10000) : null;
    if (value === null) {
      details.push({ field: 'page', message: 'Informe um inteiro entre 1 e 10000.' });
    } else {
      page = value;
    }
  }

  let limit = 20;
  if (query.limit !== undefined && query.limit !== '') {
    const text = typeof query.limit === 'number' ? String(query.limit) : query.limit;
    const value = typeof text === 'string' ? positiveInteger(text, 50) : null;
    if (value === null) {
      details.push({ field: 'limit', message: 'Informe um inteiro entre 1 e 50.' });
    } else {
      limit = value;
    }
  }

  let timeZone = DEFAULT_TIMEZONE;
  if (query.timeZone !== undefined && query.timeZone !== '') {
    if (!isValidTimeZone(query.timeZone)) {
      details.push({ field: 'timeZone', message: 'Fuso horário IANA inválido.' });
    } else {
      timeZone = query.timeZone;
    }
  }

  let fromDate: string | undefined;
  let toDate: string | undefined;
  let fromInstant: Date | undefined;
  let toInstant: Date | undefined;

  if (query.date !== undefined && query.date !== '') {
    if (typeof query.date !== 'string' || !parseCivilDate(query.date)) {
      details.push({ field: 'date', message: 'Informe uma data válida no formato YYYY-MM-DD.' });
    } else if (details.every((d) => d.field !== 'timeZone')) {
      fromDate = query.date;
      toDate = query.date;
      const interval = resolveCivilDayInterval(query.date, timeZone, 1)!;
      fromInstant = interval.from;
      toInstant = interval.to;
    }
  } else {
    if (query.fromDate !== undefined && query.fromDate !== '') {
      if (typeof query.fromDate !== 'string' || !parseCivilDate(query.fromDate)) {
        details.push({ field: 'fromDate', message: 'Informe uma data inicial válida no formato YYYY-MM-DD.' });
      } else if (details.every((d) => d.field !== 'timeZone')) {
        fromDate = query.fromDate;
        fromInstant = resolveCivilDayInterval(query.fromDate, timeZone, 1)!.from;
      }
    }

    if (query.toDate !== undefined && query.toDate !== '') {
      if (typeof query.toDate !== 'string' || !parseCivilDate(query.toDate)) {
        details.push({ field: 'toDate', message: 'Informe uma data final válida no formato YYYY-MM-DD.' });
      } else if (details.every((d) => d.field !== 'timeZone')) {
        toDate = query.toDate;
        toInstant = resolveCivilDayInterval(query.toDate, timeZone, 1)!.to;
      }
    }

    if (fromDate && toDate && toDate < fromDate) {
      details.push({ field: 'toDate', message: 'A data final deve ser igual ou posterior à data inicial.' });
    }
  }

  if (details.length > 0) {
    throw validationError('Parâmetro inválido.', details);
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

const ALLOWED_SESSION_STATUSES = new Set(['CONFIRMED', 'COMPLETED', 'MISSED', 'CANCELLED']);

export function parsePatientSessionsQuery(query: Record<string, unknown>): {
  page: number;
  limit: number;
  fromInstant?: Date;
  toInstant?: Date;
  fromDate?: string;
  toDate?: string;
  status?: 'CONFIRMED' | 'COMPLETED' | 'MISSED' | 'CANCELLED';
} {
  const base = parsePagination(query, ['fromDate', 'toDate', 'date', 'timeZone', 'status']);
  let status: 'CONFIRMED' | 'COMPLETED' | 'MISSED' | 'CANCELLED' | undefined;
  if (query.status !== undefined && query.status !== '') {
    if (typeof query.status !== 'string' || !ALLOWED_SESSION_STATUSES.has(query.status)) {
      throw validationError('Parâmetro inválido.', [
        { field: 'status', message: 'Status inválido. Use CONFIRMED, COMPLETED, MISSED ou CANCELLED.' },
      ]);
    }
    status = query.status as 'CONFIRMED' | 'COMPLETED' | 'MISSED' | 'CANCELLED';
  }
  return { ...base, ...(status ? { status } : {}) };
}

export function parseWeeklySummaryQuery(query: Record<string, unknown>): {
  weekStart: string;
  weekEnd: string;
  from: Date;
  to: Date;
  timeZone: string;
  professionalId?: string;
} {
  const allowed = new Set(['week', 'timeZone', 'professionalId']);
  const details: FieldDetail[] = [];

  for (const key of Object.keys(query)) {
    if (!allowed.has(key)) {
      details.push({ field: key, message: 'Parâmetro de consulta não suportado.' });
    }
  }

  let timeZone = DEFAULT_TIMEZONE;
  if (query.timeZone !== undefined && query.timeZone !== '') {
    if (!isValidTimeZone(query.timeZone)) {
      details.push({ field: 'timeZone', message: 'Fuso horário IANA inválido.' });
    } else {
      timeZone = query.timeZone;
    }
  }

  let professionalId: string | undefined;
  if (query.professionalId !== undefined && query.professionalId !== '') {
    if (!isValidUuid(query.professionalId)) {
      details.push({ field: 'professionalId', message: 'Identificador de profissional inválido.' });
    } else {
      professionalId = query.professionalId;
    }
  }

  let referenceText: string;
  if (query.week === undefined || query.week === '') {
    const todayParts = extractLocalTimeParts(new Date(), timeZone);
    referenceText = `${todayParts.year}-${String(todayParts.month).padStart(2, '0')}-${String(todayParts.day).padStart(2, '0')}`;
  } else if (typeof query.week !== 'string' || !parseCivilDate(query.week)) {
    details.push({ field: 'week', message: 'Informe uma data de referência válida no formato YYYY-MM-DD.' });
    referenceText = '2026-12-01';
  } else {
    referenceText = query.week;
  }

  if (details.length > 0) {
    throw validationError('Dados inválidos.', details);
  }

  const [year, month, day] = referenceText.split('-').map(Number);
  const referenceDateUtc = new Date(Date.UTC(year, month - 1, day));
  const dayOfWeek = referenceDateUtc.getUTCDay();
  const mondayOffset = -((dayOfWeek + 6) % 7);
  const mondayUtc = new Date(Date.UTC(year, month - 1, day + mondayOffset));
  const sundayUtc = new Date(Date.UTC(year, month - 1, day + mondayOffset + 6));

  const weekStart = mondayUtc.toISOString().slice(0, 10);
  const weekEnd = sundayUtc.toISOString().slice(0, 10);
  const interval = resolveCivilDayInterval(weekStart, timeZone, 7)!;

  return {
    weekStart,
    weekEnd,
    from: interval.from,
    to: interval.to,
    timeZone,
    professionalId,
  };
}

export function parseMonthlySummaryQuery(query: Record<string, unknown>): {
  month: string;
  from: Date;
  to: Date;
  timeZone: string;
  professionalId?: string;
} {
  const allowed = new Set(['month', 'timeZone', 'professionalId']);
  const details: FieldDetail[] = [];

  for (const key of Object.keys(query)) {
    if (!allowed.has(key)) {
      details.push({ field: key, message: 'Parâmetro de consulta não suportado.' });
    }
  }

  let timeZone = DEFAULT_TIMEZONE;
  if (query.timeZone !== undefined && query.timeZone !== '') {
    if (!isValidTimeZone(query.timeZone)) {
      details.push({ field: 'timeZone', message: 'Fuso horário IANA inválido.' });
    } else {
      timeZone = query.timeZone;
    }
  }

  let professionalId: string | undefined;
  if (query.professionalId !== undefined && query.professionalId !== '') {
    if (!isValidUuid(query.professionalId)) {
      details.push({ field: 'professionalId', message: 'Identificador de profissional inválido.' });
    } else {
      professionalId = query.professionalId;
    }
  }

  let year: number;
  let month: number;

  if (query.month === undefined || query.month === '') {
    const todayParts = extractLocalTimeParts(new Date(), timeZone);
    year = todayParts.year;
    month = todayParts.month;
  } else if (typeof query.month !== 'string') {
    details.push({ field: 'month', message: 'Informe o mês de referência no formato YYYY-MM.' });
    year = 2026;
    month = 12;
  } else {
    const match = MONTH_PATTERN.exec(query.month);
    if (!match) {
      details.push({ field: 'month', message: 'Informe o mês de referência no formato YYYY-MM.' });
      year = 2026;
      month = 12;
    } else {
      year = Number(match[1]);
      month = Number(match[2]);
      if (year < 1900 || year > 2100 || month < 1 || month > 12) {
        details.push({ field: 'month', message: 'Informe um mês válido entre 01 e 12.' });
      }
    }
  }

  if (details.length > 0) {
    throw validationError('Dados inválidos.', details);
  }

  const nextMonthUtc = new Date(Date.UTC(year, month, 1));
  const from = localTimeToUtc(year, month, 1, 0, 0, 0, timeZone);
  const to = localTimeToUtc(
    nextMonthUtc.getUTCFullYear(),
    nextMonthUtc.getUTCMonth() + 1,
    1,
    0,
    0,
    0,
    timeZone,
  );
  const monthLabel = `${year}-${String(month).padStart(2, '0')}`;

  return {
    month: monthLabel,
    from,
    to,
    timeZone,
    professionalId,
  };
}
