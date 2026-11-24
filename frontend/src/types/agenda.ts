export type Perfil = 'ADMIN' | 'PARTNER';

export type StatusSessao = 'CONFIRMED' | 'COMPLETED' | 'MISSED' | 'CANCELLED';

export type EscopoEdicaoSerie = 'SINGLE' | 'THIS_AND_FUTURE' | 'ALL';

export type MesesRepeticao = 0 | 1 | 2 | 3;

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
  startsAt: string;
  endsAt: string;
  timeZone: string;
  repeatMonths?: MesesRepeticao;
  scope?: EscopoEdicaoSerie;
}
