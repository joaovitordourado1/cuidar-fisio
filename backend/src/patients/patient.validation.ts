import { interpretarDataCivil } from '../validacao/campos';
import { BadRequestException } from '@nestjs/common';

export type CamposPaciente = {
  name: string;
  birthDate: Date;
  cpf: string;
  phone: string;
  address: string;
  guardian: string | null;
};

type Input = Record<string, unknown>;
const campos = ['name', 'birthDate', 'cpf', 'phone', 'address', 'guardian'] as const;
type FieldName = typeof campos[number];
type Detail = { field: string; message: string };

const FORMATO_CPF = /^(?:\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$/;

const FORMATO_TELEFONE = /^(?:\+?55[ .-]?)?(?:\([1-9][1-9]\)|[1-9][1-9])[ .-]?\d{4,5}[ .-]?\d{4}$/;

function invalid(detalhes: Detail[]): never {
  throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Dados inválidos.', details: detalhes } });
}

export function interpretarCorpoPaciente(corpo: unknown, parcial: boolean): Input {
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) {
    return invalid([{ field: 'body', message: 'Envie um objeto JSON.' }]);
  }
  const entrada = corpo as Input;
  const keys = Object.keys(entrada);
  if (keys.some((chave) => !campos.includes(chave as FieldName))) {
    return invalid([{ field: 'body', message: 'O cadastro contém campos não permitidos.' }]);
  }
  if (parcial && keys.length === 0) return invalid([{ field: 'body', message: 'Informe ao menos um campo.' }]);
  return entrada;
}

function todosDigitosIguais(digitos: string): boolean {
  return [...digitos].every((digito) => digito === digitos[0]);
}

function cpfValido(cpf: string): boolean {
  if (todosDigitosIguais(cpf)) return false;
  const digits = [...cpf].map(Number);
  for (let index = 9; index <= 10; index++) {
    const sum = digits.slice(0, index).reduce((total, digit, i) => total + digit * (index + 1 - i), 0);
    if (((sum * 10) % 11) % 10 !== digits[index]) return false;
  }
  return true;
}

function text(valor: unknown, min: number, max: number, letters: boolean): string | null {
  if (typeof valor !== 'string' || /[\x00-\x1f\x7f]/.test(valor)) return null;
  const cleaned = valor.trim().replace(/\s+/g, ' ');
  if (cleaned.length < min || cleaned.length > max ||
      (letters && (!/^[\p{L}\p{M} .'-]+$/u.test(cleaned) || (cleaned.match(/\p{L}/gu)?.length || 0) < 2))) return null;
  return cleaned;
}

function hojeEmFortaleza(agora: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Fortaleza', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(agora);
  const part = (nome: string) => parts.find((item) => item.type === nome)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function validarPaciente(entrada: Input, agora = new Date()): CamposPaciente {
  const detalhes: Detail[] = [];
  const nome = text(entrada.name, 2, 120, true);
  if (!nome) detalhes.push({ field: 'name', message: 'Informe um nome válido com 2 a 120 caracteres.' });

  const hoje = hojeEmFortaleza(agora);
  const dataNascimento = interpretarDataCivil(entrada.birthDate);
  const nascimentoFuturo = typeof entrada.birthDate === 'string' && entrada.birthDate > hoje;
  if (!dataNascimento || nascimentoFuturo) detalhes.push({ field: 'birthDate', message: 'Informe uma data de nascimento válida, sem data futura.' });

  let cpf: string | null = null;
  if (typeof entrada.cpf === 'string' && FORMATO_CPF.test(entrada.cpf)) {
    const digits = entrada.cpf.replace(/\D/g, '');
    if (cpfValido(digits)) cpf = digits;
  }
  if (!cpf) detalhes.push({ field: 'cpf', message: 'Informe um CPF válido.' });

  let telefone: string | null = null;
  if (typeof entrada.phone === 'string' && FORMATO_TELEFONE.test(entrada.phone.trim())) {
    let digits = entrada.phone.replace(/\D/g, '');
    if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) digits = digits.slice(2);
    if ((digits.length === 10 || digits.length === 11) && digits[0] !== '0' && digits[1] !== '0' && !todosDigitosIguais(digits)) telefone = digits;
  }
  if (!telefone) detalhes.push({ field: 'phone', message: 'Informe telefone brasileiro válido com DDD.' });

  const endereco = text(entrada.address, 5, 240, false);
  if (!endereco) detalhes.push({ field: 'address', message: 'Informe o endereço com 5 a 240 caracteres.' });

  const guardian = entrada.guardian === null || entrada.guardian === undefined ? null : text(entrada.guardian, 2, 120, true);
  if (entrada.guardian !== null && entrada.guardian !== undefined && !guardian) {
    detalhes.push({ field: 'guardian', message: 'Informe um responsável válido ou null.' });
  } else if (dataNascimento && !nascimentoFuturo && typeof entrada.birthDate === 'string') {
    const nascimento = entrada.birthDate;
    const idade = Number(hoje.slice(0, 4)) - Number(nascimento.slice(0, 4)) - (hoje.slice(5) < nascimento.slice(5) ? 1 : 0);
    if (idade < 18 && !guardian) detalhes.push({ field: 'guardian', message: 'Responsável obrigatório para menores de 18 anos.' });
  }
  if (detalhes.length) return invalid(detalhes);
  return { name: nome!, birthDate: dataNascimento!, cpf: cpf!, phone: telefone!, address: endereco!, guardian };
}
