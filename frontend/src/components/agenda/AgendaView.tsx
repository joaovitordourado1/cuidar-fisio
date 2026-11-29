import React, { useMemo, useState } from 'react';
import type {
  SessaoApi,
  AlteracaoStatusSessaoApi,
  ItemCatalogoPaciente,
  ItemCatalogoProfissional,
  DadosFormularioSessao,
  PacoteApi,
  Perfil,
  EscopoEdicaoSerie,
  StatusSessao,
} from '../../types/agenda';
import {
  adicionarDias,
  extrairDataCivilLocal,
  formatarDataLegivel,
  formatarDataCurta,
  formatarIntervaloHorario,
  obterIniciais,
  obterSegundaFeira,
  obterDatasSemana,
  interpretarDataCivil,
  paraDataIso,
} from '../../lib/date-time';
import { CLASSES_STATUS, ROTULOS_STATUS } from '../../lib/status';
import { Botao } from '../ui/Button';
import { CabecalhoPagina } from '../ui/PageHeader';
import { Painel } from '../ui/Panel';
import { CartaoIndicador } from '../ui/StatCard';
import { AgendaDiariaMovel } from './MobileDayAgenda';
import { ModalDetalhesSessao } from './SessionDetailModal';
import { ModalFormularioSessao } from './SessionFormModal';
import { GradeSemanal } from './WeekGrid';

export interface PropriedadesVisaoAgenda {
  sessoes: SessaoApi[];
  pacientes: ItemCatalogoPaciente[];
  profissionais: ItemCatalogoProfissional[];
  pacotes?: PacoteApi[];
  idUsuarioAtual: string;
  perfilUsuarioAtual: Perfil;
  dataSelecionada: string;
  filtroProfissional: string;
  carregando?: boolean;
  aoAlterarData: (proximaData: string) => void;
  aoAlterarFiltroProfissional: (idProfissional: string) => void;
  aoCriarOuReagendar: (dadosEnvio: DadosFormularioSessao) => Promise<void>;
  aoAtualizarStatus: (
    idSessao: string,
    proximoStatus: StatusSessao,
    escopo?: EscopoEdicaoSerie,
    correcao?: boolean,
  ) => Promise<void>;
  aoCancelarSessao: (idSessao: string, escopo?: EscopoEdicaoSerie) => Promise<void>;
  aoCarregarHistoricoStatus?: (idSessao: string) => Promise<AlteracaoStatusSessaoApi[]>;
}

