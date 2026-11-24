const DAY_NAMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

export const DEFAULT_TIME_ZONE = 'America/Fortaleza';

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function parseCivilDate(isoDate: string): Date {
  return new Date(`${isoDate}T12:00:00`);
}

export function addDays(d: Date, days: number): Date {
  const next = new Date(d);
  next.setDate(next.getDate() + days);
  return next;
}

export function getMonday(d: Date): Date {
  return addDays(d, -((d.getDay() + 6) % 7));
}

export function getWeekDates(referenceDate: Date): Date[] {
  const monday = getMonday(referenceDate);
  return Array.from({ length: 5 }, (_, index) => addDays(monday, index));
}

export function formatShortDate(d: Date): string {
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '');
}

export function formatHumanDate(isoDate: string): string {
  if (!isoDate) return 'Não informado';
  return parseCivilDate(isoDate).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function getDayShortLabel(d: Date): string {
  return DAY_NAMES[d.getDay()].slice(0, 3);
}

export function buildFortalezaRfc3339(civilDate: string, timeHHMM: string): string {
  const cleanTime = timeHHMM.length === 5 ? `${timeHHMM}:00` : timeHHMM;
  return `${civilDate}T${cleanTime}-03:00`;
}

export function extractLocalCivilDate(utcIso: string, timeZone = DEFAULT_TIME_ZONE): string {
  const d = new Date(utcIso);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function extractLocalTimeHHMM(utcIso: string, timeZone = DEFAULT_TIME_ZONE): string {
  const d = new Date(utcIso);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('pt-BR', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.hour}:${parts.minute}`;
}

export function formatTimeInterval(startsAtIso: string, endsAtIso: string, timeZone = DEFAULT_TIME_ZONE): string {
  return `${extractLocalTimeHHMM(startsAtIso, timeZone)}–${extractLocalTimeHHMM(endsAtIso, timeZone)}`;
}

export function getDurationMinutes(startsAtIso: string, endsAtIso: string): number {
  return Math.max(0, Math.round((new Date(endsAtIso).getTime() - new Date(startsAtIso).getTime()) / 60000));
}

export function addMinutesToTimeHHMM(timeHHMM: string, minutesToAdd: number): string {
  const [hStr, mStr] = timeHHMM.split(':');
  const total = Number(hStr) * 60 + Number(mStr) + minutesToAdd;
  const clamped = Math.max(0, Math.min(23 * 60 + 59, total));
  return `${pad2(Math.floor(clamped / 60))}:${pad2(clamped % 60)}`;
}

export function hasHalfOpenOverlap(
  aStartIso: string,
  aEndIso: string,
  bStartIso: string,
  bEndIso: string,
): boolean {
  const aStart = new Date(aStartIso).getTime();
  const aEnd = new Date(aEndIso).getTime();
  const bStart = new Date(bStartIso).getTime();
  const bEnd = new Date(bEndIso).getTime();
  return aStart < bEnd && aEnd > bStart;
}

export function getInitials(name: string): string {
  return (name || 'P')
    .trim()
    .split(/\s+/)
    .map((part) => part[0]?.toUpperCase() || '')
    .slice(0, 2)
    .join('');
}

export function buildLocalWeeklyOccurrences(
  civilDate: string,
  startHHMM: string,
  endHHMM: string,
  repeatMonths: 1 | 2 | 3,
): { startsAt: string; endsAt: string }[] {
  const firstStart = new Date(buildFortalezaRfc3339(civilDate, startHHMM));
  const firstEnd = new Date(buildFortalezaRfc3339(civilDate, endHHMM));
  const durationMs = firstEnd.getTime() - firstStart.getTime();

  const [year, month, day] = civilDate.split('-').map(Number);
  const startCivilUtc = new Date(Date.UTC(year, month - 1, day));
  const limitCivilUtc = new Date(Date.UTC(year, month - 1 + repeatMonths, day));

  const list: { startsAt: string; endsAt: string }[] = [];
  let cursor = new Date(startCivilUtc.getTime());

  while (cursor < limitCivilUtc) {
    const occDateStr = `${cursor.getUTCFullYear()}-${pad2(cursor.getUTCMonth() + 1)}-${pad2(cursor.getUTCDate())}`;
    const occStart = new Date(buildFortalezaRfc3339(occDateStr, startHHMM));
    const occEnd = new Date(occStart.getTime() + durationMs);
    list.push({
      startsAt: occStart.toISOString(),
      endsAt: occEnd.toISOString(),
    });
    cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), cursor.getUTCDate() + 7));
  }

  return list;
}

