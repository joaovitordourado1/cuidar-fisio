import { test as test } from 'node:test';
import check from 'node:assert/strict';
import { readFileSync as readFile } from 'node:fs';
import { createRequire as createRequire } from 'node:module';
import ts from 'typescript';

// Executa os próprios módulos TypeScript, sem duplicar suas regras nos testes.
function loadModule(path, dependencies = {}) {
  const code = readFile(new URL(path, import.meta.url), 'utf8');
  const javascript = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  const requireOriginal = createRequire(import.meta.url);
  const loadDependency = (name) => dependencies[name] ?? requireOriginal(name);
  new Function('require', 'module', 'exports', javascript)(loadDependency, module, module.exports);
  return module.exports;
}

const dates = loadModule('../src/lib/date-time.ts');
const { calculateDayPositions, getGridBounds } = loadModule('../src/components/agenda/WeekGrid.tsx', {
  '../../lib/date-time': dates,
  '../../lib/status': { STATUS_CLASSES: {} },
});

test('duração variável e sobreposição de intervalos semiabertos', () => {
  const startsAt = dates.buildFortalezaRfc3339('2026-12-01', '17:20');
  const end = dates.buildFortalezaRfc3339('2026-12-01', '17:50');
  check.equal(dates.getDurationMinutes(startsAt, end), 30);
  check.equal(dates.hasHalfOpenOverlap(startsAt, end,
    dates.buildFortalezaRfc3339('2026-12-01', '17:40'),
    dates.buildFortalezaRfc3339('2026-12-01', '18:10')), true);
  check.equal(dates.hasHalfOpenOverlap(startsAt, end,
    dates.buildFortalezaRfc3339('2026-12-01', '17:50'),
    dates.buildFortalezaRfc3339('2026-12-01', '18:20')), false);
});

test('posicionamento real na grade atravessa a linha das 17 horas', () => {
  const [position] = calculateDayPositions([{
    startsAt: dates.buildFortalezaRfc3339('2026-12-01', '16:40'),
    endsAt: dates.buildFortalezaRfc3339('2026-12-01', '17:20'),
    timeZone: 'America/Fortaleza',
  }]);
  const lineAt17 = (17 - 8) * 84;
  check.ok(position.topPx < lineAt17);
  check.ok(position.topPx + position.heightPx > lineAt17);
});

test('série semanal mantém horário e duração', () => {
  const series = dates.buildLocalWeeklyOccurrences('2026-12-01', '17:20', '17:50', 1);
  check.equal(series.length, 5);
  for (const occurrence of series) {
    check.ok(occurrence.startsAt.endsWith('T20:20:00.000Z'));
    check.ok(occurrence.endsAt.endsWith('T20:50:00.000Z'));
    check.equal(dates.getDurationMinutes(occurrence.startsAt, occurrence.endsAt), 30);
  }
});

test('semana civil inclui sábado e domingo, também ao selecionar domingo', () => {
  const week = dates.getWeekDates(dates.parseCivilDate('2026-12-06')).map(dates.toIsoDate);
  check.deepEqual(week, ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
});

test('grade amplia limites e posiciona atendimentos antes das 8h e após as 20h', () => {
  const early = { startsAt: dates.buildFortalezaRfc3339('2026-12-05', '06:30'), endsAt: dates.buildFortalezaRfc3339('2026-12-05', '07:00'), timeZone: 'America/Fortaleza' };
  const late = { startsAt: dates.buildFortalezaRfc3339('2026-12-06', '21:15'), endsAt: dates.buildFortalezaRfc3339('2026-12-06', '22:00'), timeZone: 'America/Fortaleza' };
  const bounds = getGridBounds([early, late]);
  check.deepEqual(bounds, { startHour: 6, endHour: 22 });
  check.equal(calculateDayPositions([early], bounds.startHour)[0].topPx, 44);
  check.equal(calculateDayPositions([late], bounds.startHour)[0].topPx, 1283);
});

test('sessão que ultrapassa a meia-noite não cria uma grade ilimitada', () => {
  const session = { startsAt: dates.buildFortalezaRfc3339('2026-12-06', '23:30'), endsAt: dates.buildFortalezaRfc3339('2026-12-08', '01:00'), timeZone: 'America/Fortaleza' };
  check.deepEqual(getGridBounds([session]), { startHour: 8, endHour: 24 });
  check.equal(calculateDayPositions([session])[0].heightPx, 38);
});