export function VisaoAgenda({
  sessoes,
  pacientes,
  profissionais,
  pacotes = [],
  idUsuarioAtual,
  perfilUsuarioAtual,
  dataSelecionada,
  filtroProfissional,
  carregando: carregando = false,
  aoAlterarData,
  aoAlterarFiltroProfissional,
  aoCriarOuReagendar,
  aoAtualizarStatus,
  aoCancelarSessao,
  aoCarregarHistoricoStatus,
}: PropriedadesVisaoAgenda) {
  const [formularioAberto, definirFormularioAberto] = useState(false);
  const [sessaoEmEdicao, definirSessaoEmEdicao] = useState<SessaoApi | null>(null);
  const [idSessaoAtiva, definirIdSessaoAtiva] = useState<string | null>(null);
  const [filtroStatus, definirFiltroStatus] = useState<string>('');

  const hojeIso = useMemo(() => {
    const agora = new Date();
    return paraDataIso(agora);
  }, []);

  const dataReferencia = useMemo(() => interpretarDataCivil(dataSelecionada), [dataSelecionada]);
  const datasSemana = useMemo(() => obterDatasSemana(dataReferencia), [dataReferencia]);
  const primeiroDiaIso = paraDataIso(datasSemana[0]);
  const ultimoDiaIso = paraDataIso(datasSemana[4]);

  const mapaPacientes = useMemo(
    () => new Map(pacientes.map((p) => [p.id, p.name])),
    [pacientes],
  );
  const mapaProfissionais = useMemo(
    () => new Map(profissionais.map((profissional) => [profissional.id, profissional.name])),
    [profissionais],
  );

  const obterNomePaciente = (id: string) => mapaPacientes.get(id) || 'Paciente';
  const obterNomeProfissional = (id: string) => mapaProfissionais.get(id) || 'Profissional';
  const obterResumoPacote = (idPacote: string | null) => {
    if (!idPacote) return undefined;
    const pkg = pacotes.find((p) => p.id === idPacote);
    if (!pkg) return undefined;
    const rotuloModalidade = pkg.coverageType === 'HEALTH_PLAN' ? 'Convênio' : 'Particular';
    return `Pacote (${rotuloModalidade}): ${pkg.usedSessions}/${pkg.totalSessions} sessões utilizadas (${pkg.remainingSessions} restantes · ${pkg.completedSessionsCount} realizadas${pkg.healthPlanBillableAbsencesCount > 0 ? ` · ${pkg.healthPlanBillableAbsencesCount} falta(s) convênio` : ''})`;
  };

  const sessoesAutorizadas = useMemo(
    () =>
      sessoes.filter((sessao) => {
        if (perfilUsuarioAtual === 'PARTNER' && sessao.professionalId !== idUsuarioAtual) {
          return false;
        }
        if (filtroProfissional && sessao.professionalId !== filtroProfissional) {
          return false;
        }
        if (filtroStatus && sessao.status !== filtroStatus) {
          return false;
        }
        return true;
      }),
    [sessoes, perfilUsuarioAtual, idUsuarioAtual, filtroProfissional, filtroStatus],
  );

  const sessoesSemana = useMemo(
    () =>
      sessoesAutorizadas.filter((sessao) => {
        const dataLocal = extrairDataCivilLocal(sessao.startsAt, sessao.timeZone);
        return dataLocal >= primeiroDiaIso && dataLocal <= ultimoDiaIso;
      }),
    [sessoesAutorizadas, primeiroDiaIso, ultimoDiaIso],
  );

  const sessoesDoDia = useMemo(
    () =>
      sessoesAutorizadas
        .filter(
          (sessao) => extrairDataCivilLocal(sessao.startsAt, sessao.timeZone) === dataSelecionada,
        )
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    [sessoesAutorizadas, dataSelecionada],
  );

  const sessaoAtiva = useMemo(
    () => sessoesAutorizadas.find((s) => s.id === idSessaoAtiva) || null,
    [sessoesAutorizadas, idSessaoAtiva],
  );

  const mudarSemana = (diferencaDias: number) => {
    const proximo = adicionarDias(interpretarDataCivil(dataSelecionada), diferencaDias);
    aoAlterarData(paraDataIso(proximo));
  };

  const irParaHoje = () => {
    const agora = new Date();
    const destino = agora.getDay() === 0 || agora.getDay() === 6 ? obterSegundaFeira(agora) : agora;
    aoAlterarData(paraDataIso(destino));
  };

  return (
    <>
      <CabecalhoPagina
        sobretitulo="Sua rotina, mais leve"
        titulo="Agenda"
        subtitulo="Consulte a semana ou uma data e ajuste horários com duração flexível."
        acao={
          <Botao
            variante="primary"
            onClick={() => {
              definirSessaoEmEdicao(null);
              definirFormularioAberto(true);
            }}
          >
            ＋ Novo agendamento
          </Botao>
        }
      />

      <div className="stats">
        <CartaoIndicador
          rotulo="Agendamentos"
          valor={sessoesSemana.filter((s) => s.status !== 'CANCELLED').length}
          legenda="ativos nesta semana"
          icon="▦"
        />
        <CartaoIndicador
          rotulo="Realizados"
          valor={sessoesSemana.filter((s) => s.status === 'COMPLETED').length}
          legenda="sessões concluídas"
          icon="✓"
        />
        <CartaoIndicador
          rotulo="Faltas"
          valor={sessoesSemana.filter((s) => s.status === 'MISSED').length}
          legenda="nesta semana"
          icon="◷"
        />
        <CartaoIndicador
          rotulo="Cancelados"
          valor={sessoesSemana.filter((s) => s.status === 'CANCELLED').length}
          legenda="histórico preservado"
          icon="↺"
        />
      </div>

      <div className="agenda-layout">
        <Painel
          titulo="Agenda semanal"
          subtitulo={`Segunda a sexta-feira${carregando ? ' · Sincronizando...' : ''}`}
          acoes={
            <div className="calendar-tools">
              <select
                aria-label="Filtrar por status"
                className="pro-filter-select"
                value={filtroStatus}
                onChange={(e) => definirFiltroStatus(e.target.value)}
              >
                <option value="">Todos os status</option>
                <option value="CONFIRMED">Confirmado</option>
                <option value="COMPLETED">Realizado</option>
                <option value="MISSED">Faltou</option>
                <option value="CANCELLED">Desmarcado</option>
              </select>
              {perfilUsuarioAtual === 'ADMIN' && (
                <select
                  aria-label="Filtrar por profissional"
                  className="pro-filter-select"
                  value={filtroProfissional}
                  onChange={(e) => aoAlterarFiltroProfissional(e.target.value)}
                >
                  <option value="">Todas as profissionais</option>
                  {profissionais.map((profissional) => (
                    <option key={profissional.id} value={profissional.id}>
                      {profissional.name}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={() => mudarSemana(-7)}
                aria-label="Semana anterior"
              >
                ‹
              </button>
              <span className="date-label">
                {formatarDataCurta(datasSemana[0])} — {formatarDataCurta(datasSemana[4])}
              </span>
              <button
                type="button"
                onClick={() => mudarSemana(7)}
                aria-label="Próxima semana"
              >
                ›
              </button>
              <button type="button" onClick={irParaHoje} title="Hoje">
                •
              </button>
            </div>
          }
        >
          <GradeSemanal
            datasSemana={datasSemana}
            hojeIso={hojeIso}
            sessoes={sessoesSemana}
            obterNomePaciente={obterNomePaciente}
            obterNomeProfissional={obterNomeProfissional}
            aoSelecionarSessao={(s) => definirIdSessaoAtiva(s.id)}
          />

          <AgendaDiariaMovel
            datasSemana={datasSemana}
            dataSelecionada={dataSelecionada}
            aoSelecionarData={aoAlterarData}
            sessoesDoDia={sessoesDoDia}
            obterNomePaciente={obterNomePaciente}
            obterNomeProfissional={obterNomeProfissional}
            aoSelecionarSessao={(s) => definirIdSessaoAtiva(s.id)}
          />

          <div className="legend">
            <span>
              <i className="dot" /> Confirmado
            </span>
            <span>
              <i className="dot green" /> Realizado
            </span>
            <span>
              <i className="dot orange" /> Faltou
            </span>
            <span>
              <i className="dot red" /> Desmarcado
            </span>
          </div>
        </Painel>

        <div className="right-col">
          <div className="panel mini-panel">
            <h3>Ir para uma data</h3>
            <p>Consulte a disponibilidade da agenda em qualquer data.</p>
            <input
              className="date-input"
              aria-label="Escolher data"
              type="date"
              value={dataSelecionada}
              onChange={(e) => {
                if (e.target.value) aoAlterarData(e.target.value);
              }}
            />
          </div>

          <div className="panel mini-panel">
            <h3>Atendimentos do dia</h3>
            <p>
              {formatarDataLegivel(dataSelecionada)} · {sessoesDoDia.length} registro(s)
            </p>
            {sessoesDoDia.length > 0 ? (
              sessoesDoDia.map((sessao) => {
                const nomePaciente = obterNomePaciente(sessao.patientId);
                const classeStatus = CLASSES_STATUS[sessao.status];
                const classePonto =
                  sessao.status === 'COMPLETED'
                    ? 'dot green'
                    : sessao.status === 'MISSED'
                      ? 'dot orange'
                      : sessao.status === 'CANCELLED'
                        ? 'dot red'
                        : 'dot';
                return (
                  <div
                    key={sessao.id}
                    className={`schedule-item schedule-item-clickable ${classeStatus}`.trim()}
                    onClick={() => definirIdSessaoAtiva(sessao.id)}
                  >
                    <div className="mini-avatar">{obterIniciais(nomePaciente)}</div>
                    <div>
                      <b>
                        {nomePaciente}
                        {sessao.seriesId ? ' ↻' : ''}
                      </b>
                      <small>
                        <i className={classePonto} />
                        {ROTULOS_STATUS[sessao.status]} ·{' '}
                        {obterNomeProfissional(sessao.professionalId)}
                      </small>
                    </div>
                    <time>
                      {formatarIntervaloHorario(sessao.startsAt, sessao.endsAt, sessao.timeZone)}
                    </time>
                  </div>
                );
              })
            ) : (
              <div className="empty">Agenda livre neste dia.</div>
            )}
          </div>
        </div>
      </div>

      {formularioAberto && (
        <ModalFormularioSessao
          sessaoInicial={sessaoEmEdicao}
          dataPadrao={dataSelecionada}
          pacientes={pacientes}
          profissionais={profissionais}
          pacotes={pacotes}
          idUsuarioAtual={idUsuarioAtual}
          perfilUsuarioAtual={perfilUsuarioAtual}
          aoFechar={() => {
            definirFormularioAberto(false);
            definirSessaoEmEdicao(null);
          }}
          aoEnviar={async (dadosEnvio) => {
            await aoCriarOuReagendar(dadosEnvio);
            definirFormularioAberto(false);
            definirSessaoEmEdicao(null);
          }}
        />
      )}

      {sessaoAtiva && (
        <ModalDetalhesSessao
          sessao={sessaoAtiva}
          nomePaciente={obterNomePaciente(sessaoAtiva.patientId)}
          nomeProfissional={obterNomeProfissional(sessaoAtiva.professionalId)}
          nomeResponsavelStatus={
            sessaoAtiva.statusUpdatedById
              ? obterNomeProfissional(sessaoAtiva.statusUpdatedById)
              : null
          }
          resumoPacote={obterResumoPacote(sessaoAtiva.packageId)}
          idUsuarioAtual={idUsuarioAtual}
          perfilUsuarioAtual={perfilUsuarioAtual}
          podeModificar={
            perfilUsuarioAtual === 'ADMIN' || sessaoAtiva.professionalId === idUsuarioAtual
          }
          aoCarregarHistoricoStatus={aoCarregarHistoricoStatus}
          aoFechar={() => definirIdSessaoAtiva(null)}
          aoEditarHorario={(sessao) => {
            definirIdSessaoAtiva(null);
            definirSessaoEmEdicao(sessao);
            definirFormularioAberto(true);
          }}
          aoAtualizarStatus={async (idSessao, proximoStatus, escopo, correcao) => {
            await aoAtualizarStatus(idSessao, proximoStatus, escopo, correcao);
            definirIdSessaoAtiva(null);
          }}
          aoCancelarSessao={async (idSessao, escopo) => {
            await aoCancelarSessao(idSessao, escopo);
            definirIdSessaoAtiva(null);
          }}
        />
      )}
    </>
  );
}
