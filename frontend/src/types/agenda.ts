export type Perfil = 'ADMIN' | 'PARTNER';

export type StatusSessao = 'CONFIRMED' | 'COMPLETED' | 'MISSED' | 'CANCELLED';

export type EscopoEdicaoSerie = 'SINGLE' | 'THIS_AND_FUTURE' | 'ALL';

export type MesesRepeticao = 0 | 1 | 2 | 3;

export type ModalidadeCoberturaPacote = 'PRIVATE' | 'HEALTH_PLAN';

export type MotivoConsumoPacote =
  | 'COMPLETED_ATTENDANCE'
  | 'UNNOTIFIED_HEALTH_PLAN_ABSENCE';

export interface ConsumoPacoteApi {
  id: string;
  packageId: string;
  sessionId: string;
  sessionStatus: StatusSessao;
  sessionStartsAt: string;
  sessionEndsAt: string;
  reason: MotivoConsumoPacote;
  recordedById: string;
  recordedAt: string;
}

export interface PacoteApi {
  id: string;
  patientId: string;
  coverageType: ModalidadeCoberturaPacote;
  totalSessions: number;
  usedSessions: number;
  remainingSessions: number;
  completedSessionsCount: number;
  healthPlanBillableAbsencesCount: number;
  consumptions: ConsumoPacoteApi[];
}

export interface ItemPresencaPacienteApi {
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

export interface RespostaHistoricoPresencaApi {
  patientId: string;
  patientName: string;
  totalCompleted: number;
  items: ItemPresencaPacienteApi[];
  page: number;
  limit: number;
  hasMore: boolean;
}

export interface ResumoSemanalOperacionalApi {
  weekStart: string;
  weekEnd: string;
  timeZone: string;
  scope: {
    role: Perfil;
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

export interface ResumoMensalOperacionalApi {
  month: string;
  timeZone: string;
  scope: {
    role: Perfil;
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

export interface ProfissionalAutenticado {
  id: string;
  name: string;
  role: Perfil;
}

export interface RespostaLogin {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  professional: ProfissionalAutenticado;
}

export interface SessaoApi {
  id: string;
  patientId: string;
  professionalId: string;
  packageId: string | null;
  seriesId?: string | null;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  status: StatusSessao;
  statusUpdatedAt?: string | null;
  statusUpdatedById?: string | null;
}

export interface AlteracaoStatusSessaoApi {
  id: string;
  sessionId: string;
  previousStatus: StatusSessao | null;
  newStatus: StatusSessao;
  changedById: string;
  changedBy: {
    id: string;
    name: string;
    role: Perfil;
  };
  changedAt: string;
}

export interface RespostaCriacaoSerieApi {
  seriesId: string;
  repeatMonths: number;
  items: SessaoApi[];
}

export interface ItemCatalogoPaciente {
  id: string;
  name: string;
}

export interface ItemCatalogoProfissional {
  id: string;
  name: string;
  role?: Perfil;
}

export interface DetalheErroApi {
  field: string;
  message: string;
  startsAt?: string;
  endsAt?: string;
  conflictingSessionId?: string;
}

export interface RespostaErroApi {
  error: {
    code: string;
    message: string;
    details: DetalheErroApi[];
  };
}

export interface DadosFormularioSessao {
  sessionId?: string;
  patientId: string;
  professionalId: string;
  packageId?: string | null;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  repeatMonths?: MesesRepeticao;
  scope?: EscopoEdicaoSerie;
}
