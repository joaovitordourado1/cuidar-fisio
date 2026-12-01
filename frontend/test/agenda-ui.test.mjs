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
const { calculateDayPositions } = loadModule('../src/components/agenda/WeekGrid.tsx', {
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
