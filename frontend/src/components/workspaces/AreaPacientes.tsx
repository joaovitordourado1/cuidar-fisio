import { useEffect, useState } from 'react';
import type {
  ModalidadeCoberturaPacote,
  PacoteApi,
  Perfil,
  RespostaHistoricoPresencaApi,
  SessaoApi,
} from '../../types/agenda';
import type {
  PacienteDemonstrativo,
  EvolucaoDemonstrativa,
  AvaliacaoDemonstrativa,
} from '../../types/demonstracao';
import {
  extrairDataCivilLocal,
  formatarDataLegivel,
  formatarIntervaloHorario,
  obterIniciais,
} from '../../lib/date-time';
import { apiClinica } from '../../lib/api';
import type { PacienteClinico } from '../../types/clinica';
import { ProntuarioConectado } from './ProntuarioConectado';
import { Botao } from '../ui/Button';
import { CampoFormulario } from '../ui/FormField';
import { JanelaModal } from '../ui/ModalDialog';
import { CabecalhoPagina } from '../ui/PageHeader';
import { Painel } from '../ui/Panel';
import { IndicadorStatus } from '../ui/StatusPill';
import { ModalFormularioPaciente } from './ModalFormularioPaciente';

export interface PropriedadesAreaPacientes {
  pacientes: PacienteDemonstrativo[];
  sessoes: SessaoApi[];
  pacotes: PacoteApi[];
  avaliacoes: Record<string, AvaliacaoDemonstrativa>;
  evolucoes: EvolucaoDemonstrativa[];
  perfilUsuario: Perfil;
  tokenClinico?: string | null;
  fichaInicial?: string | null;
  aoSalvarPaciente: (paciente: PacienteDemonstrativo, idExistente?: string) => Promise<void>;
  aoCriarPacote: (dados: {
    patientId: string;
    totalSessions: number;
    coverageType: ModalidadeCoberturaPacote;
  }) => Promise<void>;
  aoCarregarHistoricoPresenca?: (
    idPaciente: string,
    pagina: number,
    aPartirDeData?: string,
  ) => Promise<RespostaHistoricoPresencaApi | null>;
  aoSalvarAvaliacao: (idPaciente: string, avaliacao: AvaliacaoDemonstrativa) => void;
  aoSalvarEvolucao: (evolucao: EvolucaoDemonstrativa) => void;
}

