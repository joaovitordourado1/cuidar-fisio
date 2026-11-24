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
