import { BadRequestException } from '@nestjs/common';
import {
  CollectionLocation,
  FinancialEntryCategory,
  FinancialEntryDirection,
  PaymentMethod,
  ServiceLocation,
} from '@prisma/client';
import { hasUuidFormat, parseCivilDate, positiveInteger } from '../validation/fields';

type Detail = { field: string; message: string };
const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;
const CONTROL_CHARS = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;
const MAX_CENTS = 100_000_000;

function invalid(details: Detail[], message = 'Dados financeiros inválidos.'): never {
  throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message, details } });
}

function asObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    invalid([{ field: 'body', message: 'Envie um objeto JSON.' }]);
  }
  return value as Record<string, unknown>;
}

function cleanText(value: unknown, min: number, max: number): string | null {
  if (typeof value !== 'string' || CONTROL_CHARS.test(value)) return null;
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) return null;
  return trimmed;
}

function parseCents(value: unknown, field: string, errors: Detail[]): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > MAX_CENTS) {
    errors.push({ field, message: `Informe um valor inteiro em centavos entre 1 e ${MAX_CENTS}.` });
    return 0;
  }
  return value;
}

function parseIdempotencyKey(raw: unknown, headerKey: string | undefined, errors: Detail[]): string | null {
  const candidate = raw !== undefined && raw !== null && raw !== '' ? raw : headerKey;
  if (candidate === undefined || candidate === null || candidate === '') return null;
  const key = cleanText(candidate, 8, 128);
  if (!key) {
    errors.push({ field: 'idempotencyKey', message: 'A chave de idempotência deve ter entre 8 e 128 caracteres.' });
    return null;
  }
  return key;
}

export function validateCreateEntry(body: unknown, headerKey?: string) {
  const data = asObject(body);
  const allowed = new Set([
    'direction', 'category', 'description', 'counterparty', 'competenceMonth', 'dueDate',
    'amountCents', 'serviceLocation', 'patientId', 'professionalId', 'packageId', 'sessionId', 'idempotencyKey',
  ]);
  const errors: Detail[] = [];
  for (const key of Object.keys(data)) {
    if (!allowed.has(key)) errors.push({ field: key, message: 'Campo não permitido.' });
  }

  const direction = Object.values(FinancialEntryDirection).includes(data.direction as FinancialEntryDirection)
    ? (data.direction as FinancialEntryDirection)
    : null;
  if (!direction) errors.push({ field: 'direction', message: 'Informe RECEIVABLE ou PAYABLE.' });

  const category = Object.values(FinancialEntryCategory).includes(data.category as FinancialEntryCategory)
    ? (data.category as FinancialEntryCategory)
    : null;
  if (!category) errors.push({ field: 'category', message: 'Categoria financeira inválida.' });

  if (direction && category) {
    const receivableCategories: FinancialEntryCategory[] = [
      FinancialEntryCategory.PATIENT_BILLING,
      FinancialEntryCategory.CLINIC_TRANSFER,
    ];
    const payableCategories: FinancialEntryCategory[] = [
      FinancialEntryCategory.PARTNER_PAYMENT,
      FinancialEntryCategory.OPERATIONAL_EXPENSE,
    ];
    if (direction === FinancialEntryDirection.RECEIVABLE && !receivableCategories.includes(category)) {
      errors.push({ field: 'category', message: 'Títulos a receber aceitam PATIENT_BILLING ou CLINIC_TRANSFER.' });
    }
    if (direction === FinancialEntryDirection.PAYABLE && !payableCategories.includes(category)) {
      errors.push({ field: 'category', message: 'Títulos a pagar aceitam PARTNER_PAYMENT ou OPERATIONAL_EXPENSE.' });
    }
  }

  const description = cleanText(data.description, 2, 300);
  if (!description) errors.push({ field: 'description', message: 'Informe uma descrição entre 2 e 300 caracteres.' });

  const counterparty = cleanText(data.counterparty, 2, 160);
  if (!counterparty) errors.push({ field: 'counterparty', message: 'Informe a contraparte (2 a 160 caracteres).' });

  const competenceMonth = typeof data.competenceMonth === 'string' && MONTH_PATTERN.test(data.competenceMonth)
    ? data.competenceMonth
    : null;
  if (!competenceMonth) errors.push({ field: 'competenceMonth', message: 'Informe a competência no formato YYYY-MM.' });

  const dueDate = parseCivilDate(data.dueDate);
  if (!dueDate) errors.push({ field: 'dueDate', message: 'Informe o vencimento no formato YYYY-MM-DD.' });

  const amountCents = parseCents(data.amountCents, 'amountCents', errors);

  let serviceLocation: ServiceLocation | null = null;
  if (data.serviceLocation !== undefined && data.serviceLocation !== null && data.serviceLocation !== '') {
    if (!Object.values(ServiceLocation).includes(data.serviceLocation as ServiceLocation)) {
      errors.push({ field: 'serviceLocation', message: 'Local de atendimento inválido (CLINIC ou HOME).' });
    } else {
      serviceLocation = data.serviceLocation as ServiceLocation;
    }
  }

  const optionalUuid = (field: string): string | null => {
    const value = data[field];
    if (value === undefined || value === null || value === '') return null;
    if (typeof value !== 'string' || !hasUuidFormat(value)) {
      errors.push({ field, message: `Identificador inválido para ${field}.` });
      return null;
    }
    return value;
  };

  const patientId = optionalUuid('patientId');
  const professionalId = optionalUuid('professionalId');
  const packageId = optionalUuid('packageId');
  const sessionId = optionalUuid('sessionId');
  const idempotencyKey = parseIdempotencyKey(data.idempotencyKey, headerKey, errors);

  if (errors.length) invalid(errors);

  return {
    direction: direction!,
    category: category!,
    description: description!,
    counterparty: counterparty!,
    competenceMonth: competenceMonth!,
    dueDate: dueDate!,
    amountCents,
    serviceLocation,
    patientId,
    professionalId,
    packageId,
    sessionId,
    idempotencyKey,
  };
}

