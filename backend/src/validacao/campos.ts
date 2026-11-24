// Formato aceito pelos módulos de pacientes e avaliações.
const FORMATO_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function temFormatoUuid(valor: string): boolean {
  return FORMATO_UUID.test(valor);
}

export function interpretarDataCivil(valor: unknown): Date | null {
  if (typeof valor !== 'string' || valor.length !== 10 || valor.startsWith('0000')) return null;
  const data = new Date(valor + 'T00:00:00.000Z');
  if (Number.isNaN(data.getTime())) return null;
  // O JavaScript normaliza dias inexistentes, como 31 de abril, para o mês seguinte.
  return data.toISOString().slice(0, 10) === valor ? data : null;
}

export function inteiroPositivo(valor: string, maximo: number): number | null {
  const numero = Number(valor);
  if (!Number.isSafeInteger(numero) || numero < 1 || numero > maximo) return null;
  return String(numero) === valor ? numero : null;
}
