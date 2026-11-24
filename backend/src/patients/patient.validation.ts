import { BadRequestException } from '@nestjs/common';

export type PatientFields = {
  name: string;
  birthDate: Date;
  cpf: string;
  phone: string;
  address: string;
  guardian: string | null;
};

type Input = Record<string, unknown>;
const fields = ['name', 'birthDate', 'cpf', 'phone', 'address', 'guardian'] as const;
type FieldName = typeof fields[number];
type Detail = { field: string; message: string };

function invalid(details: Detail[]): never {
  throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Dados inválidos.', details } });
}

export function parsePatientBody(body: unknown, partial: boolean): Input {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return invalid([{ field: 'body', message: 'Envie um objeto JSON.' }]);
  }
  const input = body as Input;
  const keys = Object.keys(input);
  if (keys.some((key) => !fields.includes(key as FieldName))) {
    return invalid([{ field: 'body', message: 'O cadastro contém campos não permitidos.' }]);
  }
  if (partial && keys.length === 0) return invalid([{ field: 'body', message: 'Informe ao menos um campo.' }]);
  return input;
}

function validCpf(cpf: string): boolean {
  if (/^(\d)\1{10}$/.test(cpf)) return false;
  const digits = [...cpf].map(Number);
  for (let index = 9; index <= 10; index++) {
    const sum = digits.slice(0, index).reduce((total, digit, i) => total + digit * (index + 1 - i), 0);
    if (((sum * 10) % 11) % 10 !== digits[index]) return false;
  }
  return true;
}

function text(value: unknown, min: number, max: number, letters: boolean): string | null {
  if (typeof value !== 'string' || /[\x00-\x1f\x7f]/.test(value)) return null;
  const cleaned = value.trim().replace(/\s+/g, ' ');
  if (cleaned.length < min || cleaned.length > max ||
      (letters && (!/^[\p{L}\p{M} .'-]+$/u.test(cleaned) || (cleaned.match(/\p{L}/gu)?.length || 0) < 2))) return null;
  return cleaned;
}

function todayInFortaleza(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Fortaleza', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const part = (name: string) => parts.find((item) => item.type === name)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function validatePatient(input: Input, now = new Date()): PatientFields {
  const details: Detail[] = [];
  const name = text(input.name, 2, 120, true);
  if (!name) details.push({ field: 'name', message: 'Informe um nome válido com 2 a 120 caracteres.' });

  let birthDate: Date | null = null;
  if (typeof input.birthDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.birthDate) && !input.birthDate.startsWith('0000')) {
    const value = new Date(`${input.birthDate}T00:00:00.000Z`);
    if (!Number.isNaN(value.getTime()) && value.toISOString().slice(0, 10) === input.birthDate && input.birthDate <= todayInFortaleza(now)) birthDate = value;
  }
  if (!birthDate) details.push({ field: 'birthDate', message: 'Informe uma data de nascimento válida, sem data futura.' });

  let cpf: string | null = null;
  if (typeof input.cpf === 'string' && /^(?:\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$/.test(input.cpf)) {
    const digits = input.cpf.replace(/\D/g, '');
    if (validCpf(digits)) cpf = digits;
  }
  if (!cpf) details.push({ field: 'cpf', message: 'Informe um CPF válido.' });

  let phone: string | null = null;
  if (typeof input.phone === 'string' && /^(?:\+?55[ .-]?)?(?:\([1-9][1-9]\)|[1-9][1-9])[ .-]?\d{4,5}[ .-]?\d{4}$/.test(input.phone.trim())) {
    let digits = input.phone.replace(/\D/g, '');
    if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) digits = digits.slice(2);
    if ((digits.length === 10 || digits.length === 11) && digits[0] !== '0' && digits[1] !== '0' && !/^(\d)\1+$/.test(digits)) phone = digits;
  }
  if (!phone) details.push({ field: 'phone', message: 'Informe telefone brasileiro válido com DDD.' });

  const address = text(input.address, 5, 240, false);
  if (!address) details.push({ field: 'address', message: 'Informe o endereço com 5 a 240 caracteres.' });

  const guardian = input.guardian === null || input.guardian === undefined ? null : text(input.guardian, 2, 120, true);
  if (input.guardian !== null && input.guardian !== undefined && !guardian) {
    details.push({ field: 'guardian', message: 'Informe um responsável válido ou null.' });
  } else if (birthDate && typeof input.birthDate === 'string') {
    const today = todayInFortaleza(now);
    const birth = input.birthDate;
    const age = Number(today.slice(0, 4)) - Number(birth.slice(0, 4)) - (today.slice(5) < birth.slice(5) ? 1 : 0);
    if (age < 18 && !guardian) details.push({ field: 'guardian', message: 'Responsável obrigatório para menores de 18 anos.' });
  }
  if (details.length) return invalid(details);
  return { name: name!, birthDate: birthDate!, cpf: cpf!, phone: phone!, address: address!, guardian };
}
