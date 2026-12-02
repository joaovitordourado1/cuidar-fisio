import { useEffect, useState } from 'react';
import type {
  PackageCoverageType,
  ApiPackage,
  Role,
  ApiAttendanceHistoryResponse,
  ApiSession,
} from '../../types/agenda';
import type {
  DemoPatient,
  DemoEvolution,
  DemoAssessment,
} from '../../types/demo';
import {
  extractLocalCivilDate,
  formatHumanDate,
  formatTimeInterval,
  getInitials,
} from '../../lib/date-time';
import { clinicalApi } from '../../lib/api';
import type { ClinicalDraftStore } from '../../lib/clinical-drafts';
import type { ClinicalPatient } from '../../types/clinical';
import { ConnectedMedicalRecord } from './ConnectedMedicalRecord';
import { Button } from '../ui/Button';
import { FormField } from '../ui/FormField';
import { ModalDialog } from '../ui/ModalDialog';
import { PageHeader } from '../ui/PageHeader';
import { Panel } from '../ui/Panel';
import { StatusPill } from '../ui/StatusPill';
import { PatientFormModal } from './PatientFormModal';

export interface PatientsWorkspaceProps {
  patients: DemoPatient[];
  sessions: ApiSession[];
  packages: ApiPackage[];
  assessments: Record<string, DemoAssessment>;
  evolutions: DemoEvolution[];
  roleUser: Role;
  clinicalToken?: string | null;
  clinicalDrafts: ClinicalDraftStore;
  recordInitial?: string | null;
  onSavePatient: (patient: DemoPatient, idExistente?: string) => Promise<void>;
  onCreatePackage: (data: {
    patientId: string;
    totalSessions: number;
    coverageType: PackageCoverageType;
  }) => Promise<void>;
  onLoadHistoryAttendance?: (
    patientId: string,
    pageNumber: number,
    fromDate?: string,
  ) => Promise<ApiAttendanceHistoryResponse | null>;
  onSaveAssessment: (patientId: string, assessment: DemoAssessment) => void;
  onSaveEvolution: (evolution: DemoEvolution) => void;
}

