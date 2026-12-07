import type { ClinicalAssessment, AssessmentInput, AssessmentAmendmentInput, EvolutionInput, EvolutionAmendmentInput, PatientInput, ClinicalEvolution, ClinicalPatient, EvolutionSession } from "../types/clinical";
import type {
  ApiFinancialEntry,
  ApiFinancialReconciliation,
  CreateFinancialEntryInput,
  CreateFinancialReversalInput,
  CreateFinancialSettlementInput,
} from '../types/finance';
import type {
  ApiErrorDetail,
  ApiErrorResponse,
  ApiSeriesCreateResponse,
  ApiSession,
  ApiSessionStatusChange,
  ApiSessionPackageChange,
  AuthProfessional,
  LoginResponse,
  PatientCatalogItem,
  ProfessionalCatalogItem,
  SeriesEditScope,
  SessionStatus,
  ApiPackage,
  PackageCoverageType,
  ApiAttendanceHistoryResponse,
  ApiPendingEvolutionsResponse,
  ApiPatientSessionsResponse,
  ApiWeeklyOperationalSummary,
  ApiMonthlyOperationalSummary,
  ManagedUsersResponse,
  ManagedUserApi,
  CreateUserInput,
  UpdateUserInput,
} from '../types/agenda';

function resolveApiBaseUrl(): string {
  const configured = (process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:3333/api/v1').replace(/\/$/, '');
  if (typeof window === 'undefined') return configured;
  try {
    const parsed = new URL(configured);
    const pageHost = window.location.hostname;
    const isLoopback = (host: string) => host === 'localhost' || host === '127.0.0.1';
    if (isLoopback(parsed.hostname) && isLoopback(pageHost) && parsed.hostname !== pageHost) {
      parsed.hostname = pageHost;
      return parsed.toString().replace(/\/$/, '');
    }
  } catch {
    return configured;
  }
  return configured;
}

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:3333/api/v1').replace(/\/$/, '');

const expiredTokens = new Set<string>();
const expirationListeners = new Set<(token: string) => void>();

export function expireSession(token: string) {
  if (expiredTokens.has(token)) return;
  expiredTokens.add(token);
  expirationListeners.forEach((listener) => listener(token));
}

export function onSessionExpired(listener: (token: string) => void) {
  expirationListeners.add(listener);
  return () => { expirationListeners.delete(listener); };
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ApiErrorDetail[];

  constructor(status: number, payload?: ApiErrorResponse) {
    super(payload?.error?.message || 'Falha na comunicação com o servidor.');
    this.status = status;
    this.code = payload?.error?.code || 'INTERNAL_ERROR';
    this.details = payload?.error?.details || [];
  }
}

function ensureSessionActive(token?: string | null) {
  if (token && expiredTokens.has(token)) {
    throw new ApiClientError(401, { error: { code: 'UNAUTHENTICATED', message: 'Sessão encerrada. Entre novamente.', details: [] } });
  }
}

async function requestJson<T>(
  path: string,
  options: { method?: string; token?: string | null; body?: unknown; credentials?: RequestCredentials } = {},
): Promise<T> {
  ensureSessionActive(options.token);
  const response = await fetch(`${resolveApiBaseUrl()}${path}`, {
    method: options.method || 'GET',
    ...(options.credentials ? { credentials: options.credentials } : {}),
    headers: {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  ensureSessionActive(options.token);
  if (response.status === 204) {
    return undefined as T;
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  ensureSessionActive(options.token);

  if (!response.ok) {
    if (response.status === 401 && options.token) expireSession(options.token);
    throw new ApiClientError(response.status, data as ApiErrorResponse);
  }

  return data as T;
}

export const agendaApi = {
  baseUrl: API_BASE_URL,

  login(username: string, password: string): Promise<LoginResponse> {
    return requestJson<LoginResponse>('/auth/login', {
      method: 'POST',
      credentials: 'include',
      body: { username: username.trim(), password },
    });
  },

  restoreSession(): Promise<LoginResponse> {
    return requestJson<LoginResponse>('/auth/session', {
      method: 'GET',
      credentials: 'include',
    });
  },

  getRole(token: string): Promise<AuthProfessional> {
    return requestJson<AuthProfessional>('/auth/me', { token });
  },

  logout(token: string): Promise<void> {
    return requestJson<void>('/auth/logout', {
      method: 'POST',
      token,
      credentials: 'include',
    });
  },

  listUsers(token: string): Promise<ManagedUsersResponse> {
    return requestJson<ManagedUsersResponse>('/users', { token });
  },

  createUser(token: string, payload: CreateUserInput): Promise<ManagedUserApi> {
    return requestJson<ManagedUserApi>('/users', {
      method: 'POST',
      token,
      body: {
        name: payload.name.trim(),
        username: payload.username.trim(),
        password: payload.password,
        role: payload.role,
        ...(payload.email?.trim() ? { email: payload.email.trim() } : {}),
        ...(payload.clinicId ? { clinicId: payload.clinicId } : {}),
      },
    });
  },

  updateUser(token: string, userId: string, payload: UpdateUserInput): Promise<ManagedUserApi> {
    return requestJson<ManagedUserApi>(`/users/${userId}`, {
      method: 'PATCH',
      token,
      body: {
        name: payload.name.trim(),
        username: payload.username.trim(),
        email: payload.email?.trim() ? payload.email.trim() : null,
        role: payload.role,
        ...(payload.password ? { password: payload.password } : {}),
      },
    });
  },

  updateUserStatus(token: string, userId: string, active: boolean): Promise<ManagedUserApi> {
    return requestJson<ManagedUserApi>(`/users/${userId}/status`, {
      method: 'PATCH',
      token,
      body: { active },
    });
  },

  async listPatients(token: string): Promise<{ items: PatientCatalogItem[] }> {
    const patients: PatientCatalogItem[] = [];
    let pageNumber = 1;
    while (true) {
      const response = await requestJson<{ items: PatientCatalogItem[]; hasMore: boolean }>(
        `/patients?page=${pageNumber}&limit=50`, { token },
      );
      patients.push(...response.items);
      if (!response.hasMore) return { items: patients };
      pageNumber++;
    }
  },

  listProfessionals(token: string): Promise<{ items: ProfessionalCatalogItem[] }> {
    return requestJson<{ items: ProfessionalCatalogItem[] }>('/professionals', { token });
  },

  listPackages(
    token: string,
    patientId?: string,
  ): Promise<{ items: ApiPackage[] }> {
    const parameters = new URLSearchParams();
    if (patientId) parameters.set('patientId', patientId);
    const suffix = parameters.toString() ? `?${parameters.toString()}` : '';
    return requestJson<{ items: ApiPackage[] }>(`/packages${suffix}`, { token });
  },

  createPackage(
    token: string,
    payload: {
      patientId: string;
      totalSessions: number;
      coverageType: PackageCoverageType;
    },
  ): Promise<ApiPackage> {
    return requestJson<ApiPackage>('/packages', {
      method: 'POST',
      token,
      body: payload,
    });
  },

  listSessionsByWeek(
    token: string,
    weekDate: string,
    timeZone = 'America/Fortaleza',
    professionalId?: string,
  ): Promise<{ items: ApiSession[] }> {
    const parameters = new URLSearchParams({ week: weekDate, timeZone: timeZone });
    if (professionalId) parameters.set('professionalId', professionalId);
    return requestJson<{ items: ApiSession[] }>(`/sessions?${parameters.toString()}`, { token });
  },

  listSessionsByData(
    token: string,
    data: string,
    timeZone = 'America/Fortaleza',
    professionalId?: string,
  ): Promise<{ items: ApiSession[] }> {
    const parameters = new URLSearchParams({ date: data, timeZone: timeZone });
    if (professionalId) parameters.set('professionalId', professionalId);
    return requestJson<{ items: ApiSession[] }>(`/sessions?${parameters.toString()}`, { token });
  },

  createSession(
    token: string,
    payload: {
      patientId: string;
      professionalId: string;
      packageId?: string | null;
      serviceLocation: 'CLINIC' | 'HOME';
      startsAt: string;
      endsAt: string;
      timeZone: string;
    },
  ): Promise<ApiSession> {
    return requestJson<ApiSession>('/sessions', {
      method: 'POST',
      token,
      body: payload,
    });
  },

  createSeries(
    token: string,
    payload: {
      patientId: string;
      professionalId: string;
      packageId?: string | null;
      serviceLocation: 'CLINIC' | 'HOME';
      startsAt: string;
      endsAt: string;
      timeZone: string;
      repeatMonths: 1 | 2 | 3;
    },
  ): Promise<ApiSeriesCreateResponse> {
    return requestJson<ApiSeriesCreateResponse>('/sessions/series', {
      method: 'POST',
      token,
      body: payload,
    });
  },

  rescheduleSession(
    token: string,
    sessionId: string,
    payload: {
      startsAt: string;
      endsAt: string;
      timeZone?: string;
      professionalId?: string;
      scope?: SeriesEditScope;
    },
  ): Promise<ApiSession & { updatedItems?: ApiSession[] }> {
    return requestJson<ApiSession & { updatedItems?: ApiSession[] }>(`/sessions/${sessionId}`, {
      method: 'PATCH',
      token,
      body: payload,
    });
  },

  updateStatusSession(
    token: string,
    sessionId: string,
    status: SessionStatus,
    scope: SeriesEditScope = 'SINGLE',
    correction = false,
    reason?: string,
  ): Promise<ApiSession & { updatedItems?: ApiSession[] }> {
    return requestJson<ApiSession & { updatedItems?: ApiSession[] }>(
      `/sessions/${sessionId}/status`,
      {
        method: 'PATCH',
        token,
        body: {
          status,
          scope: scope,
          ...(correction ? { correction: true } : {}),
          ...(reason ? { reason } : {}),
        },
      },
    );
  },

  listPendingEvolutions(
    token: string,
    params: { page?: number; limit?: number; professionalId?: string } = {},
  ): Promise<ApiPendingEvolutionsResponse> {
    const parameters = new URLSearchParams({
      page: String(params.page ?? 1),
      limit: String(params.limit ?? 20),
    });
    if (params.professionalId) parameters.set('professionalId', params.professionalId);
    return requestJson<ApiPendingEvolutionsResponse>(
      `/sessions/pending-evolutions?${parameters.toString()}`,
      { token },
    );
  },

  listHistoryStatusSession(
    token: string,
    sessionId: string,
  ): Promise<{ items: ApiSessionStatusChange[] }> {
    return requestJson<{ items: ApiSessionStatusChange[] }>(
      `/sessions/${sessionId}/status-history`,
      { token },
    );
  },

  reassignSessionPackage(token: string, sessionId: string, packageId: string | null, reason?: string): Promise<ApiSession> {
    return requestJson<ApiSession>(`/sessions/${sessionId}/package`, { method: 'PATCH', token, body: { packageId, reason } });
  },

  listSessionPackageHistory(token: string, sessionId: string): Promise<{ items: ApiSessionPackageChange[] }> {
    return requestJson<{ items: ApiSessionPackageChange[] }>(`/sessions/${sessionId}/package-history`, { token });
  },

  listHistoryAttendancePatient(
    token: string,
    patientId: string,
    pageNumber = 1,
    limit = 10,
    fromDate?: string,
    toDate?: string,
  ): Promise<ApiAttendanceHistoryResponse> {
    const parameters = new URLSearchParams({
      page: String(pageNumber),
      limit: String(limit),
    });
    if (fromDate) {
      parameters.set('fromDate', fromDate);
    }
    if (toDate) {
      parameters.set('toDate', toDate);
    }
    return requestJson<ApiAttendanceHistoryResponse>(
      `/patients/${patientId}/attendance-history?${parameters.toString()}`,
      { token },
    );
  },

  async loadAllAttendanceHistory(
    token: string,
    patientId: string,
    filters: { fromDate?: string; toDate?: string } = {},
  ): Promise<ApiAttendanceHistoryResponse> {
    const items: ApiAttendanceHistoryResponse['items'] = [];
    let patientName = '';
    let totalCompleted = 0;
    for (let page = 1; page <= 10000; page++) {
      const response = await this.listHistoryAttendancePatient(
        token,
        patientId,
        page,
        50,
        filters.fromDate,
        filters.toDate,
      );
      patientName = response.patientName;
      totalCompleted = response.totalCompleted;
      items.push(...response.items);
      if (!response.hasMore) {
        return {
          patientId: response.patientId,
          patientName,
          totalCompleted,
          items,
          page: 1,
          limit: items.length,
          hasMore: false,
        };
      }
    }
    throw new Error('O histórico de comparecimentos excede o limite de consulta.');
  },

  listPatientSessions(
    token: string,
    patientId: string,
    params: {
      page?: number;
      limit?: number;
      fromDate?: string;
      toDate?: string;
      status?: SessionStatus | '';
    } = {},
  ): Promise<ApiPatientSessionsResponse> {
    const parameters = new URLSearchParams({
      page: String(params.page ?? 1),
      limit: String(params.limit ?? 20),
    });
    if (params.fromDate) parameters.set('fromDate', params.fromDate);
    if (params.toDate) parameters.set('toDate', params.toDate);
    if (params.status) parameters.set('status', params.status);
    return requestJson<ApiPatientSessionsResponse>(
      `/patients/${patientId}/sessions?${parameters.toString()}`,
      { token },
    );
  },

  getSummaryWeekly(
    token: string,
    weekReferenceDate: string,
    timeZone = 'America/Fortaleza',
    professionalId?: string,
  ): Promise<ApiWeeklyOperationalSummary> {
    const parameters = new URLSearchParams({
      week: weekReferenceDate,
      timeZone: timeZone,
    });
    if (professionalId) parameters.set('professionalId', professionalId);
    return requestJson<ApiWeeklyOperationalSummary>(
      `/reports/weekly-summary?${parameters.toString()}`,
      { token },
    );
  },

  getSummaryMonthly(
    token: string,
    referenceMonth: string,
    timeZone = 'America/Fortaleza',
    professionalId?: string,
  ): Promise<ApiMonthlyOperationalSummary> {
    const parameters = new URLSearchParams({
      month: referenceMonth,
      timeZone: timeZone,
    });
    if (professionalId) parameters.set('professionalId', professionalId);
    return requestJson<ApiMonthlyOperationalSummary>(
      `/reports/monthly-summary?${parameters.toString()}`,
      { token },
    );
  },
};

async function loadClinicalPages<T>(token: string, id: string, resource: string): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; page <= 10000; page++) {
    const response = await requestJson<{ items: T[]; hasMore: boolean }>(`/patients/${id}/${resource}?page=${page}&limit=50`, { token });
    items.push(...response.items);
    if (!response.hasMore) return items;
  }
  throw new Error('O histórico excede o limite de consulta.');
}

export const clinicalApi = {
  getPatient(token: string, id: string) {
    return requestJson<ClinicalPatient>(`/patients/${id}`, { token });
  },
  savePatient(token: string, data: PatientInput, id?: string) {
    return requestJson<ClinicalPatient>(id ? `/patients/${id}` : '/patients',
      { token, method: id ? 'PATCH' : 'POST', body: data });
  },
  loadAssessments(token: string, id: string) { return loadClinicalPages<ClinicalAssessment>(token, id, 'assessments'); },
  loadEvolutions(token: string, id: string) { return loadClinicalPages<ClinicalEvolution>(token, id, 'evolutions'); },
  listEvolutionSessions(token: string, id: string, sessionQuery: { page?: number; fromDate?: string; toDate?: string } = {}) {
    const sessionParams = new URLSearchParams({ page: String(sessionQuery.page ?? 1), limit: '50' });
    if (sessionQuery.fromDate) sessionParams.set('fromDate', sessionQuery.fromDate);
    if (sessionQuery.toDate) sessionParams.set('toDate', sessionQuery.toDate);
    return requestJson<{ items: EvolutionSession[]; hasMore: boolean }>(`/patients/${id}/evolutions/sessions?${sessionParams}`, { token });
  },
  createAssessment(token: string, id: string, data: AssessmentInput) {
    return requestJson<ClinicalAssessment>(`/patients/${id}/assessments`,
      { token, method: 'POST', body: data });
  },
  amendAssessment(token: string, patientId: string, assessmentId: string, data: AssessmentAmendmentInput) {
    return requestJson<ClinicalAssessment>(`/patients/${patientId}/assessments/${assessmentId}/amendments`,
      { token, method: 'POST', body: data });
  },
  createEvolution(token: string, id: string, data: EvolutionInput) {
    return requestJson<ClinicalEvolution>(`/patients/${id}/evolutions`,
      { token, method: 'POST', body: data });
  },
  amendEvolution(token: string, patientId: string, evolutionId: string, data: EvolutionAmendmentInput) {
    return requestJson<ClinicalEvolution>(`/patients/${patientId}/evolutions/${evolutionId}/amendments`,
      { token, method: 'POST', body: data });
  },
};

export const financeApi = {
  getReconciliation(token: string, month?: string) {
    const query = month ? `?month=${encodeURIComponent(month)}` : '';
    return requestJson<ApiFinancialReconciliation>(`/finance/reports/reconciliation${query}`, { token });
  },
  createEntry(token: string, data: CreateFinancialEntryInput) {
    return requestJson<ApiFinancialEntry>('/finance/entries', { token, method: 'POST', body: data });
  },
  createSettlement(token: string, entryId: string, data: CreateFinancialSettlementInput) {
    return requestJson<ApiFinancialEntry>(`/finance/entries/${entryId}/settlements`, { token, method: 'POST', body: data });
  },
  createReversal(token: string, entryId: string, data: CreateFinancialReversalInput) {
    return requestJson<ApiFinancialEntry>(`/finance/entries/${entryId}/reversals`, { token, method: 'POST', body: data });
  },
};
