export type Role = 'ADMIN' | 'USER' | 'PARTNER';

export type SessionStatus = 'CONFIRMED' | 'COMPLETED' | 'MISSED' | 'CANCELLED';

export type SeriesEditScope = 'SINGLE' | 'THIS_AND_FUTURE' | 'ALL';

export type RepeatMonths = 0 | 1 | 2 | 3;

export type PackageCoverageType = 'PRIVATE' | 'HEALTH_PLAN';

export type PackageConsumptionReason =
  | 'COMPLETED_ATTENDANCE'
  | 'UNNOTIFIED_HEALTH_PLAN_ABSENCE';

export interface ApiPackageConsumption {
  id: string;
  packageId: string;
  sessionId: string;
  sessionStatus: SessionStatus;
  sessionStartsAt: string;
  sessionEndsAt: string;
  reason: PackageConsumptionReason;
  recordedById: string;
  recordedAt: string;
}

export interface ApiPackage {
  id: string;
  patientId: string;
  coverageType: PackageCoverageType;
  totalSessions: number;
  usedSessions: number;
  remainingSessions: number;
  completedSessionsCount: number;
  healthPlanBillableAbsencesCount: number;
  consumptions: ApiPackageConsumption[];
}

export interface ApiPatientAttendanceItem {
  sessionId: string;
  patientId: string;
  attendanceDate: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  status: 'COMPLETED';
  professional: {
    id: string;
    name: string;
  };
  packageId: string | null;
}

export interface ApiAttendanceHistoryResponse {
  patientId: string;
  patientName: string;
  totalCompleted: number;
  items: ApiPatientAttendanceItem[];
  page: number;
  limit: number;
  hasMore: boolean;
}

export interface ApiPatientSessionItem {
  sessionId: string;
  patientId: string;
  sessionDate: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  status: SessionStatus;
  serviceLocation: 'CLINIC' | 'HOME' | null;
  professional: {
    id: string;
    name: string;
  };
  packageId: string | null;
  consumptionReason: PackageConsumptionReason | null;
}

export interface ApiPatientSessionsResponse {
  patientId: string;
  patientName: string;
  totalSessions: number;
  items: ApiPatientSessionItem[];
  page: number;
  limit: number;
  hasMore: boolean;
}

export interface ApiWeeklyOperationalSummary {
  weekStart: string;
  weekEnd: string;
  timeZone: string;
  scope: {
    role: Role;
    professionalId: string | null;
  };
  totals: {
    completed: number;
    missed: number;
    cancelled: number;
    confirmed: number;
    totalScheduled: number;
  };
  absentPatients: {
    patientId: string;
    patientName: string;
    missedCount: number;
    cancelledCount: number;
  }[];
}

export interface ApiMonthlyOperationalSummary {
  month: string;
  timeZone: string;
  scope: {
    role: Role;
    professionalId: string | null;
  };
  totals: {
    completed: number;
    missed: number;
    cancelled: number;
    confirmed: number;
    totalScheduled: number;
  };
}

export interface AuthProfessional {
  id: string;
  name: string;
  username?: string;
  role: Role;
}

export interface LoginResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  professional: AuthProfessional;
}

export interface ManagedUserApi {
  id: string;
  professionalId: string;
  clinicId?: string | null;
  clinicName?: string | null;
  name: string;
  username: string;
  email: string | null;
  role: Role;
  active: boolean;
}

export interface ManagedUsersResponse {
  items: ManagedUserApi[];
  allowedRolesToCreate: Role[];
}

export interface CreateUserInput {
  name: string;
  username: string;
  password: string;
  role: Role;
  email?: string;
  clinicId?: string;
}

export interface UpdateUserInput {
  name: string;
  username: string;
  email: string | null;
  role: Role;
  password?: string;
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
  serviceLocation?: 'CLINIC' | 'HOME' | null;
  status: SessionStatus;
  statusUpdatedAt?: string | null;
  statusUpdatedById?: string | null;
}

export interface ApiSessionStatusChange {
  id: string;
  sessionId: string;
  previousStatus: SessionStatus | null;
  newStatus: SessionStatus;
  reason?: string | null;
  changedById: string;
  changedBy: {
    id: string;
    name: string;
    role: Role;
  };
  changedAt: string;
}

export interface ApiPendingEvolutionItem {
  sessionId: string;
  sessionDate: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  serviceLocation: 'CLINIC' | 'HOME' | null;
  patient: { id: string; name: string };
  professional: { id: string; name: string };
}

export interface ApiPendingEvolutionsResponse {
  totalPending: number;
  items: ApiPendingEvolutionItem[];
  page: number;
  limit: number;
  hasMore: boolean;
}

export interface ApiSessionPackageChange {
  id: string;
  sessionId: string;
  previousPackageId: string | null;
  newPackageId: string | null;
  reason: string | null;
  changedAt: string;
  changedBy: { id: string; name: string; role: Role };
}

export interface ApiSeriesCreateResponse {
  seriesId: string;
  repeatMonths: number;
  items: ApiSession[];
}

export interface PatientCatalogItem {
  id: string;
  name: string;
  guardian?: string | null;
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

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details: ApiErrorDetail[];
  };
}

export interface SessionFormData {
  sessionId?: string;
  patientId: string;
  professionalId: string;
  packageId?: string | null;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  serviceLocation?: 'CLINIC' | 'HOME';
  repeatMonths?: RepeatMonths;
  scope?: SeriesEditScope;
}
