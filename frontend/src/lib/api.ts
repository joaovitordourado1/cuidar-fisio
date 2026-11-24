import type {
  ApiErrorDetail,
  ApiErrorPayload,
  ApiSeriesCreateResponse,
  ApiSession,
  ApiSessionStatusChange,
  AuthProfessional,
  LoginResponse,
  PatientCatalogItem,
  ProfessionalCatalogItem,
  SeriesEditScope,
  SessionStatus,
} from '../types/agenda';

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:3333/api/v1').replace(/\/$/, '');

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ApiErrorDetail[];

  constructor(status: number, payload?: ApiErrorPayload) {
    super(payload?.error?.message || 'Falha na comunicação com o servidor.');
    this.status = status;
    this.code = payload?.error?.code || 'INTERNAL_ERROR';
    this.details = payload?.error?.details || [];
  }
}

async function requestJson<T>(
  path: string,
  options: { method?: string; token?: string | null; body?: unknown } = {},
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method || 'GET',
    headers: {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  if (response.status === 204) {
    return undefined as T;
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    throw new ApiClientError(response.status, data as ApiErrorPayload);
  }

  return data as T;
}

export const agendaApi = {
  baseUrl: API_BASE_URL,

  login(email: string, password: string): Promise<LoginResponse> {
    return requestJson<LoginResponse>('/auth/login', {
      method: 'POST',
      body: { email, password },
    });
  },

  me(token: string): Promise<AuthProfessional> {
    return requestJson<AuthProfessional>('/auth/me', { token });
  },

  logout(token: string): Promise<void> {
    return requestJson<void>('/auth/logout', { method: 'POST', token });
  },

  listPatients(token: string): Promise<{ items: PatientCatalogItem[] }> {
    return requestJson<{ items: PatientCatalogItem[] }>('/patients', { token });
  },

  listProfessionals(token: string): Promise<{ items: ProfessionalCatalogItem[] }> {
    return requestJson<{ items: ProfessionalCatalogItem[] }>('/professionals', { token });
  },

  listSessionsByWeek(
    token: string,
    weekDate: string,
    timeZone = 'America/Fortaleza',
    professionalId?: string,
  ): Promise<{ items: ApiSession[] }> {
    const params = new URLSearchParams({ week: weekDate, timeZone });
    if (professionalId) params.set('professionalId', professionalId);
    return requestJson<{ items: ApiSession[] }>(`/sessions?${params.toString()}`, { token });
  },

  listSessionsByDate(
    token: string,
    date: string,
    timeZone = 'America/Fortaleza',
    professionalId?: string,
  ): Promise<{ items: ApiSession[] }> {
    const params = new URLSearchParams({ date, timeZone });
    if (professionalId) params.set('professionalId', professionalId);
    return requestJson<{ items: ApiSession[] }>(`/sessions?${params.toString()}`, { token });
  },

  createSession(
    token: string,
    payload: {
      patientId: string;
      professionalId: string;
      packageId?: string | null;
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

  updateSessionStatus(
    token: string,
    sessionId: string,
    status: SessionStatus,
    scope: SeriesEditScope = 'SINGLE',
  ): Promise<ApiSession & { updatedItems?: ApiSession[] }> {
    return requestJson<ApiSession & { updatedItems?: ApiSession[] }>(
      `/sessions/${sessionId}/status`,
      {
        method: 'PATCH',
        token,
        body: { status, scope },
      },
    );
  },

  listSessionStatusHistory(
    token: string,
    sessionId: string,
  ): Promise<{ items: ApiSessionStatusChange[] }> {
    return requestJson<{ items: ApiSessionStatusChange[] }>(
      `/sessions/${sessionId}/status-history`,
      { token },
    );
  },
};
