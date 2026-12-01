import { parseCivilDate } from '../validation/fields';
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

const FORMAT_CPF = /^(?:\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$/;

const FORMAT_PHONE = /^(?:\+?55[ .-]?)?(?:\([1-9][1-9]\)|[1-9][1-9])[ .-]?\d{4,5}[ .-]?\d{4}$/;

function invalid(details: Detail[]): never {
  throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Dados inválidos.', details: details } });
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

function allDigitsEqual(digits: string): boolean {
  return [...digits].every((digit) => digit === digits[0]);
}

function isValidCpf(cpf: string): boolean {
  if (allDigitsEqual(cpf)) return false;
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

  const today = todayInFortaleza(now);
  const birthDate = parseCivilDate(input.birthDate);
  const birthDateFuture = typeof input.birthDate === 'string' && input.birthDate > today;
  if (!birthDate || birthDateFuture) details.push({ field: 'birthDate', message: 'Informe uma data de nascimento válida, sem data futura.' });

  let cpf: string | null = null;
  if (typeof input.cpf === 'string' && FORMAT_CPF.test(input.cpf)) {
    const digits = input.cpf.replace(/\D/g, '');
    if (isValidCpf(digits)) cpf = digits;
  }
  if (!cpf) details.push({ field: 'cpf', message: 'Informe um CPF válido.' });

  let phone: string | null = null;
  if (typeof input.phone === 'string' && FORMAT_PHONE.test(input.phone.trim())) {
    let digits = input.phone.replace(/\D/g, '');
    if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) digits = digits.slice(2);
    if ((digits.length === 10 || digits.length === 11) && digits[0] !== '0' && digits[1] !== '0' && !allDigitsEqual(digits)) phone = digits;
  }
  if (!phone) details.push({ field: 'phone', message: 'Informe telefone brasileiro válido com DDD.' });

  const address = text(input.address, 5, 240, false);
  if (!address) details.push({ field: 'address', message: 'Informe o endereço com 5 a 240 caracteres.' });

  const guardian = input.guardian === null || input.guardian === undefined ? null : text(input.guardian, 2, 120, true);
  if (input.guardian !== null && input.guardian !== undefined && !guardian) {
    details.push({ field: 'guardian', message: 'Informe um responsável válido ou null.' });
  } else if (birthDate && !birthDateFuture && typeof input.birthDate === 'string') {
    const birth = input.birthDate;
    const age = Number(today.slice(0, 4)) - Number(birth.slice(0, 4)) - (today.slice(5) < birth.slice(5) ? 1 : 0);
    if (age < 18 && !guardian) details.push({ field: 'guardian', message: 'Responsável obrigatório para menores de 18 anos.' });
  }
  if (details.length) return invalid(details);
  return { name: name!, birthDate: birthDate!, cpf: cpf!, phone: phone!, address: address!, guardian };
}
