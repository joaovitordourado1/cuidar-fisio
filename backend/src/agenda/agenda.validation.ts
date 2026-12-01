import { BadRequestException } from '@nestjs/common';

export interface FieldDetail {
  field: string;
  message: string;
  startsAt?: string;
  endsAt?: string;
  conflictingSessionId?: string;
}

export type SeriesEditScope = 'SINGLE' | 'THIS_AND_FUTURE' | 'ALL';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RFC3339_WITH_TIMEZONE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;
const CIVIL_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DEFAULT_TIMEZONE = 'America/Fortaleza';

export function validationError(message: string, details: FieldDetail[] = []): BadRequestException {
  return new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: message, details: details } });
}

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

export function isValidTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || !value.trim() || value.length > 64) return false;
  try {
    Intl.DateTimeFormat('pt-BR', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function areValidRepeatMonths(value: unknown): value is 1 | 2 | 3 {
  return value === 1 || value === 2 || value === 3;
}

export function parseSeriesScope(rawScope: unknown): SeriesEditScope | null {
  if (rawScope === undefined || rawScope === null || rawScope === '') return 'SINGLE';
  if (typeof rawScope !== 'string') return null;
  const uppercase = rawScope.toUpperCase();
  if (uppercase === 'SINGLE' || uppercase === 'ONE') return 'SINGLE';
  if (uppercase === 'THIS_AND_FUTURE' || uppercase === 'FUTURE') return 'THIS_AND_FUTURE';
  if (uppercase === 'ALL' || uppercase === 'SERIES') return 'ALL';
  return null;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const verification = new Date(Date.UTC(year, month - 1, day));
  return verification.getUTCFullYear() === year && verification.getUTCMonth() === month - 1 && verification.getUTCDate() === day;
}

export function parseZonedInstant(value: unknown): Date | null {
  if (typeof value !== 'string') return null;
  const match = RFC3339_WITH_TIMEZONE_PATTERN.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  if (!isValidCalendarDate(year, month, day) || hour > 23 || minute > 59 || second > 59) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export interface ZonedTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export function extractLocalTimeParts(instant: Date, timeZone: string): ZonedTimeParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(formatter.formatToParts(instant).map((part) => [part.type, part.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

export function localTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
): Date {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  let estimate = Date.UTC(year, month - 1, day, hour, minute, second);
  for (let index = 0; index < 3; index++) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(estimate)).map((part) => [part.type, part.value]));
    const zonedTimeAsUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    );
    const targetUtc = Date.UTC(year, month - 1, day, hour, minute, second);
    estimate += targetUtc - zonedTimeAsUtc;
  }
  return new Date(estimate);
}

/**
 * Gera ocorrências semanais (a cada 7 dias civis) por 1 a 3 meses,
 * preservando exatamente a hora, o minuto, o segundo local e a duração em ms de cada ocorrência.
 */
export function generateWeeklyIntervals(
  startsAt: Date,
  end: Date,
  timeZone: string,
  repeatMonths: 1 | 2 | 3,
): { startsAt: Date; endsAt: Date }[] {
  const durationMs = end.getTime() - startsAt.getTime();
  const baseParts = extractLocalTimeParts(startsAt, timeZone);

  const initialCivilDateUtc = new Date(Date.UTC(baseParts.year, baseParts.month - 1, baseParts.day));
  const limitCivilDateUtc = new Date(Date.UTC(baseParts.year, baseParts.month - 1 + repeatMonths, baseParts.day));

  const occurrences: { startsAt: Date; endsAt: Date }[] = [];
  let cursor = new Date(initialCivilDateUtc.getTime());

  while (cursor < limitCivilDateUtc) {
    const occStart = localTimeToUtc(
      cursor.getUTCFullYear(),
      cursor.getUTCMonth() + 1,
      cursor.getUTCDate(),
      baseParts.hour,
      baseParts.minute,
      baseParts.second,
      timeZone,
    );
    const occurrenceEnd = new Date(occStart.getTime() + durationMs);
    occurrences.push({ startsAt: occStart, endsAt: occurrenceEnd });
    cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), cursor.getUTCDate() + 7));
  }

  return occurrences;
}

/**
 * Calcula o deslocamento de dias civis e o novo horário local (hora, minuto, segundo) e nova duração
 * ao remarcar uma ocorrência âncora para o intervalo entre o novo início e o novo fim.
 */
export function shiftOccurrenceInTimeZone(
  occStart: Date,
  oldAnchorStart: Date,
  newAnchorStart: Date,
  newAnchorEnd: Date,
  timeZone: string,
): { startsAt: Date; endsAt: Date } {
  const durationMs = newAnchorEnd.getTime() - newAnchorStart.getTime();
  const oldAnchorParts = extractLocalTimeParts(oldAnchorStart, timeZone);
  const newAnchorParts = extractLocalTimeParts(newAnchorStart, timeZone);
  const oldOccurrenceParts = extractLocalTimeParts(occStart, timeZone);

  const oldAnchorCivilDateMs = Date.UTC(oldAnchorParts.year, oldAnchorParts.month - 1, oldAnchorParts.day);
  const newAnchorCivilDateMs = Date.UTC(newAnchorParts.year, newAnchorParts.month - 1, newAnchorParts.day);
  const differenceDays = Math.round((newAnchorCivilDateMs - oldAnchorCivilDateMs) / 86400000);

  const targetCivilDate = new Date(
    Date.UTC(oldOccurrenceParts.year, oldOccurrenceParts.month - 1, oldOccurrenceParts.day + differenceDays),
  );

  const shiftedStart = localTimeToUtc(
    targetCivilDate.getUTCFullYear(),
    targetCivilDate.getUTCMonth() + 1,
    targetCivilDate.getUTCDate(),
    newAnchorParts.hour,
    newAnchorParts.minute,
    newAnchorParts.second,
    timeZone,
  );
  const shiftedEnd = new Date(shiftedStart.getTime() + durationMs);
  return { startsAt: shiftedStart, endsAt: shiftedEnd };
}

