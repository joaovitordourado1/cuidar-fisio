import { parseCivilDate } from '../validation/fields';
import { BadRequestException } from '@nestjs/common';
import { AssessmentType } from '@prisma/client';

type Detail = { field: string; message: string };
type Data = {
  type: AssessmentType; assessmentDate: Date; complaint: string; history: string | null; goals: string | null;
  respiratoryPattern: string | null; respiratoryEffort: string | null; motorMovement: string | null; motorBalance: string | null;
};

function invalid(details: Detail[]): never {
  throw new BadRequestException({ error: { code: 'VALIDATION_ERROR', message: 'Dados inválidos.', details: details } });
}
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function optionalText(value: unknown, field: string, errors: Detail[]): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.length > 2000 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value)) {
    errors.push({ field: field, message: 'Informe texto de até 2000 caracteres.' });
    return null;
  }
  return value.trim() || null;
}

export function validateAssessment(body: unknown): Data {
  if (!record(body)) return invalid([{ field: 'body', message: 'Envie um objeto JSON.' }]);
  if (Object.keys(body).some((key) => !['type', 'assessmentDate', 'complaint', 'history', 'goals', 'specific'].includes(key))) {
    return invalid([{ field: 'body', message: 'A avaliação contém campos não permitidos.' }]);
  }
  const errors: Detail[] = [];
  const type = body.type === AssessmentType.RESPIRATORY || body.type === AssessmentType.MOTOR ? body.type : null;
  if (!type) errors.push({ field: 'type', message: 'Selecione RESPIRATORY ou MOTOR.' });

  const assessmentDate = parseCivilDate(body.assessmentDate);
  if (!assessmentDate) errors.push({ field: 'assessmentDate', message: 'Informe uma data válida no formato AAAA-MM-DD.' });
  const complaint = optionalText(body.complaint, 'complaint', errors);
  if (!complaint && !errors.some((error) => error.field === 'complaint')) errors.push({ field: 'complaint', message: 'Informe a queixa principal.' });
  const history = optionalText(body.history, 'history', errors);
  const goals = optionalText(body.goals, 'goals', errors);

  let respiratoryPattern: string | null = null, respiratoryEffort: string | null = null;
  let motorMovement: string | null = null, motorBalance: string | null = null;
  if (!record(body.specific)) {
    errors.push({ field: 'specific', message: 'Informe os campos do modelo escolhido.' });
  } else if (type) {
    const allowed = type === AssessmentType.RESPIRATORY ? ['pattern', 'effort'] : ['movement', 'balance'];
    if (Object.keys(body.specific).some((key) => !allowed.includes(key))) {
      errors.push({ field: 'specific', message: 'Há campos incompatíveis com o modelo escolhido.' });
    }
    if (type === AssessmentType.RESPIRATORY) {
      respiratoryPattern = optionalText(body.specific.pattern, 'specific.pattern', errors);
      respiratoryEffort = optionalText(body.specific.effort, 'specific.effort', errors);
      if (!respiratoryPattern && !respiratoryEffort) errors.push({ field: 'specific', message: 'Preencha ao menos um campo respiratório.' });
    } else {
      motorMovement = optionalText(body.specific.movement, 'specific.movement', errors);
      motorBalance = optionalText(body.specific.balance, 'specific.balance', errors);
      if (!motorMovement && !motorBalance) errors.push({ field: 'specific', message: 'Preencha ao menos um campo motor.' });
    }
  }
  if (errors.length) return invalid(errors);
  return { type: type!, assessmentDate: assessmentDate!, complaint: complaint!, history, goals,
    respiratoryPattern, respiratoryEffort, motorMovement, motorBalance };
}

export function validateAmendmentMeta(body: Record<string, unknown>, errors: Detail[]): { expectedVersion: number; reason: string } {
  const versionRaw = body.expectedVersion;
  const expectedVersion = typeof versionRaw === 'number' && Number.isSafeInteger(versionRaw) && versionRaw >= 1 ? versionRaw : 0;
  if (!expectedVersion) {
    errors.push({ field: 'expectedVersion', message: 'Informe a versão atual do registro para retificação.' });
  }
  const reasonRaw = typeof body.reason === 'string' && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(body.reason) ? body.reason.trim() : '';
  if (reasonRaw.length < 3 || reasonRaw.length > 500) {
    errors.push({ field: 'reason', message: 'Informe o motivo da retificação (3 a 500 caracteres).' });
  }
  return { expectedVersion, reason: reasonRaw };
}

export function validateAssessmentAmendment(body: unknown, existingType: AssessmentType): Data & { expectedVersion: number; reason: string } {
  if (!record(body)) return invalid([{ field: 'body', message: 'Envie um objeto JSON.' }]);
  if (Object.keys(body).some((key) => !['expectedVersion', 'reason', 'assessmentDate', 'complaint', 'history', 'goals', 'specific'].includes(key))) {
    return invalid([{ field: 'body', message: 'A retificação contém campos não permitidos.' }]);
  }
  const errors: Detail[] = [];
  const { expectedVersion, reason } = validateAmendmentMeta(body, errors);
  const assessmentData = validateAssessment({
    type: existingType,
    assessmentDate: body.assessmentDate,
    complaint: body.complaint,
    history: body.history,
    goals: body.goals,
    specific: body.specific,
  });
  if (errors.length) return invalid(errors);
  return { ...assessmentData, expectedVersion, reason };
}
