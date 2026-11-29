import type {
  DetalheErroApi,
  RespostaErroApi,
  RespostaCriacaoSerieApi,
  SessaoApi,
  AlteracaoStatusSessaoApi,
  ProfissionalAutenticado,
  RespostaLogin,
  ItemCatalogoPaciente,
  ItemCatalogoProfissional,
  EscopoEdicaoSerie,
  StatusSessao,
  PacoteApi,
  ModalidadeCoberturaPacote,
  RespostaHistoricoPresencaApi,
  ResumoSemanalOperacionalApi,
  ResumoMensalOperacionalApi,
} from '../types/agenda';

const URL_BASE_API = (process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:3333/api/v1').replace(/\/$/, '');

export class ErroClienteApi extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: DetalheErroApi[];

  constructor(status: number, dadosEnvio?: RespostaErroApi) {
    super(dadosEnvio?.error?.message || 'Falha na comunicação com o servidor.');
    this.status = status;
    this.code = dadosEnvio?.error?.code || 'INTERNAL_ERROR';
    this.details = dadosEnvio?.error?.details || [];
  }
}

async function requisitarJson<T>(
  caminho: string,
  opcoes: { method?: string; token?: string | null; body?: unknown } = {},
): Promise<T> {
  const resposta = await fetch(`${URL_BASE_API}${caminho}`, {
    method: opcoes.method || 'GET',
    headers: {
      ...(opcoes.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(opcoes.token ? { Authorization: `Bearer ${opcoes.token}` } : {}),
    },
    ...(opcoes.body !== undefined ? { body: JSON.stringify(opcoes.body) } : {}),
  });

  if (resposta.status === 204) {
    return undefined as T;
  }

  let dados: unknown = null;
  try {
    dados = await resposta.json();
  } catch {
    dados = null;
  }

  if (!resposta.ok) {
    throw new ErroClienteApi(resposta.status, dados as RespostaErroApi);
  }

  return dados as T;
}

export const apiAgenda = {
  baseUrl: URL_BASE_API,

  entrar(email: string, senha: string): Promise<RespostaLogin> {
    return requisitarJson<RespostaLogin>('/auth/login', {
      method: 'POST',
      body: { email, password: senha },
    });
  },

  obterPerfil(token: string): Promise<ProfissionalAutenticado> {
    return requisitarJson<ProfissionalAutenticado>('/auth/me', { token });
  },

  sair(token: string): Promise<void> {
    return requisitarJson<void>('/auth/logout', { method: 'POST', token });
  },

  async listarPacientes(token: string): Promise<{ items: ItemCatalogoPaciente[] }> {
    const pacientes: ItemCatalogoPaciente[] = [];
    let pagina = 1;
    while (true) {
      const resposta = await requisitarJson<{ items: ItemCatalogoPaciente[]; hasMore: boolean }>(
        `/patients?page=${pagina}&limit=50`, { token },
      );
      pacientes.push(...resposta.items);
      if (!resposta.hasMore) return { items: pacientes };
      pagina++;
    }
  },

  listarProfissionais(token: string): Promise<{ items: ItemCatalogoProfissional[] }> {
    return requisitarJson<{ items: ItemCatalogoProfissional[] }>('/professionals', { token });
  },

  listarPacotes(
    token: string,
    idPaciente?: string,
  ): Promise<{ items: PacoteApi[] }> {
    const parametros = new URLSearchParams();
    if (idPaciente) parametros.set('patientId', idPaciente);
    const sufixo = parametros.toString() ? `?${parametros.toString()}` : '';
    return requisitarJson<{ items: PacoteApi[] }>(`/packages${sufixo}`, { token });
  },

  criarPacote(
    token: string,
    dadosEnvio: {
      patientId: string;
      totalSessions: number;
      coverageType: ModalidadeCoberturaPacote;
    },
  ): Promise<PacoteApi> {
    return requisitarJson<PacoteApi>('/packages', {
      method: 'POST',
      token,
      body: dadosEnvio,
    });
  },

  listarSessoesPorSemana(
    token: string,
    dataSemana: string,
    fusoHorario = 'America/Fortaleza',
    idProfissional?: string,
  ): Promise<{ items: SessaoApi[] }> {
    const parametros = new URLSearchParams({ week: dataSemana, timeZone: fusoHorario });
    if (idProfissional) parametros.set('professionalId', idProfissional);
    return requisitarJson<{ items: SessaoApi[] }>(`/sessions?${parametros.toString()}`, { token });
  },

  listarSessoesPorData(
    token: string,
    dados: string,
    fusoHorario = 'America/Fortaleza',
    idProfissional?: string,
  ): Promise<{ items: SessaoApi[] }> {
    const parametros = new URLSearchParams({ date: dados, timeZone: fusoHorario });
    if (idProfissional) parametros.set('professionalId', idProfissional);
    return requisitarJson<{ items: SessaoApi[] }>(`/sessions?${parametros.toString()}`, { token });
  },

  criarSessao(
    token: string,
    dadosEnvio: {
      patientId: string;
      professionalId: string;
      packageId?: string | null;
      startsAt: string;
      endsAt: string;
      timeZone: string;
    },
  ): Promise<SessaoApi> {
    return requisitarJson<SessaoApi>('/sessions', {
      method: 'POST',
      token,
      body: dadosEnvio,
    });
  },

  criarSerie(
    token: string,
    dadosEnvio: {
      patientId: string;
      professionalId: string;
      packageId?: string | null;
      startsAt: string;
      endsAt: string;
      timeZone: string;
      repeatMonths: 1 | 2 | 3;
    },
  ): Promise<RespostaCriacaoSerieApi> {
    return requisitarJson<RespostaCriacaoSerieApi>('/sessions/series', {
      method: 'POST',
      token,
      body: dadosEnvio,
    });
  },

  reagendarSessao(
    token: string,
    idSessao: string,
    dadosEnvio: {
      startsAt: string;
      endsAt: string;
      timeZone?: string;
      professionalId?: string;
      scope?: EscopoEdicaoSerie;
    },
  ): Promise<SessaoApi & { updatedItems?: SessaoApi[] }> {
    return requisitarJson<SessaoApi & { updatedItems?: SessaoApi[] }>(`/sessions/${idSessao}`, {
      method: 'PATCH',
      token,
      body: dadosEnvio,
    });
  },

  atualizarStatusSessao(
    token: string,
    idSessao: string,
    status: StatusSessao,
    escopo: EscopoEdicaoSerie = 'SINGLE',
    correcao = false,
  ): Promise<SessaoApi & { updatedItems?: SessaoApi[] }> {
    return requisitarJson<SessaoApi & { updatedItems?: SessaoApi[] }>(
      `/sessions/${idSessao}/status`,
      {
        method: 'PATCH',
        token,
        body: { status, scope: escopo, ...(correcao ? { correction: true } : {}) },
      },
    );
  },

  listarHistoricoStatusSessao(
    token: string,
    idSessao: string,
  ): Promise<{ items: AlteracaoStatusSessaoApi[] }> {
    return requisitarJson<{ items: AlteracaoStatusSessaoApi[] }>(
      `/sessions/${idSessao}/status-history`,
      { token },
    );
  },

  listarHistoricoPresencaPaciente(
    token: string,
    idPaciente: string,
    pagina = 1,
    limite = 10,
    aPartirDeData?: string,
  ): Promise<RespostaHistoricoPresencaApi> {
    const parametros = new URLSearchParams({
      page: String(pagina),
      limit: String(limite),
    });
    if (aPartirDeData) {
      parametros.set('fromDate', aPartirDeData);
    }
    return requisitarJson<RespostaHistoricoPresencaApi>(
      `/patients/${idPaciente}/attendance-history?${parametros.toString()}`,
      { token },
    );
  },

  obterResumoSemanal(
    token: string,
    dataReferenciaSemana: string,
    fusoHorario = 'America/Fortaleza',
    idProfissional?: string,
  ): Promise<ResumoSemanalOperacionalApi> {
    const parametros = new URLSearchParams({
      week: dataReferenciaSemana,
      timeZone: fusoHorario,
    });
    if (idProfissional) parametros.set('professionalId', idProfissional);
    return requisitarJson<ResumoSemanalOperacionalApi>(
      `/reports/weekly-summary?${parametros.toString()}`,
      { token },
    );
  },

  obterResumoMensal(
    token: string,
    mesReferencia: string,
    fusoHorario = 'America/Fortaleza',
    idProfissional?: string,
  ): Promise<ResumoMensalOperacionalApi> {
    const parametros = new URLSearchParams({
      month: mesReferencia,
      timeZone: fusoHorario,
    });
    if (idProfissional) parametros.set('professionalId', idProfissional);
    return requisitarJson<ResumoMensalOperacionalApi>(
      `/reports/monthly-summary?${parametros.toString()}`,
      { token },
    );
  },
};
