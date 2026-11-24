import { Role as Perfil, SessionStatus as EstadoAtendimento } from '@prisma/client';
import { AuthenticatedRequest as RequisicaoAutenticada } from '../access/access.types';

export type UsuarioAtual = RequisicaoAutenticada['user'];

export interface SessaoSerializada {
  id: string;
  patientId: string;
  professionalId: string;
  packageId: string | null;
  seriesId: string | null;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  status: EstadoAtendimento;
  statusUpdatedAt: string | null;
  statusUpdatedById: string | null;
}

export interface AlteracaoStatusSerializada {
  id: string;
  sessionId: string;
  previousStatus: EstadoAtendimento | null;
  newStatus: EstadoAtendimento;
  changedById: string;
  changedBy: { id: string; name: string; role: Perfil };
  changedAt: string;
}

export interface ResultadoSerieSerializado {
  seriesId: string;
  repeatMonths: number;
  items: SessaoSerializada[];
}

export interface DetalheConflitoOcorrencia {
  field: string;
  message: string;
  startsAt: string;
  endsAt: string;
  conflictingSessionId: string;
}
