import { parseCivilDate } from '../validation/fields';
import { BadRequestException } from '@nestjs/common';
import { AssessmentType } from '@prisma/client';

export type AssessmentMeasurement = { name: string; value: string; unit: string };

type Detail = { field: string; message: string };
type Data = {
  type: AssessmentType; templateVersion: number; assessmentDate: Date; complaint: string; history: string | null; goals: string | null;
  findings: string | null; limitations: string | null; treatmentPlan: string | null; measurements: AssessmentMeasurement[];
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

function validateMeasurements(value: unknown, errors: Detail[]): AssessmentMeasurement[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > 30) {
    errors.push({ field: 'measurements', message: 'Informe até 30 medidas válidas.' });
    return [];
  }
  const result: AssessmentMeasurement[] = [];
  value.forEach((item, index) => {
    if (!record(item) || Object.keys(item).some((k) => !['name', 'value', 'unit'].includes(k))) {
      errors.push({ field: `measurements[${index}]`, message: 'Cada medida deve conter nome, valor e unidade.' });
      return;
    }
    const clean = (raw: unknown, max: number) =>
      typeof raw === 'string' && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(raw) && raw.trim().length > 0 && raw.trim().length <= max
        ? raw.trim()
        : '';
    const name = clean(item.name, 80);
    const val = clean(item.value, 40);
    const unit = clean(item.unit, 30);
    if (!name || !val || !unit) {
      errors.push({ field: `measurements[${index}]`, message: 'Informe nome, valor e unidade da medida.' });
      return;
    }
    result.push({ name, value: val, unit });
  });
  return result;
}

const ASSESSMENT_ALLOWED_FIELDS = ['type', 'templateVersion', 'assessmentDate', 'complaint', 'history', 'goals', 'findings', 'limitations', 'treatmentPlan', 'measurements', 'specific'];

export function validateAssessment(body: unknown): Data {
  if (!record(body)) return invalid([{ field: 'body', message: 'Envie um objeto JSON.' }]);
  if (Object.keys(body).some((key) => !ASSESSMENT_ALLOWED_FIELDS.includes(key))) {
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
  const findings = optionalText(body.findings, 'findings', errors);
  const limitations = optionalText(body.limitations, 'limitations', errors);
  const treatmentPlan = optionalText(body.treatmentPlan, 'treatmentPlan', errors);
  const measurements = validateMeasurements(body.measurements, errors);

  let templateVersion = findings || limitations || treatmentPlan || measurements.length > 0 ? 2 : 1;
  if (body.templateVersion !== undefined && body.templateVersion !== null) {
    if (body.templateVersion !== 1 && body.templateVersion !== 2) {
      errors.push({ field: 'templateVersion', message: 'Versão de modelo inválida (use 1 ou 2).' });
    } else {
      templateVersion = body.templateVersion;
    }
  }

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
  return { type: type!, templateVersion, assessmentDate: assessmentDate!, complaint: complaint!, history, goals,
    findings, limitations, treatmentPlan, measurements,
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
  if (Object.keys(body).some((key) => !['expectedVersion', 'reason', 'templateVersion', 'assessmentDate', 'complaint', 'history', 'goals', 'findings', 'limitations', 'treatmentPlan', 'measurements', 'specific'].includes(key))) {
    return invalid([{ field: 'body', message: 'A retificação contém campos não permitidos.' }]);
  }
  const errors: Detail[] = [];
  const { expectedVersion, reason } = validateAmendmentMeta(body, errors);
  const assessmentData = validateAssessment({
    type: existingType,
    templateVersion: body.templateVersion,
    assessmentDate: body.assessmentDate,
    complaint: body.complaint,
    history: body.history,
    goals: body.goals,
    findings: body.findings,
    limitations: body.limitations,
    treatmentPlan: body.treatmentPlan,
    measurements: body.measurements,
    specific: body.specific,
  });
  if (errors.length) return invalid(errors);
  return { ...assessmentData, expectedVersion, reason };
}