export function PatientsWorkspace({
  patients,
  sessions,
  packages,
  assessments,
  evolutions,
  roleUser,
  clinicalToken,
  clinicalDrafts,
  recordInitial,
  onSavePatient,
  onCreatePackage,
  onLoadHistoryAttendance,
  onSaveAssessment,
  onSaveEvolution,
}: PatientsWorkspaceProps) {
  const [query, setQuery] = useState('');
  const [idPatientSelected, setIdPatientSelected] = useState<string | null>(recordInitial ?? null);
  const [tab, setTab] = useState<'visao' | 'historico' | 'avaliacao' | 'evolucoes'>(recordInitial ? 'avaliacao' : 'visao');
  const [modeCertificate, setModeCertificate] = useState(true);
  const [dataStartCertificate, setDataStartCertificate] = useState('');
  const [pageAttendance, setPageAttendance] = useState(1);
  const [historyAttendanceApi, setHistoryAttendanceApi] =
    useState<ApiAttendanceHistoryResponse | null>(null);
  const [loadingAttendance, setLoadingAttendance] = useState(false);
  const [patientInEditing, setPatientInEditing] = useState<DemoPatient | null>(null);
  const [modalPatientOpen, setModalPatientOpen] = useState(false);
  const [modalPackageOpen, setModalPackageOpen] = useState(false);
  const [totalNewPackage, setTotalNewPackage] = useState<number>(10);
  const [coverageTypeNewPackage, setCoverageTypeNewPackage] =
    useState<PackageCoverageType>('HEALTH_PLAN');
  const [errorNewPackage, setErrorNewPackage] = useState('');
  const [savingPackage, setSavingPackage] = useState(false);

  const [dataClinical, setDataClinical] = useState<ClinicalPatient | null>(null);
  const [errorRegistration, setErrorRegistration] = useState('');
  const [errorAttendance, setErrorAttendance] = useState('');
  const [revisionRegistration, setRevisionRegistration] = useState(0);
  const patientBase = patients.find((p) => p.id === idPatientSelected) || null;
  const selectedPatient = patientBase && dataClinical && dataClinical.id === patientBase.id
    ? { ...patientBase, name: dataClinical.name, birth: dataClinical.birthDate ?? '', cpf: dataClinical.cpf ?? '',
        phone: dataClinical.phone ?? '', address: dataClinical.address ?? '', responsible: dataClinical.guardian ?? '' }
    : patientBase;

  useEffect(() => {
    let isActive = true;
    setDataClinical(null);
    setErrorRegistration('');
    if (!clinicalToken || !idPatientSelected) return;
    clinicalApi.getPatient(clinicalToken, idPatientSelected)
      .then((p) => { if (isActive) setDataClinical(p); })
      .catch(() => { if (isActive) setErrorRegistration('Não foi possível carregar os dados do paciente.'); });
    return () => { isActive = false; };
  }, [clinicalToken, idPatientSelected, revisionRegistration]);
  const filtered = patients.filter((p) => p.name.toLowerCase().includes(query.toLowerCase()));

  const getPackagePrimary = (patientId: string): ApiPackage | undefined =>
    packages.find((pkg) => pkg.patientId === patientId);

  useEffect(() => {
    let isActive = true;
    if (!idPatientSelected || tab !== 'historico' || !onLoadHistoryAttendance) {
      setHistoryAttendanceApi(null);
      return;
    }
    setLoadingAttendance(true);
    setErrorAttendance('');
    onLoadHistoryAttendance(
      idPatientSelected,
      pageAttendance,
      dataStartCertificate || undefined,
    )
      .then((res) => {
        if (isActive) setHistoryAttendanceApi(res);
      })
      .catch(() => {
        if (isActive) { setHistoryAttendanceApi(null); setErrorAttendance('Não foi possível consultar o histórico na API.'); }
      })
      .finally(() => {
        if (isActive) setLoadingAttendance(false);
      });
    return () => {
      isActive = false;
    };
  }, [
    idPatientSelected,
    tab,
    pageAttendance,
    dataStartCertificate,
    onLoadHistoryAttendance,
  ]);

  const modalRegistration = modalPatientOpen && (
    <PatientFormModal
      initial={patientInEditing}
      connected={Boolean(clinicalToken)}
      onClose={() => setModalPatientOpen(false)}
      onSave={async (p) => {
        await onSavePatient(p, patientInEditing?.id);
        setRevisionRegistration((previous) => previous + 1);
        setModalPatientOpen(false);
      }}
    />
  );

  if (selectedPatient) {
    const patientSessions = sessions
      .filter((s) => s.patientId === selectedPatient.id)
      .sort((a, b) => b.startsAt.localeCompare(a.startsAt));
    const packagesPatient = packages.filter((pkg) => pkg.patientId === selectedPatient.id);
    const packageActive = packagesPatient[0];
    const patientEvolutions = evolutions
      .filter((ev) => ev.pid === selectedPatient.id)
      .sort((a, b) => b.date.localeCompare(a.date));
    const assessment = assessments[selectedPatient.id];

    const usedDisplay = packageActive ? packageActive.usedSessions : selectedPatient.used;
    const totalDisplay = packageActive ? packageActive.totalSessions : selectedPatient.total;
    const remainingDisplay = packageActive
      ? packageActive.remainingSessions
      : Math.max(0, totalDisplay - usedDisplay);
    const coverageTypeDisplay = packageActive
      ? packageActive.coverageType === 'HEALTH_PLAN'
        ? 'Convênio'
        : 'Particular'
      : selectedPatient.plan;

    const saveNewPackage = async () => {
      setErrorNewPackage('');
      setSavingPackage(true);
      try {
        await onCreatePackage({
          patientId: selectedPatient.id,
          totalSessions: totalNewPackage,
          coverageType: coverageTypeNewPackage,
        });
        setModalPackageOpen(false);
      } catch (error) {
        setErrorNewPackage(
          error instanceof Error ? error.message : 'Não foi possível criar o pacote.',
        );
      } finally {
        setSavingPackage(false);
      }
    };

    return (
      <>
        <Button
          variant="link"
          className="back"
          onClick={() => { setIdPatientSelected(null); setTab('visao'); }}
        >
          ← Voltar para pacientes
        </Button>

        <div className="panel">
          <div className="detail-hero">
            <div className="avatar">{getInitials(selectedPatient.name)}</div>
            <div className="grow">
              <div className="eyebrow">FICHA DO PACIENTE</div>
              <h2>{selectedPatient.name}</h2>
              <p>
                {coverageTypeDisplay} · Responsável:{' '}
                {selectedPatient.responsible || 'não informado'}
              </p>
            </div>
            <div className="inline-actions">
              {roleUser === 'ADMIN' && (
                <Button
                  variant="primary"
                  onClick={() => {
                    setCoverageTypeNewPackage(
                      selectedPatient.plan === 'Convênio' ? 'HEALTH_PLAN' : 'PRIVATE',
                    );
                    setTotalNewPackage(10);
                    setErrorNewPackage('');
                    setModalPackageOpen(true);
                  }}
                >
                  ＋ Novo pacote
                </Button>
              )}
              <Button
                disabled={Boolean(clinicalToken && dataClinical?.id !== selectedPatient.id)}
                onClick={() => {
                  setPatientInEditing(selectedPatient);
                  setModalPatientOpen(true);
                }}
              >
                Editar cadastro
              </Button>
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
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`tab ${tab === key ? 'active' : ''}`.trim()}
                onClick={() => setTab(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {errorRegistration && <p className="error" role="alert">{errorRegistration}</p>}
        {tab === 'visao' && (
          <div className="detail-wrap">
            <div className="panel detail-section">
              <h3>Dados do paciente</h3>
              <p className="section-caption">Informações de cadastro.</p>
              <div className="detail-row">
                <span>Nascimento</span>
                <b>{selectedPatient.birth ? formatHumanDate(selectedPatient.birth) : 'Não informado'}</b>
              </div>
              <div className="detail-row">
                <span>CPF</span>
                <b>{selectedPatient.cpf || 'Não informado'}</b>
              </div>
              <div className="detail-row">
                <span>Telefone</span>
                <b>{selectedPatient.phone || 'Não informado'}</b>
              </div>
              <div className="detail-row">
                <span>Endereço</span>
                <b>{selectedPatient.address || 'Não informado'}</b>
              </div>
              <div className="detail-row">
                <span>Responsável</span>
                <b>{selectedPatient.responsible || 'Não informado'}</b>
              </div>
            </div>

            <div className="panel detail-section">
              <h3>Pacote e consumo de sessões</h3>
              <p className="section-caption">
                Saldo operacional de sessões (independente de quitação financeira).
              </p>
              <div className="balance-box">
                Sessões consumidas ({coverageTypeDisplay})
                <strong>
                  {usedDisplay} <small>de {totalDisplay}</small>
                </strong>
                <div className="bar">
                  <i
                    style={{
                      width: `${Math.min(100, (usedDisplay / Math.max(1, totalDisplay)) * 100)}%`,
                    }}
                  />
                </div>
                <small>{remainingDisplay} sessões restantes no pacote</small>
              </div>

              {packageActive && (
                <div style={{ marginTop: 14 }}>
                  <div className="detail-row">
                    <span>Atendimentos realizados (presença)</span>
                    <b>{packageActive.completedSessionsCount}</b>
                  </div>
                  <div className="detail-row">
                    <span>Faltas contabilizadas no convênio (RN02)</span>
                    <b>{packageActive.healthPlanBillableAbsencesCount}</b>
                  </div>
                  {packageActive.consumptions.length > 0 && (
                    <div className="status-history-box" style={{ marginTop: 12, marginBottom: 0 }}>
                      <b>Registros que abateram deste pacote</b>
                      <div className="status-history-list">
                        {packageActive.consumptions.map((consumption) => {
                          const dataSession = formatHumanDate(
                            extractLocalCivilDate(consumption.sessionStartsAt),
                          );
                          const interval = formatTimeInterval(
                            consumption.sessionStartsAt,
                            consumption.sessionEndsAt,
                          );
                          return (
                            <div key={consumption.id} className="status-history-row">
                              <span>
                                {dataSession} · {interval}
                              </span>
                              <small>
                                {consumption.reason === 'COMPLETED_ATTENDANCE'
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

        {tab === 'historico' && errorAttendance && <p className="error" role="alert">{errorAttendance}</p>}
        {tab === 'historico' && !errorAttendance && (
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
                    className={modeCertificate ? 'active' : ''}
                    onClick={() => setModeCertificate(true)}
                  >
                    Atestado (somente presenças)
                  </button>
                  <button
                    type="button"
                    className={!modeCertificate ? 'active' : ''}
                    onClick={() => setModeCertificate(false)}
                  >
                    Todos os registros
                  </button>
                </div>
                <Button onClick={() => window.print()}>↓ Imprimir atestado</Button>
              </div>
            </div>

            {modeCertificate && (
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
                    value={dataStartCertificate}
                    onChange={(event) => {
                      setDataStartCertificate(event.target.value);
                      setPageAttendance(1);
                    }}
                  />
                  {dataStartCertificate && (
                    <Button
                      onClick={() => {
                        setDataStartCertificate('');
                        setPageAttendance(1);
                      }}
                    >
                      Limpar filtro de data
                    </Button>
                  )}
                </div>
                <small style={{ color: '#53717f' }}>
                  {dataStartCertificate
                    ? `Exibindo comparecimentos realizados a partir de ${formatHumanDate(dataStartCertificate)}.`
                    : 'Você também pode clicar em "Atestado a partir deste dia" em qualquer presença abaixo.'}
                </small>
              </div>
            )}

            {modeCertificate ? (
              <>
                <div className="timeline">
                  {loadingAttendance ? (
                    <div className="empty">Carregando datas de comparecimento...</div>
                  ) : historyAttendanceApi ? (
                    historyAttendanceApi.items.length > 0 ? (
                      historyAttendanceApi.items.map((item) => {
                        const isStartDate = dataStartCertificate === item.attendanceDate;
                        return (
                          <div key={item.sessionId} className="timeline-item">
                            <div className="timeline-date">
                              {formatHumanDate(item.attendanceDate)}
                              <br />
                              {formatTimeInterval(item.startsAt, item.endsAt, item.timeZone)}
                            </div>
                            <div className="timeline-main">
                              <b>Comparecimento confirmado · {item.professional.name}</b>
                              <p>
                                Apto para emissão de atestado de presença
                                {dataStartCertificate
                                  ? ` (período a partir de ${formatHumanDate(dataStartCertificate)})`
                                  : ''}
                              </p>
                              <div className="inline-actions" style={{ marginTop: 6, gap: 8 }}>
                                <StatusPill status="COMPLETED" />
                                <Button
                                  variant="link"
                                  onClick={() => {
                                    setDataStartCertificate(
                                      isStartDate ? '' : item.attendanceDate,
                                    );
                                    setPageAttendance(1);
                                  }}
                                >
                                  {isStartDate
                                    ? '✓ Data inicial do atestado (remover filtro)'
                                    : 'Atestado a partir deste dia'}
                                </Button>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <div className="empty">
                        {dataStartCertificate
                          ? `Nenhuma presença realizada a partir de ${formatHumanDate(dataStartCertificate)}.`
                          : 'Nenhuma presença realizada registrada para este paciente.'}
                      </div>
                    )
                  ) : (
                    (() => {
                      const onlyCompleted = patientSessions.filter((s) => {
                        if (s.status !== 'COMPLETED') return false;
                        if (!dataStartCertificate) return true;
                        const localDate = extractLocalCivilDate(s.startsAt, s.timeZone);
                        return localDate >= dataStartCertificate;
                      });
                      return onlyCompleted.length > 0 ? (
                        onlyCompleted.map((s) => {
                          const localDate = extractLocalCivilDate(s.startsAt, s.timeZone);
                          const isStartDate = dataStartCertificate === localDate;
                          return (
                            <div key={s.id} className="timeline-item">
                              <div className="timeline-date">
                                {formatHumanDate(localDate)}
                                <br />
                                {formatTimeInterval(s.startsAt, s.endsAt, s.timeZone)}
                              </div>
                              <div className="timeline-main">
                                <b>Comparecimento confirmado</b>
                                <p>
                                  Apto para emissão de atestado de presença
                                  {dataStartCertificate
                                    ? ` (período a partir de ${formatHumanDate(dataStartCertificate)})`
                                    : ''}
                                </p>
                                <div className="inline-actions" style={{ marginTop: 6, gap: 8 }}>
                                  <StatusPill status="COMPLETED" />
                                  <Button
                                    variant="link"
                                    onClick={() => {
                                      setDataStartCertificate(isStartDate ? '' : localDate);
                                      setPageAttendance(1);
                                    }}
                                  >
                                    {isStartDate
                                      ? '✓ Data inicial do atestado (remover filtro)'
                                      : 'Atestado a partir deste dia'}
                                  </Button>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      ) : (
                        <div className="empty">
                          {dataStartCertificate
                            ? `Nenhuma presença realizada a partir de ${formatHumanDate(dataStartCertificate)}.`
                            : 'Nenhuma presença realizada registrada para este paciente.'}
                        </div>
                      );
                    })()
                  )}
                </div>

                {historyAttendanceApi && (
                  <div
                    className="section-title"
                    style={{ marginTop: 14, marginBottom: 0, paddingTop: 12, borderTop: '1px solid #edf2f4' }}
                  >
                    <small style={{ color: '#8297a1' }}>
                      Total de comparecimentos registrados: <b>{historyAttendanceApi.totalCompleted}</b> · Página{' '}
                      {historyAttendanceApi.page}
                    </small>
                    <div className="inline-actions">
                      <Button
                        disabled={pageAttendance <= 1 || loadingAttendance}
                        onClick={() => setPageAttendance((p) => Math.max(1, p - 1))}
                      >
                        ← Página anterior
                      </Button>
                      <Button
                        disabled={!historyAttendanceApi.hasMore || loadingAttendance}
                        onClick={() => setPageAttendance((p) => p + 1)}
                      >
                        Próxima página →
                      </Button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="timeline">
                {patientSessions.length > 0 ? (
                  patientSessions.map((s) => {
                    const localDate = extractLocalCivilDate(s.startsAt, s.timeZone);
                    const consumptionLinked = packageActive?.consumptions.find(
                      (c) => c.sessionId === s.id,
                    );
                    return (
                      <div key={s.id} className="timeline-item">
                        <div className="timeline-date">
                          {formatHumanDate(localDate)}
                          <br />
                          {formatTimeInterval(s.startsAt, s.endsAt, s.timeZone)}
                        </div>
                        <div className="timeline-main">
                          <b>Atendimento agendado</b>
                          <p>
                            Fuso: {s.timeZone}
                            {consumptionLinked
                              ? ` · Abateu 1 sessão (${
                                  consumptionLinked.reason === 'COMPLETED_ATTENDANCE'
                                    ? 'presença'
                                    : 'falta convênio'
                                })`
                              : s.status === 'CANCELLED'
                                ? ' · Desmarcação prévia (não abateu pacote)'
                                : ''}
                          </p>
                          <StatusPill status={s.status} />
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

        {clinicalToken && (tab === 'avaliacao' || tab === 'evolucoes') && (
          <ConnectedMedicalRecord key={selectedPatient.id} token={clinicalToken} patientId={selectedPatient.id} tab={tab} drafts={clinicalDrafts} />
        )}
        {!clinicalToken && tab === 'avaliacao' && (
          <div className="panel detail-section" style={{ marginTop: 18 }}>
            <h3>Avaliação inicial</h3>
            <p className="section-caption">Ficha estruturada com marcações rápidas.</p>
            {assessment ? (
              <div className="clinical-grid">
                <div className="clinical-card">
                  <h4>Triagem rápida</h4>
                  <div className="detail-row">
                    <span>Data</span>
                    <b>{formatHumanDate(assessment.date)}</b>
                  </div>
                  <div className="detail-row">
                    <span>Prematuridade</span>
                    <b>{assessment.prem}</b>
                  </div>
                  <div className="detail-row">
                    <span>Crise convulsiva</span>
                    <b>{assessment.conv}</b>
                  </div>
                </div>
                <div className="clinical-card">
                  <h4>Queixa e objetivos</h4>
                  <p>{assessment.complaint}</p>
                  <p>{assessment.goals}</p>
                </div>
              </div>
            ) : (
              <div className="empty">
                Nenhuma avaliação cadastrada.{' '}
                <Button
                  variant="link"
                  onClick={() =>
                    onSaveAssessment(selectedPatient.id, {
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
                </Button>
              </div>
            )}
          </div>
        )}

        {!clinicalToken && tab === 'evolucoes' && (
          <div className="panel detail-section" style={{ marginTop: 18 }}>
            <div className="section-title">
              <div>
                <h3>Evoluções clínicas</h3>
                <p className="section-caption">Registros em ordem cronológica.</p>
              </div>
              <Button
                variant="primary"
                onClick={() =>
                  onSaveEvolution({
                    id: Math.random().toString(36).slice(2, 10),
                    pid: selectedPatient.id,
                    date: new Date().toISOString().slice(0, 10),
                    text: 'Atividades de equilíbrio e mobilidade funcional com boa resposta.',
                    professional: 'Profissional Demo',
                  })
                }
              >
                ＋ Nova evolução rápida
              </Button>
            </div>
            {patientEvolutions.length > 0 ? (
              patientEvolutions.map((ev) => (
                <div key={ev.id} className="timeline-item">
                  <div className="timeline-date">{formatHumanDate(ev.date)}</div>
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

        {modalRegistration}
        {modalPackageOpen && (
          <ModalDialog
            title={`Novo pacote · ${selectedPatient.name}`}
            onClose={() => setModalPackageOpen(false)}
            dirty={totalNewPackage !== 10 || coverageTypeNewPackage !== (selectedPatient.plan === 'Convênio' ? 'HEALTH_PLAN' : 'PRIVATE')}
            busy={savingPackage}
            actions={(requestClose) => (
              <>
                <Button onClick={requestClose} disabled={savingPackage}>
                  Cancelar
                </Button>
                <Button variant="primary" onClick={saveNewPackage} disabled={savingPackage}>
                  {savingPackage ? 'Criando...' : 'Criar pacote'}
                </Button>
              </>
            )}
          >
            <div className="form-grid">
              <FormField label="Modalidade de cobertura" htmlFor="pkg-coverage">
                <select
                  id="pkg-coverage"
                  value={coverageTypeNewPackage}
                  onChange={(e) =>
                    setCoverageTypeNewPackage(e.target.value as PackageCoverageType)
                  }
                >
                  <option value="HEALTH_PLAN">Convênio (plano de saúde)</option>
                  <option value="PRIVATE">Particular</option>
                </select>
              </FormField>

              <FormField label="Total de sessões" htmlFor="pkg-total">
                <input
                  id="pkg-total"
                  type="number"
                  min={1}
                  max={200}
                  value={totalNewPackage}
                  onChange={(e) => setTotalNewPackage(Number(e.target.value))}
                />
              </FormField>
            </div>
            <div className="form-note">
              Em pacotes de <b>Convênio</b>, faltas sem aviso abatem 1 sessão do pacote sem serem
              registradas como presença. O controle de pacote mede apenas o saldo de sessões, sem
              representar quitação financeira.
            </div>
            <div className="error">{errorNewPackage}</div>
          </ModalDialog>
        )}
      </>
    );
  }

  return (
    <>
      <PageHeader
        eyebrow="Cuidado contínuo"
        title="Pacientes"
        subtitle="Os detalhes de cada história, sempre por perto."
        action={roleUser === 'ADMIN' ? (
          <Button
            variant="primary"
            onClick={() => {
              setPatientInEditing(null);
              setModalPatientOpen(true);
            }}
          >
            ＋ Novo paciente
          </Button>
        ) : undefined}
      />

      <div className="toolbar" style={{ marginBottom: 16 }}>
        <input
          className="search"
          placeholder="⌕  Buscar paciente pelo nome"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <Panel
        title="Pacientes em acompanhamento"
        subtitle={`${patients.length} paciente(s) na base`}
      >
        <div className="simple-list">
          {filtered.length > 0 ? (
            filtered.map((p) => {
              const pkg = getPackagePrimary(p.id);
              const used = pkg ? pkg.usedSessions : p.used;
              const total = pkg ? pkg.totalSessions : p.total;
              const coverageType = pkg
                ? pkg.coverageType === 'HEALTH_PLAN'
                  ? 'Convênio'
                  : 'Particular'
                : p.plan;
              return (
                <div key={p.id} className="list-row">
                  <div className="avatar">{getInitials(p.name)}</div>
                  <div className="grow">
                    <b>{p.name}</b>
                    <p>
                      {p.responsible || 'Sem responsável informado'} · {coverageType}
                    </p>
                    <div className="progress" style={{ maxWidth: 200 }}>
                      <i style={{ width: `${Math.min(100, (used / Math.max(1, total)) * 100)}%` }} />
                    </div>
                  </div>
                  <StatusPill label={`${used}/${total} sessões`} tone="blue" />
                  <Button
                    variant="link"
                    onClick={() => {
                      setIdPatientSelected(p.id);
                      setDataStartCertificate('');
                      setPageAttendance(1);
                    }}
                  >
                    Ver ficha →
                  </Button>
                </div>
              );
            })
          ) : (
            <div className="empty">Nenhum paciente encontrado.</div>
          )}
        </div>
      </Panel>

      {modalRegistration}
    </>
  );
}
