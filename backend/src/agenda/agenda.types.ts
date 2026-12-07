import { Role as Role, SessionStatus as StateAppointment, ServiceLocation } from '@prisma/client';
import { AuthenticatedRequest } from '../access/access.types';

export type CurrentUser = AuthenticatedRequest['user'];

export interface SerializedSession {
  id: string;
  patientId: string;
  professionalId: string;
  packageId: string | null;
  seriesId: string | null;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  serviceLocation: ServiceLocation | null;
  status: StateAppointment;
  statusUpdatedAt: string | null;
  statusUpdatedById: string | null;
}

export interface SerializedStatusChange {
  id: string;
  sessionId: string;
  previousStatus: StateAppointment | null;
  newStatus: StateAppointment;
  reason: string | null;
  changedById: string;
  changedBy: { id: string; name: string; role: Role };
  changedAt: string;
}

export interface SerializedSeriesResult {
  seriesId: string;
  repeatMonths: number;
  items: SerializedSession[];
}

export interface OccurrenceConflictDetail {
  field: string;
  message: string;
  startsAt: string;
  endsAt: string;
  conflictingSessionId?: string;
}