export function AreaPacientes({
  pacientes,
  sessoes,
  pacotes,
  avaliacoes,
  evolucoes,
  perfilUsuario,
  tokenClinico,
  fichaInicial,
  aoSalvarPaciente,
  aoCriarPacote,
  aoCarregarHistoricoPresenca,
  aoSalvarAvaliacao,
  aoSalvarEvolucao,
}: PropriedadesAreaPacientes) {
  const [consulta, definirConsulta] = useState('');
  const [idPacienteSelecionado, definirIdPacienteSelecionado] = useState<string | null>(fichaInicial ?? null);
  const [aba, definirAba] = useState<'visao' | 'historico' | 'avaliacao' | 'evolucoes'>(fichaInicial ? 'avaliacao' : 'visao');
  const [modoAtestado, definirModoAtestado] = useState(true);
  const [dataInicioAtestado, definirDataInicioAtestado] = useState('');
  const [paginaPresenca, definirPaginaPresenca] = useState(1);
  const [historicoPresencaApi, definirHistoricoPresencaApi] =
    useState<RespostaHistoricoPresencaApi | null>(null);
  const [carregandoPresenca, definirCarregandoPresenca] = useState(false);
  const [pacienteEmEdicao, definirPacienteEmEdicao] = useState<PacienteDemonstrativo | null>(null);
  const [modalPacienteAberto, definirModalPacienteAberto] = useState(false);
  const [modalPacoteAberto, definirModalPacoteAberto] = useState(false);
  const [totalNovoPacote, definirTotalNovoPacote] = useState<number>(10);
  const [modalidadeNovoPacote, definirModalidadeNovoPacote] =
    useState<ModalidadeCoberturaPacote>('HEALTH_PLAN');
  const [erroNovoPacote, definirErroNovoPacote] = useState('');
  const [salvandoPacote, definirSalvandoPacote] = useState(false);

  const [dadosClinicos, definirDadosClinicos] = useState<PacienteClinico | null>(null);
  const [erroCadastro, definirErroCadastro] = useState('');
  const [erroPresenca, definirErroPresenca] = useState('');
  const [revisaoCadastro, definirRevisaoCadastro] = useState(0);
  const pacienteBase = pacientes.find((p) => p.id === idPacienteSelecionado) || null;
  const pacienteSelecionado = pacienteBase && dadosClinicos && dadosClinicos.id === pacienteBase.id
    ? { ...pacienteBase, name: dadosClinicos.name, birth: dadosClinicos.birthDate ?? '', cpf: dadosClinicos.cpf ?? '',
        phone: dadosClinicos.phone ?? '', address: dadosClinicos.address ?? '', responsible: dadosClinicos.guardian ?? '' }
    : pacienteBase;

  useEffect(() => {
    let ativo = true;
    definirDadosClinicos(null);
    definirErroCadastro('');
    if (!tokenClinico || !idPacienteSelecionado) return;
    apiClinica.obterPaciente(tokenClinico, idPacienteSelecionado)
      .then((p) => { if (ativo) definirDadosClinicos(p); })
      .catch(() => { if (ativo) definirErroCadastro('Não foi possível carregar os dados do paciente.'); });
    return () => { ativo = false; };
  }, [tokenClinico, idPacienteSelecionado, revisaoCadastro]);
  const filtrado = pacientes.filter((p) => p.name.toLowerCase().includes(consulta.toLowerCase()));

  const obterPacotePrincipal = (idPaciente: string): PacoteApi | undefined =>
    pacotes.find((pkg) => pkg.patientId === idPaciente);

  useEffect(() => {
    let ativo = true;
    if (!idPacienteSelecionado || aba !== 'historico' || !aoCarregarHistoricoPresenca) {
      definirHistoricoPresencaApi(null);
      return;
    }
    definirCarregandoPresenca(true);
    definirErroPresenca('');
    aoCarregarHistoricoPresenca(
      idPacienteSelecionado,
      paginaPresenca,
      dataInicioAtestado || undefined,
    )
      .then((res) => {
        if (ativo) definirHistoricoPresencaApi(res);
      })
      .catch(() => {
        if (ativo) { definirHistoricoPresencaApi(null); definirErroPresenca('Não foi possível consultar o histórico na API.'); }
      })
      .finally(() => {
        if (ativo) definirCarregandoPresenca(false);
      });
    return () => {
      ativo = false;
    };
  }, [
    idPacienteSelecionado,
    aba,
    paginaPresenca,
    dataInicioAtestado,
    aoCarregarHistoricoPresenca,
  ]);

  const modalCadastro = modalPacienteAberto && (
    <ModalFormularioPaciente
      initial={pacienteEmEdicao}
      conectado={Boolean(tokenClinico)}
      onClose={() => definirModalPacienteAberto(false)}
      onSave={async (p) => {
        await aoSalvarPaciente(p, pacienteEmEdicao?.id);
        definirRevisaoCadastro((anterior) => anterior + 1);
        definirModalPacienteAberto(false);
      }}
    />
  );

  if (pacienteSelecionado) {
    const sessoesPaciente = sessoes
      .filter((s) => s.patientId === pacienteSelecionado.id)
      .sort((a, b) => b.startsAt.localeCompare(a.startsAt));
    const pacotesPaciente = pacotes.filter((pkg) => pkg.patientId === pacienteSelecionado.id);
    const pacoteAtivo = pacotesPaciente[0];
    const evolucoesPaciente = evolucoes
      .filter((ev) => ev.pid === pacienteSelecionado.id)
      .sort((a, b) => b.date.localeCompare(a.date));
    const avaliacao = avaliacoes[pacienteSelecionado.id];

    const usadasExibicao = pacoteAtivo ? pacoteAtivo.usedSessions : pacienteSelecionado.used;
    const totalExibicao = pacoteAtivo ? pacoteAtivo.totalSessions : pacienteSelecionado.total;
    const restantesExibicao = pacoteAtivo
      ? pacoteAtivo.remainingSessions
      : Math.max(0, totalExibicao - usadasExibicao);
    const modalidadeExibicao = pacoteAtivo
      ? pacoteAtivo.coverageType === 'HEALTH_PLAN'
        ? 'Convênio'
        : 'Particular'
      : pacienteSelecionado.plan;

    const salvarNovoPacote = async () => {
      definirErroNovoPacote('');
      definirSalvandoPacote(true);
      try {
        await aoCriarPacote({
          patientId: pacienteSelecionado.id,
          totalSessions: totalNovoPacote,
          coverageType: modalidadeNovoPacote,
        });
        definirModalPacoteAberto(false);
      } catch (erro) {
        definirErroNovoPacote(
          erro instanceof Error ? erro.message : 'Não foi possível criar o pacote.',
        );
      } finally {
        definirSalvandoPacote(false);
      }
    };

    return (
      <>
        <Botao
          variante="link"
          className="back"
          onClick={() => { definirIdPacienteSelecionado(null); definirAba('visao'); }}
        >
          ← Voltar para pacientes
        </Botao>

        <div className="panel">
          <div className="detail-hero">
            <div className="avatar">{obterIniciais(pacienteSelecionado.name)}</div>
            <div className="grow">
              <div className="eyebrow">FICHA DO PACIENTE</div>
              <h2>{pacienteSelecionado.name}</h2>
              <p>
                {modalidadeExibicao} · Responsável:{' '}
                {pacienteSelecionado.responsible || 'não informado'}
              </p>
            </div>
            <div className="inline-actions">
              {perfilUsuario === 'ADMIN' && (
                <Botao
                  variante="primary"
                  onClick={() => {
                    definirModalidadeNovoPacote(
                      pacienteSelecionado.plan === 'Convênio' ? 'HEALTH_PLAN' : 'PRIVATE',
                    );
                    definirTotalNovoPacote(10);
                    definirErroNovoPacote('');
                    definirModalPacoteAberto(true);
                  }}
                >
                  ＋ Novo pacote
                </Botao>
              )}
              <Botao
                disabled={Boolean(tokenClinico && dadosClinicos?.id !== pacienteSelecionado.id)}
                onClick={() => {
                  definirPacienteEmEdicao(pacienteSelecionado);
                  definirModalPacienteAberto(true);
                }}
              >
                Editar cadastro
              </Botao>
            </div>
          </div>

          <div className="tabs">
            {(
              [
                ['visao', 'Visão geral'],
                ['historico', 'Histórico de presença'],
                ['avaliacao', 'Avaliação'],
                ['evolucoes', 'Evoluções'],
              ] as const
            ).map(([chave, rotulo]) => (
              <button
                key={chave}
                type="button"
                className={`tab ${aba === chave ? 'active' : ''}`.trim()}
                onClick={() => definirAba(chave)}
              >
                {rotulo}
              </button>
            ))}
          </div>
        </div>

        {erroCadastro && <p className="error" role="alert">{erroCadastro}</p>}
        {aba === 'visao' && (
          <div className="detail-wrap">
            <div className="panel detail-section">
              <h3>Dados do paciente</h3>
              <p className="section-caption">Informações de cadastro.</p>
              <div className="detail-row">
                <span>Nascimento</span>
                <b>{pacienteSelecionado.birth ? formatarDataLegivel(pacienteSelecionado.birth) : 'Não informado'}</b>
              </div>
              <div className="detail-row">
                <span>CPF</span>
                <b>{pacienteSelecionado.cpf || 'Não informado'}</b>
              </div>
              <div className="detail-row">
                <span>Telefone</span>
                <b>{pacienteSelecionado.phone || 'Não informado'}</b>
              </div>
              <div className="detail-row">
                <span>Endereço</span>
                <b>{pacienteSelecionado.address || 'Não informado'}</b>
              </div>
              <div className="detail-row">
                <span>Responsável</span>
                <b>{pacienteSelecionado.responsible || 'Não informado'}</b>
              </div>
            </div>

            <div className="panel detail-section">
              <h3>Pacote e consumo de sessões</h3>
              <p className="section-caption">
                Saldo operacional de sessões (independente de quitação financeira).
              </p>
              <div className="balance-box">
                Sessões consumidas ({modalidadeExibicao})
                <strong>
                  {usadasExibicao} <small>de {totalExibicao}</small>
                </strong>
                <div className="bar">
                  <i
                    style={{
                      width: `${Math.min(100, (usadasExibicao / Math.max(1, totalExibicao)) * 100)}%`,
                    }}
                  />
                </div>
                <small>{restantesExibicao} sessões restantes no pacote</small>
              </div>

              {pacoteAtivo && (
                <div style={{ marginTop: 14 }}>
                  <div className="detail-row">
                    <span>Atendimentos realizados (presença)</span>
                    <b>{pacoteAtivo.completedSessionsCount}</b>
                  </div>
                  <div className="detail-row">
                    <span>Faltas contabilizadas no convênio (RN02)</span>
                    <b>{pacoteAtivo.healthPlanBillableAbsencesCount}</b>
                  </div>
                  {pacoteAtivo.consumptions.length > 0 && (
                    <div className="status-history-box" style={{ marginTop: 12, marginBottom: 0 }}>
                      <b>Registros que abateram deste pacote</b>
                      <div className="status-history-list">
                        {pacoteAtivo.consumptions.map((consumo) => {
                          const dataSessao = formatarDataLegivel(
                            extrairDataCivilLocal(consumo.sessionStartsAt),
                          );
                          const intervalo = formatarIntervaloHorario(
                            consumo.sessionStartsAt,
                            consumo.sessionEndsAt,
                          );
                          return (
                            <div key={consumo.id} className="status-history-row">
                              <span>
                                {dataSessao} · {intervalo}
                              </span>
                              <small>
                                {consumo.reason === 'COMPLETED_ATTENDANCE'
                                  ? 'Presença realizada'
                                  : 'Falta sem aviso (convênio)'}
                              </small>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <p className="form-note" style={{ marginTop: 12, marginBottom: 0 }}>
                Atendimentos realizados abatem 1 sessão. Em convênio, faltas sem aviso contam no
                pacote sem serem marcadas como presença; desmarcações prévias não contam.
              </p>
            </div>
          </div>
        )}

        {aba === 'historico' && erroPresenca && <p className="error" role="alert">{erroPresenca}</p>}
        {aba === 'historico' && !erroPresenca && (
          <div className="panel detail-section" style={{ marginTop: 18 }}>
            <div className="section-title">
              <div>
                <h3>Histórico de presença para atestado</h3>
                <p className="section-caption">
                  Inclui presenças antigas sem janela fixa de 90 dias. No modo atestado, faltas e
                  desmarcações ficam fora da lista.
                </p>
              </div>
              <div className="inline-actions">
                <div className="segmented">
                  <button
                    type="button"
                    className={modoAtestado ? 'active' : ''}
                    onClick={() => definirModoAtestado(true)}
                  >
                    Atestado (somente presenças)
                  </button>
                  <button
                    type="button"
                    className={!modoAtestado ? 'active' : ''}
                    onClick={() => definirModoAtestado(false)}
                  >
                    Todos os registros
                  </button>
                </div>
                <Botao onClick={() => window.print()}>↓ Imprimir atestado</Botao>
              </div>
            </div>

            {modoAtestado && (
              <div
                className="inline-actions no-print"
                style={{
                  marginBottom: 16,
                  padding: '12px 14px',
                  borderRadius: 12,
                  background: '#f5f9fa',
                  border: '1px solid #dfeaee',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                <div className="inline-actions" style={{ gap: 10, flexWrap: 'wrap' }}>
                  <label
                    htmlFor="filtro-data-atestado"
                    style={{ fontSize: 13, fontWeight: 600, color: '#2b4c5b' }}
                  >
                    Emitir atestado a partir do dia:
                  </label>
                  <input
                    id="filtro-data-atestado"
                    type="date"
                    className="input"
                    style={{ width: 'auto', minWidth: 165, padding: '6px 10px' }}
                    value={dataInicioAtestado}
                    onChange={(evento) => {
                      definirDataInicioAtestado(evento.target.value);
                      definirPaginaPresenca(1);
                    }}
                  />
                  {dataInicioAtestado && (
                    <Botao
                      onClick={() => {
                        definirDataInicioAtestado('');
                        definirPaginaPresenca(1);
                      }}
                    >
                      Limpar filtro de data
                    </Botao>
                  )}
                </div>
                <small style={{ color: '#53717f' }}>
                  {dataInicioAtestado
                    ? `Exibindo comparecimentos realizados a partir de ${formatarDataLegivel(dataInicioAtestado)}.`
                    : 'Você também pode clicar em "Atestado a partir deste dia" em qualquer presença abaixo.'}
                </small>
              </div>
            )}

            {modoAtestado ? (
              <>
                <div className="timeline">
                  {carregandoPresenca ? (
                    <div className="empty">Carregando datas de comparecimento...</div>
                  ) : historicoPresencaApi ? (
                    historicoPresencaApi.items.length > 0 ? (
                      historicoPresencaApi.items.map((item) => {
                        const ehDataInicial = dataInicioAtestado === item.attendanceDate;
                        return (
                          <div key={item.sessionId} className="timeline-item">
                            <div className="timeline-date">
                              {formatarDataLegivel(item.attendanceDate)}
                              <br />
                              {formatarIntervaloHorario(item.startsAt, item.endsAt, item.timeZone)}
                            </div>
                            <div className="timeline-main">
                              <b>Comparecimento confirmado · {item.professional.name}</b>
                              <p>
                                Apto para emissão de atestado de presença
                                {dataInicioAtestado
                                  ? ` (período a partir de ${formatarDataLegivel(dataInicioAtestado)})`
                                  : ''}
                              </p>
                              <div className="inline-actions" style={{ marginTop: 6, gap: 8 }}>
                                <IndicadorStatus status="COMPLETED" />
                                <Botao
                                  variante="link"
                                  onClick={() => {
                                    definirDataInicioAtestado(
                                      ehDataInicial ? '' : item.attendanceDate,
                                    );
                                    definirPaginaPresenca(1);
                                  }}
                                >
                                  {ehDataInicial
                                    ? '✓ Data inicial do atestado (remover filtro)'
                                    : 'Atestado a partir deste dia'}
                                </Botao>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <div className="empty">
                        {dataInicioAtestado
                          ? `Nenhuma presença realizada a partir de ${formatarDataLegivel(dataInicioAtestado)}.`
                          : 'Nenhuma presença realizada registrada para este paciente.'}
                      </div>
                    )
                  ) : (
                    (() => {
                      const somenteRealizadas = sessoesPaciente.filter((s) => {
                        if (s.status !== 'COMPLETED') return false;
                        if (!dataInicioAtestado) return true;
                        const dataLocal = extrairDataCivilLocal(s.startsAt, s.timeZone);
                        return dataLocal >= dataInicioAtestado;
                      });
                      return somenteRealizadas.length > 0 ? (
                        somenteRealizadas.map((s) => {
                          const dataLocal = extrairDataCivilLocal(s.startsAt, s.timeZone);
                          const ehDataInicial = dataInicioAtestado === dataLocal;
                          return (
                            <div key={s.id} className="timeline-item">
                              <div className="timeline-date">
                                {formatarDataLegivel(dataLocal)}
                                <br />
                                {formatarIntervaloHorario(s.startsAt, s.endsAt, s.timeZone)}
                              </div>
                              <div className="timeline-main">
                                <b>Comparecimento confirmado</b>
                                <p>
                                  Apto para emissão de atestado de presença
                                  {dataInicioAtestado
                                    ? ` (período a partir de ${formatarDataLegivel(dataInicioAtestado)})`
                                    : ''}
                                </p>
                                <div className="inline-actions" style={{ marginTop: 6, gap: 8 }}>
                                  <IndicadorStatus status="COMPLETED" />
                                  <Botao
                                    variante="link"
                                    onClick={() => {
                                      definirDataInicioAtestado(ehDataInicial ? '' : dataLocal);
                                      definirPaginaPresenca(1);
                                    }}
                                  >
                                    {ehDataInicial
                                      ? '✓ Data inicial do atestado (remover filtro)'
                                      : 'Atestado a partir deste dia'}
                                  </Botao>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      ) : (
                        <div className="empty">
                          {dataInicioAtestado
                            ? `Nenhuma presença realizada a partir de ${formatarDataLegivel(dataInicioAtestado)}.`
                            : 'Nenhuma presença realizada registrada para este paciente.'}
                        </div>
                      );
                    })()
                  )}
                </div>

                {historicoPresencaApi && (
                  <div
                    className="section-title"
                    style={{ marginTop: 14, marginBottom: 0, paddingTop: 12, borderTop: '1px solid #edf2f4' }}
                  >
                    <small style={{ color: '#8297a1' }}>
                      Total de comparecimentos registrados: <b>{historicoPresencaApi.totalCompleted}</b> · Página{' '}
                      {historicoPresencaApi.page}
                    </small>
                    <div className="inline-actions">
                      <Botao
                        disabled={paginaPresenca <= 1 || carregandoPresenca}
                        onClick={() => definirPaginaPresenca((p) => Math.max(1, p - 1))}
                      >
                        ← Página anterior
                      </Botao>
                      <Botao
                        disabled={!historicoPresencaApi.hasMore || carregandoPresenca}
                        onClick={() => definirPaginaPresenca((p) => p + 1)}
                      >
                        Próxima página →
                      </Botao>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="timeline">
                {sessoesPaciente.length > 0 ? (
                  sessoesPaciente.map((s) => {
                    const dataLocal = extrairDataCivilLocal(s.startsAt, s.timeZone);
                    const consumoVinculado = pacoteAtivo?.consumptions.find(
                      (c) => c.sessionId === s.id,
                    );
                    return (
                      <div key={s.id} className="timeline-item">
                        <div className="timeline-date">
                          {formatarDataLegivel(dataLocal)}
                          <br />
                          {formatarIntervaloHorario(s.startsAt, s.endsAt, s.timeZone)}
                        </div>
                        <div className="timeline-main">
                          <b>Atendimento agendado</b>
                          <p>
                            Fuso: {s.timeZone}
                            {consumoVinculado
                              ? ` · Abateu 1 sessão (${
                                  consumoVinculado.reason === 'COMPLETED_ATTENDANCE'
                                    ? 'presença'
                                    : 'falta convênio'
                                })`
                              : s.status === 'CANCELLED'
                                ? ' · Desmarcação prévia (não abateu pacote)'
                                : ''}
                          </p>
                          <IndicadorStatus status={s.status} />
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="empty">Nenhum atendimento registrado para este paciente.</div>
                )}
              </div>
            )}
          </div>
        )}

        {tokenClinico && (aba === 'avaliacao' || aba === 'evolucoes') && (
          <ProntuarioConectado key={pacienteSelecionado.id} token={tokenClinico} idPaciente={pacienteSelecionado.id} aba={aba} />
        )}
        {!tokenClinico && aba === 'avaliacao' && (
          <div className="panel detail-section" style={{ marginTop: 18 }}>
            <h3>Avaliação inicial</h3>
            <p className="section-caption">Ficha estruturada com marcações rápidas.</p>
            {avaliacao ? (
              <div className="clinical-grid">
                <div className="clinical-card">
                  <h4>Triagem rápida</h4>
                  <div className="detail-row">
                    <span>Data</span>
                    <b>{formatarDataLegivel(avaliacao.date)}</b>
                  </div>
                  <div className="detail-row">
                    <span>Prematuridade</span>
                    <b>{avaliacao.prem}</b>
                  </div>
                  <div className="detail-row">
                    <span>Crise convulsiva</span>
                    <b>{avaliacao.conv}</b>
                  </div>
                </div>
                <div className="clinical-card">
                  <h4>Queixa e objetivos</h4>
                  <p>{avaliacao.complaint}</p>
                  <p>{avaliacao.goals}</p>
                </div>
              </div>
            ) : (
              <div className="empty">
                Nenhuma avaliação cadastrada.{' '}
                <Botao
                  variante="link"
                  onClick={() =>
                    aoSalvarAvaliacao(pacienteSelecionado.id, {
                      date: new Date().toISOString().slice(0, 10),
                      prem: 'Não',
                      conv: 'Não',
                      complaint: 'Avaliação motora e funcional inicial.',
                      history: 'Paciente em acompanhamento regular.',
                      goals: 'Ganho de equilíbrio e coordenação.',
                      notes: '',
                    })
                  }
                >
                  Criar avaliação padrão →
                </Botao>
              </div>
            )}
          </div>
        )}

        {!tokenClinico && aba === 'evolucoes' && (
          <div className="panel detail-section" style={{ marginTop: 18 }}>
            <div className="section-title">
              <div>
                <h3>Evoluções clínicas</h3>
                <p className="section-caption">Registros em ordem cronológica.</p>
              </div>
              <Botao
                variante="primary"
                onClick={() =>
                  aoSalvarEvolucao({
                    id: Math.random().toString(36).slice(2, 10),
                    pid: pacienteSelecionado.id,
                    date: new Date().toISOString().slice(0, 10),
                    text: 'Atividades de equilíbrio e mobilidade funcional com boa resposta.',
                    professional: 'Profissional Demo',
                  })
                }
              >
                ＋ Nova evolução rápida
              </Botao>
            </div>
            {evolucoesPaciente.length > 0 ? (
              evolucoesPaciente.map((ev) => (
                <div key={ev.id} className="timeline-item">
                  <div className="timeline-date">{formatarDataLegivel(ev.date)}</div>
                  <div className="timeline-main">
                    <b>{ev.professional}</b>
                    <p>{ev.text}</p>
                  </div>
                </div>
              ))
            ) : (
              <div className="empty">Nenhuma evolução registrada.</div>
            )}
          </div>
        )}

        {modalCadastro}
        {modalPacoteAberto && (
          <JanelaModal
            titulo={`Novo pacote · ${pacienteSelecionado.name}`}
            aoFechar={() => definirModalPacoteAberto(false)}
            acoes={
              <>
                <Botao onClick={() => definirModalPacoteAberto(false)} disabled={salvandoPacote}>
                  Cancelar
                </Botao>
                <Botao variante="primary" onClick={salvarNovoPacote} disabled={salvandoPacote}>
                  {salvandoPacote ? 'Criando...' : 'Criar pacote'}
                </Botao>
              </>
            }
          >
            <div className="form-grid">
              <CampoFormulario rotulo="Modalidade de cobertura" htmlFor="pkg-coverage">
                <select
                  id="pkg-coverage"
                  value={modalidadeNovoPacote}
                  onChange={(e) =>
                    definirModalidadeNovoPacote(e.target.value as ModalidadeCoberturaPacote)
                  }
                >
                  <option value="HEALTH_PLAN">Convênio (plano de saúde)</option>
                  <option value="PRIVATE">Particular</option>
                </select>
              </CampoFormulario>

              <CampoFormulario rotulo="Total de sessões" htmlFor="pkg-total">
                <input
                  id="pkg-total"
                  type="number"
                  min={1}
                  max={200}
                  value={totalNovoPacote}
                  onChange={(e) => definirTotalNovoPacote(Number(e.target.value))}
                />
              </CampoFormulario>
            </div>
            <div className="form-note">
              Em pacotes de <b>Convênio</b>, faltas sem aviso abatem 1 sessão do pacote sem serem
              registradas como presença. O controle de pacote mede apenas o saldo de sessões, sem
              representar quitação financeira.
            </div>
            <div className="error">{erroNovoPacote}</div>
          </JanelaModal>
        )}
      </>
    );
  }

  return (
    <>
      <CabecalhoPagina
        sobretitulo="Cuidado contínuo"
        titulo="Pacientes"
        subtitulo="Os detalhes de cada história, sempre por perto."
        acao={perfilUsuario === 'ADMIN' ? (
          <Botao
            variante="primary"
            onClick={() => {
              definirPacienteEmEdicao(null);
              definirModalPacienteAberto(true);
            }}
          >
            ＋ Novo paciente
          </Botao>
        ) : undefined}
      />

      <div className="toolbar" style={{ marginBottom: 16 }}>
        <input
          className="search"
          placeholder="⌕  Buscar paciente pelo nome"
          value={consulta}
          onChange={(e) => definirConsulta(e.target.value)}
        />
      </div>

      <Painel
        titulo="Pacientes em acompanhamento"
        subtitulo={`${pacientes.length} paciente(s) na base`}
      >
        <div className="simple-list">
          {filtrado.length > 0 ? (
            filtrado.map((p) => {
              const pkg = obterPacotePrincipal(p.id);
              const usadas = pkg ? pkg.usedSessions : p.used;
              const total = pkg ? pkg.totalSessions : p.total;
              const modalidade = pkg
                ? pkg.coverageType === 'HEALTH_PLAN'
                  ? 'Convênio'
                  : 'Particular'
                : p.plan;
              return (
                <div key={p.id} className="list-row">
                  <div className="avatar">{obterIniciais(p.name)}</div>
                  <div className="grow">
                    <b>{p.name}</b>
                    <p>
                      {p.responsible || 'Sem responsável informado'} · {modalidade}
                    </p>
                    <div className="progress" style={{ maxWidth: 200 }}>
                      <i style={{ width: `${Math.min(100, (usadas / Math.max(1, total)) * 100)}%` }} />
                    </div>
                  </div>
                  <IndicadorStatus rotulo={`${usadas}/${total} sessões`} tom="blue" />
                  <Botao
                    variante="link"
                    onClick={() => {
                      definirIdPacienteSelecionado(p.id);
                      definirDataInicioAtestado('');
                      definirPaginaPresenca(1);
                    }}
                  >
                    Ver ficha →
                  </Botao>
                </div>
              );
            })
          ) : (
            <div className="empty">Nenhum paciente encontrado.</div>
          )}
        </div>
      </Painel>

      {modalCadastro}
    </>
  );
}
