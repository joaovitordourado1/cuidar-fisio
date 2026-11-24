import { BadRequestException } from '@nestjs/common';

export interface FieldDetail {
  field: string;
  message: string;
  startsAt?: string;
  endsAt?: string;
  conflictingSessionId?: string;
}

export type SeriesEditScope = 'SINGLE' | 'THIS_AND_FUTURE' | 'ALL';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const RFC3339_OFFSET_REGEX = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;
const CIVIL_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const DEFAULT_TIME_ZONE = 'America/Fortaleza';

export function validationError(message: string, details: FieldDetail[] = []): BadRequestException {
  return new BadRequestException({ error: { code: 'VALIDATION_ERROR', message, details } });
}

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value);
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

export function isValidRepeatMonths(value: unknown): value is 1 | 2 | 3 {
  return value === 1 || value === 2 || value === 3;
}

export function parseSeriesScope(rawScope: unknown): SeriesEditScope | null {
  if (rawScope === undefined || rawScope === null || rawScope === '') return 'SINGLE';
  if (typeof rawScope !== 'string') return null;
  const upper = rawScope.toUpperCase();
  if (upper === 'SINGLE' || upper === 'ONE') return 'SINGLE';
  if (upper === 'THIS_AND_FUTURE' || upper === 'FUTURE') return 'THIS_AND_FUTURE';
  if (upper === 'ALL' || upper === 'SERIES') return 'ALL';
  return null;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const probe = new Date(Date.UTC(year, month - 1, day));
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day;
}

export function parseRfc3339Instant(value: unknown): Date | null {
  if (typeof value !== 'string') return null;
  const match = RFC3339_OFFSET_REGEX.exec(value);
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

export interface ZonedWallTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export function extractZonedWallTimeParts(instant: Date, timeZone: string): ZonedWallTimeParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(formatter.formatToParts(instant).map((p) => [p.type, p.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

export function zonedWallTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
): Date {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  let guess = Date.UTC(year, month - 1, day, hour, minute, second);
  for (let i = 0; i < 3; i++) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(guess)).map((p) => [p.type, p.value]));
    const zonedAsUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    );
    const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, second);
    guess += targetAsUtc - zonedAsUtc;
  }
  return new Date(guess);
}

/**
 * Gera todas as ocorrências semanais (a cada 7 dias civis) por `repeatMonths` (1 a 3 meses),
 * preservando exatamente a hora, o minuto, o segundo local e a duração em ms de cada ocorrência.
 */
export function buildWeeklySeriesIntervals(
  startsAt: Date,
  endsAt: Date,
  timeZone: string,
  repeatMonths: 1 | 2 | 3,
): { startsAt: Date; endsAt: Date }[] {
  const durationMs = endsAt.getTime() - startsAt.getTime();
  const baseParts = extractZonedWallTimeParts(startsAt, timeZone);

  const startCivilDateUtc = new Date(Date.UTC(baseParts.year, baseParts.month - 1, baseParts.day));
  const limitCivilDateUtc = new Date(Date.UTC(baseParts.year, baseParts.month - 1 + repeatMonths, baseParts.day));

  const occurrences: { startsAt: Date; endsAt: Date }[] = [];
  let cursor = new Date(startCivilDateUtc.getTime());

  while (cursor < limitCivilDateUtc) {
    const occStart = zonedWallTimeToUtc(
      cursor.getUTCFullYear(),
      cursor.getUTCMonth() + 1,
      cursor.getUTCDate(),
      baseParts.hour,
      baseParts.minute,
      baseParts.second,
      timeZone,
    );
    const occEnd = new Date(occStart.getTime() + durationMs);
    occurrences.push({ startsAt: occStart, endsAt: occEnd });
    cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), cursor.getUTCDate() + 7));
  }

  return occurrences;
}

/**
 * Calcula o deslocamento de dias civis e o novo horário local (hora, minuto, segundo) e nova duração
 * ao remarcar uma ocorrência âncora para `[newStartsAt, newEndsAt)`.
 */
