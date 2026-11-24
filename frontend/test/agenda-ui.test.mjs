import { test as testar } from 'node:test';
import verificar from 'node:assert/strict';
import { readFileSync as lerArquivo } from 'node:fs';
import { createRequire as criarRequire } from 'node:module';
import ts from 'typescript';

// Executa os próprios módulos TypeScript, sem duplicar suas regras nos testes.
function carregarModulo(caminho, dependencias = {}) {
  const codigo = lerArquivo(new URL(caminho, import.meta.url), 'utf8');
  const javascript = ts.transpileModule(codigo, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const modulo = { exports: {} };
  const requireOriginal = criarRequire(import.meta.url);
  const carregarDependencia = (nome) => dependencias[nome] ?? requireOriginal(nome);
  new Function('require', 'module', 'exports', javascript)(carregarDependencia, modulo, modulo.exports);
  return modulo.exports;
}

const datas = carregarModulo('../src/lib/date-time.ts');
const { calcularPosicoesDoDia } = carregarModulo('../src/components/agenda/WeekGrid.tsx', {
  '../../lib/date-time': datas,
  '../../lib/status': { CLASSES_STATUS: {} },
});

testar('duração variável e sobreposição de intervalos semiabertos', () => {
  const inicio = datas.montarDataFortalezaRfc3339('2026-12-01', '17:20');
  const fim = datas.montarDataFortalezaRfc3339('2026-12-01', '17:50');
  verificar.equal(datas.obterDuracaoMinutos(inicio, fim), 30);
  verificar.equal(datas.temSobreposicaoIntervalos(inicio, fim,
    datas.montarDataFortalezaRfc3339('2026-12-01', '17:40'),
    datas.montarDataFortalezaRfc3339('2026-12-01', '18:10')), true);
  verificar.equal(datas.temSobreposicaoIntervalos(inicio, fim,
    datas.montarDataFortalezaRfc3339('2026-12-01', '17:50'),
    datas.montarDataFortalezaRfc3339('2026-12-01', '18:20')), false);
});

testar('posicionamento real na grade atravessa a linha das 17 horas', () => {
  const [posicao] = calcularPosicoesDoDia([{
    startsAt: datas.montarDataFortalezaRfc3339('2026-12-01', '16:40'),
    endsAt: datas.montarDataFortalezaRfc3339('2026-12-01', '17:20'),
    timeZone: 'America/Fortaleza',
  }]);
  const linha17h = (17 - 8) * 84;
  verificar.ok(posicao.topPx < linha17h);
  verificar.ok(posicao.topPx + posicao.heightPx > linha17h);
});

testar('série semanal mantém horário e duração', () => {
  const serie = datas.montarOcorrenciasSemanaisLocais('2026-12-01', '17:20', '17:50', 1);
  verificar.equal(serie.length, 5);
  for (const ocorrencia of serie) {
    verificar.ok(ocorrencia.startsAt.endsWith('T20:20:00.000Z'));
    verificar.ok(ocorrencia.endsAt.endsWith('T20:50:00.000Z'));
    verificar.equal(datas.obterDuracaoMinutos(ocorrencia.startsAt, ocorrencia.endsAt), 30);
  }
});
