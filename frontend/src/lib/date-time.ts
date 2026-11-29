const NOMES_DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

export const FUSO_HORARIO_PADRAO = 'America/Fortaleza';

export function completarDoisDigitos(n: number): string {
  return String(n).padStart(2, '0');
}

export function paraDataIso(d: Date): string {
  return `${d.getFullYear()}-${completarDoisDigitos(d.getMonth() + 1)}-${completarDoisDigitos(d.getDate())}`;
}

export function interpretarDataCivil(dataIso: string): Date {
  return new Date(`${dataIso}T12:00:00`);
}

export function adicionarDias(d: Date, dias: number): Date {
  const proximo = new Date(d);
  proximo.setDate(proximo.getDate() + dias);
  return proximo;
}

export function obterSegundaFeira(d: Date): Date {
  return adicionarDias(d, -((d.getDay() + 6) % 7));
}

export function obterDatasSemana(dataReferencia: Date): Date[] {
  const segundaFeira = obterSegundaFeira(dataReferencia);
  return Array.from({ length: 5 }, (_, indice) => adicionarDias(segundaFeira, indice));
}

export function formatarDataCurta(d: Date): string {
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '');
}

export function formatarDataLegivel(dataIso: string): string {
  if (!dataIso) return 'Não informado';
  return interpretarDataCivil(dataIso).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function obterNomeCurtoDia(d: Date): string {
  return NOMES_DIAS[d.getDay()].slice(0, 3);
}

export function montarDataFortalezaRfc3339(dataCivil: string, horario: string): string {
  const horarioLimpo = horario.length === 5 ? `${horario}:00` : horario;
  return `${dataCivil}T${horarioLimpo}-03:00`;
}

export function extrairDataCivilLocal(utcIso: string, fusoHorario = FUSO_HORARIO_PADRAO): string {
  const d = new Date(utcIso);
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: fusoHorario,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  return `${partes.year}-${partes.month}-${partes.day}`;
}

export function extrairHorarioLocal(utcIso: string, fusoHorario = FUSO_HORARIO_PADRAO): string {
  const d = new Date(utcIso);
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat('pt-BR', {
      timeZone: fusoHorario,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  return `${partes.hour}:${partes.minute}`;
}

export function formatarIntervaloHorario(inicioIso: string, fimIso: string, fusoHorario = FUSO_HORARIO_PADRAO): string {
  return `${extrairHorarioLocal(inicioIso, fusoHorario)}–${extrairHorarioLocal(fimIso, fusoHorario)}`;
}

export function obterDuracaoMinutos(inicioIso: string, fimIso: string): number {
  return Math.max(0, Math.round((new Date(fimIso).getTime() - new Date(inicioIso).getTime()) / 60000));
}

export function adicionarMinutosAoHorario(horario: string, minutosAdicionar: number): string {
  const [textoHora, textoMinuto] = horario.split(':');
  const total = Number(textoHora) * 60 + Number(textoMinuto) + minutosAdicionar;
  const limitado = Math.max(0, Math.min(23 * 60 + 59, total));
  return `${completarDoisDigitos(Math.floor(limitado / 60))}:${completarDoisDigitos(limitado % 60)}`;
}

export function temSobreposicaoIntervalos(
  inicioAIso: string,
  fimAIso: string,
  inicioBIso: string,
  fimBIso: string,
): boolean {
  const inicioA = new Date(inicioAIso).getTime();
  const fimA = new Date(fimAIso).getTime();
  const inicioB = new Date(inicioBIso).getTime();
  const fimB = new Date(fimBIso).getTime();
  return inicioA < fimB && fimA > inicioB;
}

export function gerarIdLocal(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (caractere) => {
    const aleatorio = Math.floor(Math.random() * 16);
    const valor = caractere === 'x' ? aleatorio : (aleatorio & 0x3) | 0x8;
    return valor.toString(16);
  });
}

export function obterIniciais(nome: string): string {
  return (nome || 'P')
    .trim()
    .split(/\s+/)
    .map((parte) => parte[0]?.toUpperCase() || '')
    .slice(0, 2)
    .join('');
}

export function montarOcorrenciasSemanaisLocais(
  dataCivil: string,
  horarioInicio: string,
  horarioFim: string,
  mesesRepeticao: 1 | 2 | 3,
): { startsAt: string; endsAt: string }[] {
  const primeiroInicio = new Date(montarDataFortalezaRfc3339(dataCivil, horarioInicio));
  const primeiroFim = new Date(montarDataFortalezaRfc3339(dataCivil, horarioFim));
  const duracaoMs = primeiroFim.getTime() - primeiroInicio.getTime();

  const [ano, mes, dia] = dataCivil.split('-').map(Number);
  const inicioCivilUtc = new Date(Date.UTC(ano, mes - 1, dia));
  const limiteCivilUtc = new Date(Date.UTC(ano, mes - 1 + mesesRepeticao, dia));

  const lista: { startsAt: string; endsAt: string }[] = [];
  let cursor = new Date(inicioCivilUtc.getTime());

  while (cursor < limiteCivilUtc) {
    const textoDataOcorrencia = `${cursor.getUTCFullYear()}-${completarDoisDigitos(cursor.getUTCMonth() + 1)}-${completarDoisDigitos(cursor.getUTCDate())}`;
    const inicioOcorrencia = new Date(montarDataFortalezaRfc3339(textoDataOcorrencia, horarioInicio));
    const fimOcorrencia = new Date(inicioOcorrencia.getTime() + duracaoMs);
    lista.push({
      startsAt: inicioOcorrencia.toISOString(),
      endsAt: fimOcorrencia.toISOString(),
    });
    cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth(), cursor.getUTCDate() + 7));
  }

  return lista;
}