export function shiftOccurrenceInTimeZone(
  occurrenceStartsAt: Date,
  anchorOldStartsAt: Date,
  anchorNewStartsAt: Date,
  anchorNewEndsAt: Date,
  timeZone: string,
): { startsAt: Date; endsAt: Date } {
  const durationMs = anchorNewEndsAt.getTime() - anchorNewStartsAt.getTime();
  const anchorOldParts = extractZonedWallTimeParts(anchorOldStartsAt, timeZone);
  const anchorNewParts = extractZonedWallTimeParts(anchorNewStartsAt, timeZone);
  const occOldParts = extractZonedWallTimeParts(occurrenceStartsAt, timeZone);

  const anchorOldCivilMs = Date.UTC(anchorOldParts.year, anchorOldParts.month - 1, anchorOldParts.day);
  const anchorNewCivilMs = Date.UTC(anchorNewParts.year, anchorNewParts.month - 1, anchorNewParts.day);
  const deltaDays = Math.round((anchorNewCivilMs - anchorOldCivilMs) / 86400000);

  const targetCivil = new Date(
    Date.UTC(occOldParts.year, occOldParts.month - 1, occOldParts.day + deltaDays),
  );

  const shiftedStart = zonedWallTimeToUtc(
    targetCivil.getUTCFullYear(),
    targetCivil.getUTCMonth() + 1,
    targetCivil.getUTCDate(),
    anchorNewParts.hour,
    anchorNewParts.minute,
    anchorNewParts.second,
    timeZone,
  );
  const shiftedEnd = new Date(shiftedStart.getTime() + durationMs);
  return { startsAt: shiftedStart, endsAt: shiftedEnd };
}

export function resolveCivilDayWindow(dateText: string, timeZone: string, days = 1): { from: Date; to: Date } | null {
  const match = CIVIL_DATE_REGEX.exec(dateText);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isValidCalendarDate(year, month, day)) return null;
  const endProbe = new Date(Date.UTC(year, month - 1, day + days));
  const from = zonedWallTimeToUtc(year, month, day, 0, 0, 0, timeZone);
  const to = zonedWallTimeToUtc(
    endProbe.getUTCFullYear(),
    endProbe.getUTCMonth() + 1,
    endProbe.getUTCDate(),
    0,
    0,
    0,
    timeZone,
  );
  return { from, to };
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
  const hasFrom = query.from !== undefined && query.from !== '';
  const hasTo = query.to !== undefined && query.to !== '';
  const hasDate = query.date !== undefined && query.date !== '';
  const hasWeek = query.week !== undefined && query.week !== '';

  let timeZone = DEFAULT_TIME_ZONE;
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

  let from: Date | null = null;
  let to: Date | null = null;

  const modesCount = (hasFrom || hasTo ? 1 : 0) + (hasDate ? 1 : 0) + (hasWeek ? 1 : 0);
  if (modesCount === 0) {
    details.push({ field: 'from', message: 'Informe o período (from e to) ou uma data/semana.' });
    details.push({ field: 'to', message: 'Informe o fim do período (to).' });
  } else if (modesCount > 1) {
    details.push({ field: 'from', message: 'Informe apenas um modo de filtro temporal: from/to, date ou week.' });
  } else if (hasFrom || hasTo) {
    from = parseRfc3339Instant(query.from);
    to = parseRfc3339Instant(query.to);
    if (!from) details.push({ field: 'from', message: 'Informe um instante RFC 3339 válido com fuso horário.' });
    if (!to) details.push({ field: 'to', message: 'Informe um instante RFC 3339 válido com fuso horário.' });
    if (from && to && to <= from) {
      details.push({ field: 'to', message: 'Deve ser posterior ao início.' });
    }
  } else if (hasDate) {
    if (typeof query.date !== 'string') {
      details.push({ field: 'date', message: 'Informe uma data válida no formato YYYY-MM-DD.' });
    } else if (details.every((d) => d.field !== 'timeZone')) {
      const window = resolveCivilDayWindow(query.date, timeZone, 1);
      if (!window) details.push({ field: 'date', message: 'Informe uma data válida no formato YYYY-MM-DD.' });
      else ({ from, to } = window);
    }
  } else if (hasWeek) {
    if (typeof query.week !== 'string') {
      details.push({ field: 'week', message: 'Informe uma data de referência válida no formato YYYY-MM-DD.' });
    } else if (details.every((d) => d.field !== 'timeZone')) {
      const match = CIVIL_DATE_REGEX.exec(query.week);
      if (!match || !isValidCalendarDate(Number(match[1]), Number(match[2]), Number(match[3]))) {
        details.push({ field: 'week', message: 'Informe uma data de referência válida no formato YYYY-MM-DD.' });
      } else {
        const refDate = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
        const dayOfWeek = refDate.getUTCDay();
        const mondayOffset = -((dayOfWeek + 6) % 7);
        const monday = new Date(Date.UTC(refDate.getUTCFullYear(), refDate.getUTCMonth(), refDate.getUTCDate() + mondayOffset));
        const mondayStr = monday.toISOString().slice(0, 10);
        const window = resolveCivilDayWindow(mondayStr, timeZone, 7);
        if (window) ({ from, to } = window);
      }
    }
  }

  if (details.length > 0 || !from || !to) {
    throw validationError('Dados inválidos.', details);
  }

  return { from, to, professionalId, patientId, seriesId, status };
}