export function resolveCivilDayInterval(dateText: string, timeZone: string, days = 1): { from: Date; to: Date } | null {
  const match = CIVIL_DATE_PATTERN.exec(dateText);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isValidCalendarDate(year, month, day)) return null;
  const endVerification = new Date(Date.UTC(year, month - 1, day + days));
  const startsAt = localTimeToUtc(year, month, day, 0, 0, 0, timeZone);
  const end = localTimeToUtc(
    endVerification.getUTCFullYear(),
    endVerification.getUTCMonth() + 1,
    endVerification.getUTCDate(),
    0,
    0,
    0,
    timeZone,
  );
  return { from: startsAt, to: end };
}

export function parseSessionsQuery(query: Record<string, unknown>): {
  from: Date;
  to: Date;
  professionalId?: string;
  patientId?: string;
  seriesId?: string;
  status?: string;
} {
  const details: FieldDetail[] = [];
  const hasStart = query.from !== undefined && query.from !== '';
  const hasEnd = query.to !== undefined && query.to !== '';
  const hasDate = query.date !== undefined && query.date !== '';
  const hasWeek = query.week !== undefined && query.week !== '';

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

  let patientId: string | undefined;
  if (query.patientId !== undefined && query.patientId !== '') {
    if (!isValidUuid(query.patientId)) {
      details.push({ field: 'patientId', message: 'Identificador de paciente inválido.' });
    } else {
      patientId = query.patientId;
    }
  }

  let seriesId: string | undefined;
  if (query.seriesId !== undefined && query.seriesId !== '') {
    if (!isValidUuid(query.seriesId)) {
      details.push({ field: 'seriesId', message: 'Identificador de série inválido.' });
    } else {
      seriesId = query.seriesId;
    }
  }

  let status: string | undefined;
  if (query.status !== undefined && query.status !== '') {
    if (
      typeof query.status !== 'string' ||
      !['CONFIRMED', 'COMPLETED', 'MISSED', 'CANCELLED'].includes(query.status)
    ) {
      details.push({ field: 'status', message: 'Status de sessão inválido.' });
    } else {
      status = query.status;
    }
  }

  let startsAt: Date | null = null;
  let end: Date | null = null;

  const modeCount = (hasStart || hasEnd ? 1 : 0) + (hasDate ? 1 : 0) + (hasWeek ? 1 : 0);
  if (modeCount === 0) {
    details.push({ field: 'from', message: 'Informe o período (from e to) ou uma data/semana.' });
    details.push({ field: 'to', message: 'Informe o fim do período (to).' });
  } else if (modeCount > 1) {
    details.push({ field: 'from', message: 'Informe apenas um modo de filtro temporal: from/to, date ou week.' });
  } else if (hasStart || hasEnd) {
    startsAt = parseZonedInstant(query.from);
    end = parseZonedInstant(query.to);
    if (!startsAt) details.push({ field: 'from', message: 'Informe um instante RFC 3339 válido com fuso horário.' });
    if (!end) details.push({ field: 'to', message: 'Informe um instante RFC 3339 válido com fuso horário.' });
    if (startsAt && end && end <= startsAt) {
      details.push({ field: 'to', message: 'Deve ser posterior ao início.' });
    }
  } else if (hasDate) {
    if (typeof query.date !== 'string') {
      details.push({ field: 'date', message: 'Informe uma data válida no formato YYYY-MM-DD.' });
    } else if (details.every((detail) => detail.field !== 'timeZone')) {
      const queryInterval = resolveCivilDayInterval(query.date, timeZone, 1);
      if (!queryInterval) details.push({ field: 'date', message: 'Informe uma data válida no formato YYYY-MM-DD.' });
      else ({ from: startsAt, to: end } = queryInterval);
    }
  } else if (hasWeek) {
    if (typeof query.week !== 'string') {
      details.push({ field: 'week', message: 'Informe uma data de referência válida no formato YYYY-MM-DD.' });
    } else if (details.every((detail) => detail.field !== 'timeZone')) {
      const match = CIVIL_DATE_PATTERN.exec(query.week);
      if (!match || !isValidCalendarDate(Number(match[1]), Number(match[2]), Number(match[3]))) {
        details.push({ field: 'week', message: 'Informe uma data de referência válida no formato YYYY-MM-DD.' });
      } else {
        const referenceDate = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
        const dayOfWeek = referenceDate.getUTCDay();
        const mondayOffset = -((dayOfWeek + 6) % 7);
        const monday = new Date(Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth(), referenceDate.getUTCDate() + mondayOffset));
        const mondayText = monday.toISOString().slice(0, 10);
        const queryInterval = resolveCivilDayInterval(mondayText, timeZone, 7);
        if (queryInterval) ({ from: startsAt, to: end } = queryInterval);
      }
    }
  }

  if (details.length > 0 || !startsAt || !end) {
    throw validationError('Dados inválidos.', details);
  }

  return { from: startsAt, to: end, professionalId: professionalId, patientId: patientId, seriesId: seriesId, status };
}
