import { test } from 'node:test';
import assert from 'node:assert/strict';

function buildFortalezaRfc3339(civilDate, timeHHMM) {
  const cleanTime = timeHHMM.length === 5 ? `${timeHHMM}:00` : timeHHMM;
  return `${civilDate}T${cleanTime}-03:00`;
}

function hasHalfOpenOverlap(aStartIso, aEndIso, bStartIso, bEndIso) {
  const aStart = new Date(aStartIso).getTime();
  const aEnd = new Date(aEndIso).getTime();
  const bStart = new Date(bStartIso).getTime();
  const bEnd = new Date(bEndIso).getTime();
  return aStart < bEnd && aEnd > bStart;
}

function getDurationMinutes(startsAtIso, endsAtIso) {
  return Math.max(0, Math.round((new Date(endsAtIso).getTime() - new Date(startsAtIso).getTime()) / 60000));
}

test('utilitários da agenda React: duração variável (17:20–17:50) e intervalo semiaberto [início, fim)', () => {
  const s1Start = buildFortalezaRfc3339('2026-12-01', '17:20');
  const s1End = buildFortalezaRfc3339('2026-12-01', '17:50');
  assert.equal(getDurationMinutes(s1Start, s1End), 30);

  // 17:40–18:10 conflita com 17:20–17:50
  const conflictStart = buildFortalezaRfc3339('2026-12-01', '17:40');
  const conflictEnd = buildFortalezaRfc3339('2026-12-01', '18:10');
  assert.equal(hasHalfOpenOverlap(s1Start, s1End, conflictStart, conflictEnd), true);

  // 17:50–18:20 é permitido (adjacente em intervalo semiaberto)
  const allowedStart = buildFortalezaRfc3339('2026-12-01', '17:50');
  const allowedEnd = buildFortalezaRfc3339('2026-12-01', '18:20');
  assert.equal(hasHalfOpenOverlap(s1Start, s1End, allowedStart, allowedEnd), false);
});

test('posicionamento vertical na grade semanal: sessão 16:40–17:20 atravessa a linha das 17:00', () => {
  const START_HOUR = 8;
  const HOUR_HEIGHT_PX = 84;
  const PX_PER_MINUTE = HOUR_HEIGHT_PX / 60;

  const computeBounds = (startHHMM, endHHMM) => {
    const [sh, sm] = startHHMM.split(':').map(Number);
    const [eh, em] = endHHMM.split(':').map(Number);
    const startMin = (sh - START_HOUR) * 60 + sm;
    const durationMin = eh * 60 + em - (sh * 60 + sm);
    const topPx = Math.round(startMin * PX_PER_MINUTE) + 2;
    const heightPx = Math.max(26, Math.round(durationMin * PX_PER_MINUTE) - 4);
    return { topPx, bottomPx: topPx + heightPx };
  };

  const line17hPx = (17 - START_HOUR) * HOUR_HEIGHT_PX; // 756px
  const s1640to1720 = computeBounds('16:40', '17:20');

  // Começa antes da linha das 17:00 (no bloco das 16h) e termina depois da linha das 17:00 (no bloco das 17h)
  assert.ok(s1640to1720.topPx < line17hPx);
  assert.ok(s1640to1720.bottomPx > line17hPx);
});

test('geração de série semanal no frontend mantém minuto de início e duração por 1 a 3 meses', () => {
  const pad2 = (n) => String(n).padStart(2, '0');
  const buildLocalWeeklyOccurrences = (civilDate, startHHMM, endHHMM, repeatMonths) => {
    const firstStart = new Date(buildFortalezaRfc3339(civilDate, startHHMM));
    const firstEnd = new Date(buildFortalezaRfc3339(civilDate, endHHMM));
    const durationMs = firstEnd.getTime() - firstStart.getTime();
    const [year, month, day] = civilDate.split('-').map(Number);
    const startCivilUtc = new Date(Date.UTC(year, month - 1, day));
    const limitCivilUtc = new Date(Date.UTC(year, month - 1 + repeatMonths, day));
    const list = [];
    let cursor = new Date(startCivilUtc.getTime());
    while (cursor < limitCivilUtc) {
      const occDateStr = `${cursor.getUTCFullYear()}-${pad2(cursor.getUTCMonth() + 1)}-${pad2(cursor.getUTCDate())}`;
      const occStart = new Date(buildFortalezaRfc3339(occDateStr, startHHMM));
      const occEnd = new Date(occStart.getTime() + durationMs);
      list.push({ startsAt: occStart.toISOString(), endsAt: occEnd.toISOString() });
      cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), cursor.getUTCDate() + 7));
    }
    return list;
  };

  const series = buildLocalWeeklyOccurrences('2026-12-01', '17:20', '17:50', 1);
  assert.equal(series.length, 5);
  for (const item of series) {
    assert.ok(item.startsAt.endsWith('T20:20:00.000Z'));
    assert.ok(item.endsAt.endsWith('T20:50:00.000Z'));
    assert.equal(getDurationMinutes(item.startsAt, item.endsAt), 30);
  }
});