export function validateCreateSettlement(
  body: unknown,
  entry: { direction: FinancialEntryDirection; serviceLocation: ServiceLocation | null; category: FinancialEntryCategory },
  headerKey?: string,
) {
  const data = asObject(body);
  const allowed = new Set(['amountCents', 'settlementDate', 'paymentMethod', 'collectionLocation', 'notes', 'idempotencyKey']);
  const errors: Detail[] = [];
  for (const key of Object.keys(data)) {
    if (!allowed.has(key)) errors.push({ field: key, message: 'Campo não permitido.' });
  }

  const amountCents = parseCents(data.amountCents, 'amountCents', errors);
  const settlementDate = parseCivilDate(data.settlementDate);
  if (!settlementDate) errors.push({ field: 'settlementDate', message: 'Informe a data da liquidação no formato YYYY-MM-DD.' });

  const paymentMethod = Object.values(PaymentMethod).includes(data.paymentMethod as PaymentMethod)
    ? (data.paymentMethod as PaymentMethod)
    : null;
  if (!paymentMethod) errors.push({ field: 'paymentMethod', message: 'Meio de pagamento inválido (PIX, CASH, CARD ou BANK_TRANSFER).' });

  let collectionLocation: CollectionLocation | null = null;
  if (data.collectionLocation !== undefined && data.collectionLocation !== null && data.collectionLocation !== '') {
    if (!Object.values(CollectionLocation).includes(data.collectionLocation as CollectionLocation)) {
      errors.push({ field: 'collectionLocation', message: 'Local de cobrança inválido (CLINIC ou HOME).' });
    } else {
      collectionLocation = data.collectionLocation as CollectionLocation;
    }
  }

  // Regra de cobrança domiciliar: local explícito obrigatório quando o título é domiciliar; em HOME só aceita PIX ou CASH.
  if (entry.direction === FinancialEntryDirection.RECEIVABLE && entry.serviceLocation === ServiceLocation.HOME && !collectionLocation) {
    errors.push({ field: 'collectionLocation', message: 'Informe explicitamente o local de cobrança (HOME ou CLINIC) para atendimentos domiciliares.' });
  }
  if (collectionLocation === CollectionLocation.HOME && paymentMethod && paymentMethod !== PaymentMethod.PIX && paymentMethod !== PaymentMethod.CASH) {
    errors.push({ field: 'paymentMethod', message: 'Cobrança domiciliar aceita apenas Pix (PIX) ou dinheiro (CASH).' });
  }

  let notes: string | null = null;
  if (data.notes !== undefined && data.notes !== null && data.notes !== '') {
    notes = cleanText(data.notes, 1, 500);
    if (!notes) errors.push({ field: 'notes', message: 'Observação inválida (até 500 caracteres).' });
  }
  const idempotencyKey = parseIdempotencyKey(data.idempotencyKey, headerKey, errors);

  if (errors.length) invalid(errors);

  return {
    amountCents,
    settlementDate: settlementDate!,
    paymentMethod: paymentMethod!,
    collectionLocation,
    notes,
    idempotencyKey,
  };
}

