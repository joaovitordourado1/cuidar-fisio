import {
  PackageConsumptionReason as MotivoConsumoPacote,
  PackageCoverageType as ModalidadeCoberturaPacote,
  SessionStatus as EstadoAtendimento,
} from '@prisma/client';
import { erroValidacao, uuidValido, DetalheCampo } from '../agenda/agenda.validacao';

/**
 * Política centralizada (OCP) que determina se e por qual motivo uma sessão consome 1 unidade do pacote.
 * - COMPLETED (Realizado): consome 1 sessão por presença efetiva (COMPLETED_ATTENDANCE).
 * - MISSED (Faltou) em HEALTH_PLAN (Convênio): consome 1 sessão como falta sem aviso no convênio (UNNOTIFIED_HEALTH_PLAN_ABSENCE), sem virar presença.
 * - MISSED (Faltou) em PRIVATE (Particular): não consome sessão automaticamente.
 * - CONFIRMED (Confirmado) e CANCELLED (Desmarcado prévio): não consomem sessão.
 */
export function calcularMotivoConsumoPacote(
  status: EstadoAtendimento,
  modalidade: ModalidadeCoberturaPacote,
): MotivoConsumoPacote | null {
  if (status === EstadoAtendimento.COMPLETED) {
    return MotivoConsumoPacote.COMPLETED_ATTENDANCE;
  }
  if (status === EstadoAtendimento.MISSED && modalidade === ModalidadeCoberturaPacote.HEALTH_PLAN) {
    return MotivoConsumoPacote.UNNOTIFIED_HEALTH_PLAN_ABSENCE;
  }
  return null;
}

export function validarCriacaoPacote(entrada: unknown): {
  patientId: string;
  totalSessions: number;
  coverageType: ModalidadeCoberturaPacote;
} {
  if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada)) {
    throw erroValidacao('Dados inválidos.');
  }
  const corpo = entrada as Record<string, unknown>;
  const detalhes: DetalheCampo[] = [];

  const camposPermitidos = new Set(['patientId', 'totalSessions', 'coverageType']);
  for (const chave of Object.keys(corpo)) {
    if (!camposPermitidos.has(chave)) {
      detalhes.push({
        field: chave,
        message: 'Campo não permitido no pacote de sessões. Saldo de sessões não representa quitação financeira.',
      });
    }
  }

  const idPaciente = corpo.patientId;
  const totalSessoes = corpo.totalSessions;
  const modalidadeBruta = corpo.coverageType ?? ModalidadeCoberturaPacote.PRIVATE;

  if (!uuidValido(idPaciente)) {
    detalhes.push({ field: 'patientId', message: 'Identificador de paciente inválido.' });
  }
  if (
    typeof totalSessoes !== 'number' ||
    !Number.isSafeInteger(totalSessoes) ||
    totalSessoes < 1 ||
    totalSessoes > 200
  ) {
    detalhes.push({
      field: 'totalSessions',
      message: 'Informe uma quantidade inteira de sessões entre 1 e 200.',
    });
  }
  if (
    typeof modalidadeBruta !== 'string' ||
    ![ModalidadeCoberturaPacote.PRIVATE, ModalidadeCoberturaPacote.HEALTH_PLAN].includes(
      modalidadeBruta as ModalidadeCoberturaPacote,
    )
  ) {
    detalhes.push({
      field: 'coverageType',
      message: 'Modalidade inválida. Use PRIVATE ou HEALTH_PLAN.',
    });
  }

  if (detalhes.length > 0 || !uuidValido(idPaciente) || typeof totalSessoes !== 'number') {
    throw erroValidacao('Dados inválidos.', detalhes);
  }

  return {
    patientId: idPaciente,
    totalSessions: totalSessoes,
    coverageType: modalidadeBruta as ModalidadeCoberturaPacote,
  };
}
