export type Role = 'ADMIN' | 'PARTNER';

export type SessionStatus = 'CONFIRMED' | 'COMPLETED' | 'MISSED' | 'CANCELLED';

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
  startsAt: string;
  endsAt: string;
  timeZone: string;
  status: SessionStatus;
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
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    details: ApiErrorDetail[];
  };
}