export function validateCreateReversal(body: unknown, headerKey?: string) {
  const data = asObject(body);
  const allowed = new Set(['reversedSettlementId', 'amountCents', 'settlementDate', 'reason', 'idempotencyKey']);
  const errors: Detail[] = [];
  for (const key of Object.keys(data)) {
    if (!allowed.has(key)) errors.push({ field: key, message: 'Campo não permitido.' });
  }

  const reversedSettlementId = typeof data.reversedSettlementId === 'string' && hasUuidFormat(data.reversedSettlementId)
    ? data.reversedSettlementId
    : null;
  if (!reversedSettlementId) {
    errors.push({ field: 'reversedSettlementId', message: 'Informe o identificador da liquidação a estornar.' });
  }

  const amountCents = parseCents(data.amountCents, 'amountCents', errors);
  const settlementDate = parseCivilDate(data.settlementDate);
  if (!settlementDate) errors.push({ field: 'settlementDate', message: 'Informe a data do estorno no formato YYYY-MM-DD.' });

  const reason = cleanText(data.reason, 3, 500);
  if (!reason) errors.push({ field: 'reason', message: 'Informe o motivo do estorno (3 a 500 caracteres).' });

  const idempotencyKey = parseIdempotencyKey(data.idempotencyKey, headerKey, errors);

  if (errors.length) invalid(errors);

  return {
    reversedSettlementId: reversedSettlementId!,
    amountCents,
    settlementDate: settlementDate!,
    reason: reason!,
    idempotencyKey,
  };
}

export function parseEntriesQuery(raw: Record<string, unknown>) {
  const allowed = new Set(['page', 'limit', 'competenceMonth', 'direction', 'category', 'status', 'patientId']);
  const errors: Detail[] = [];
  for (const key of Object.keys(raw)) {
    if (!allowed.has(key)) errors.push({ field: key, message: 'Parâmetro de consulta não suportado.' });
  }
  const page = raw.page === undefined || raw.page === '' ? 1 : positiveInteger(String(raw.page), 10000);
  const limit = raw.limit === undefined || raw.limit === '' ? 20 : positiveInteger(String(raw.limit), 50);
  if (page === null) errors.push({ field: 'page', message: 'Informe um inteiro entre 1 e 10000.' });
  if (limit === null) errors.push({ field: 'limit', message: 'Informe um inteiro entre 1 e 50.' });

  let competenceMonth: string | undefined;
  if (raw.competenceMonth !== undefined && raw.competenceMonth !== '') {
    if (typeof raw.competenceMonth !== 'string' || !MONTH_PATTERN.test(raw.competenceMonth)) {
      errors.push({ field: 'competenceMonth', message: 'Competência inválida (use YYYY-MM).' });
    } else {
      competenceMonth = raw.competenceMonth;
    }
  }

  let direction: FinancialEntryDirection | undefined;
  if (raw.direction !== undefined && raw.direction !== '') {
    if (!Object.values(FinancialEntryDirection).includes(raw.direction as FinancialEntryDirection)) {
      errors.push({ field: 'direction', message: 'Direção inválida (RECEIVABLE ou PAYABLE).' });
    } else {
      direction = raw.direction as FinancialEntryDirection;
    }
  }

  let category: FinancialEntryCategory | undefined;
  if (raw.category !== undefined && raw.category !== '') {
    if (!Object.values(FinancialEntryCategory).includes(raw.category as FinancialEntryCategory)) {
      errors.push({ field: 'category', message: 'Categoria inválida.' });
    } else {
      category = raw.category as FinancialEntryCategory;
    }
  }

  let status: 'OPEN' | 'PARTIAL' | 'SETTLED' | undefined;
  if (raw.status !== undefined && raw.status !== '') {
    if (!['OPEN', 'PARTIAL', 'SETTLED'].includes(String(raw.status))) {
      errors.push({ field: 'status', message: 'Status inválido (OPEN, PARTIAL ou SETTLED).' });
    } else {
      status = raw.status as 'OPEN' | 'PARTIAL' | 'SETTLED';
    }
  }

  let patientId: string | undefined;
  if (raw.patientId !== undefined && raw.patientId !== '') {
    if (typeof raw.patientId !== 'string' || !hasUuidFormat(raw.patientId)) {
      errors.push({ field: 'patientId', message: 'Identificador de paciente inválido.' });
    } else {
      patientId = raw.patientId;
    }
  }

  if (errors.length) invalid(errors, 'Parâmetro inválido.');
  return { page: page!, limit: limit!, competenceMonth, direction, category, status, patientId };
}

export function parseMonthQuery(raw: Record<string, unknown>): string {
  const allowed = new Set(['month']);
  for (const key of Object.keys(raw)) {
    if (!allowed.has(key)) invalid([{ field: key, message: 'Parâmetro de consulta não suportado.' }], 'Parâmetro inválido.');
  }
  if (raw.month === undefined || raw.month === '') {
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Fortaleza',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    return today.slice(0, 7);
  }
  if (typeof raw.month !== 'string' || !MONTH_PATTERN.test(raw.month)) {
    invalid([{ field: 'month', message: 'Informe o mês no formato YYYY-MM.' }], 'Parâmetro inválido.');
  }
  return raw.month;
}
