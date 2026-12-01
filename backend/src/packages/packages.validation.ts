import {
  PackageConsumptionReason as PackageConsumptionReason,
  PackageCoverageType as PackageCoverageType,
  SessionStatus as StateAppointment,
} from '@prisma/client';
import { validationError, isValidUuid, FieldDetail } from '../agenda/agenda.validation';

/**
 * Política centralizada (OCP) que determina se e por qual motivo uma sessão consome 1 unidade do pacote.
 * - COMPLETED (Realizado): consome 1 sessão por presença efetiva (COMPLETED_ATTENDANCE).
 * - MISSED (Faltou) em HEALTH_PLAN (Convênio): consome 1 sessão como falta sem aviso no convênio (UNNOTIFIED_HEALTH_PLAN_ABSENCE), sem virar presença.
 * - MISSED (Faltou) em PRIVATE (Particular): não consome sessão automaticamente.
 * - CONFIRMED (Confirmado) e CANCELLED (Desmarcado prévio): não consomem sessão.
 */
export function calculatePackageConsumptionReason(
  status: StateAppointment,
  coverageType: PackageCoverageType,
): PackageConsumptionReason | null {
  if (status === StateAppointment.COMPLETED) {
    return PackageConsumptionReason.COMPLETED_ATTENDANCE;
  }
  if (status === StateAppointment.MISSED && coverageType === PackageCoverageType.HEALTH_PLAN) {
    return PackageConsumptionReason.UNNOTIFIED_HEALTH_PLAN_ABSENCE;
  }
  return null;
}

export function validatePackageCreation(input: unknown): {
  patientId: string;
  totalSessions: number;
  coverageType: PackageCoverageType;
} {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw validationError('Dados inválidos.');
  }
  const body = input as Record<string, unknown>;
  const details: FieldDetail[] = [];

  const allowedFields = new Set(['patientId', 'totalSessions', 'coverageType']);
  for (const key of Object.keys(body)) {
    if (!allowedFields.has(key)) {
      details.push({
        field: key,
        message: 'Campo não permitido no pacote de sessões. Saldo de sessões não representa quitação financeira.',
      });
    }
  }

  const patientId = body.patientId;
  const totalSessions = body.totalSessions;
  const rawCoverageType = body.coverageType ?? PackageCoverageType.PRIVATE;

  if (!isValidUuid(patientId)) {
    details.push({ field: 'patientId', message: 'Identificador de paciente inválido.' });
  }
  if (
    typeof totalSessions !== 'number' ||
    !Number.isSafeInteger(totalSessions) ||
    totalSessions < 1 ||
    totalSessions > 200
  ) {
    details.push({
      field: 'totalSessions',
      message: 'Informe uma quantidade inteira de sessões entre 1 e 200.',
    });
  }
  if (
    typeof rawCoverageType !== 'string' ||
    ![PackageCoverageType.PRIVATE, PackageCoverageType.HEALTH_PLAN].includes(
      rawCoverageType as PackageCoverageType,
    )
  ) {
    details.push({
      field: 'coverageType',
      message: 'Modalidade inválida. Use PRIVATE ou HEALTH_PLAN.',
    });
  }

  if (details.length > 0 || !isValidUuid(patientId) || typeof totalSessions !== 'number') {
    throw validationError('Dados inválidos.', details);
  }

  return {
    patientId: patientId,
    totalSessions: totalSessions,
    coverageType: rawCoverageType as PackageCoverageType,
  };
}
