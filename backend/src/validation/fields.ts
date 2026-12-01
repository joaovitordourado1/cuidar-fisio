// Formato aceito pelos módulos de pacientes e avaliações.
const FORMAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function hasUuidFormat(value: string): boolean {
  return FORMAT_UUID.test(value);
}

export function parseCivilDate(value: unknown): Date | null {
  if (typeof value !== 'string' || value.length !== 10 || value.startsWith('0000')) return null;
  const data = new Date(value + 'T00:00:00.000Z');
  if (Number.isNaN(data.getTime())) return null;
  // O JavaScript normaliza dias inexistentes, como 31 de abril, para o mês seguinte.
  return data.toISOString().slice(0, 10) === value ? data : null;
}

export function positiveInteger(value: string, maximum: number): number | null {
  const numberValue = Number(value);
  if (!Number.isSafeInteger(numberValue) || numberValue < 1 || numberValue > maximum) return null;
  return String(numberValue) === value ? numberValue : null;
}
