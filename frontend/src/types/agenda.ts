export type Role = 'ADMIN' | 'PARTNER';

export type SessionStatus = 'CONFIRMED' | 'COMPLETED' | 'MISSED' | 'CANCELLED';

export type SeriesEditScope = 'SINGLE' | 'THIS_AND_FUTURE' | 'ALL';

export type RepeatMonths = 0 | 1 | 2 | 3;

export interface AuthProfessional {
  id: string;
  name: string;
  role: Role;
}

export interface LoginResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  professional: AuthProfessional;
}

export interface ApiSession {
  id: string;
  patientId: string;
  professionalId: string;
  packageId: string | null;
  seriesId?: string | null;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  status: SessionStatus;
  statusUpdatedAt?: string | null;
  statusUpdatedById?: string | null;
}

export interface ApiSessionStatusChange {
  id: string;
  sessionId: string;
  previousStatus: SessionStatus | null;
  newStatus: SessionStatus;
  changedById: string;
  changedBy: {
    id: string;
    name: string;
    role: Role;
  };
  changedAt: string;
}

export interface ApiSeriesCreateResponse {
  seriesId: string;
  repeatMonths: number;
  items: ApiSession[];
}

export interface PatientCatalogItem {
  id: string;
  name: string;
}

export interface ProfessionalCatalogItem {
  id: string;
  name: string;
  role?: Role;
}

export interface ApiErrorDetail {
  field: string;
  message: string;
  startsAt?: string;
  endsAt?: string;
  conflictingSessionId?: string;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    details: ApiErrorDetail[];
  };
}
