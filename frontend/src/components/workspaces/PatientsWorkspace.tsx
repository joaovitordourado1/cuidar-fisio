import { useEffect, useState } from 'react';
import { isClinicManager } from '../../lib/roles';
import type {
  PackageCoverageType,
  ApiPackage,
  Role,
  ApiAttendanceHistoryResponse,
  ApiPatientAttendanceItem,
  ApiPatientSessionsResponse,
  ApiSession,
  AuthProfessional,
  SessionStatus,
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
import { agendaApi, ApiClientError, clinicalApi } from '../../lib/api';
import type { ClinicalDraftStore } from '../../lib/clinical-drafts';
import type { ClinicalPatient } from '../../types/clinical';
import { AttendancePrintReport } from './AttendancePrintReport';
import { ConnectedMedicalRecord } from './ConnectedMedicalRecord';
import { DemoMedicalRecord } from './DemoMedicalRecord';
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
  professional: AuthProfessional;
  clinicalToken?: string | null;
  clinicalDrafts: ClinicalDraftStore;
  recordInitial?: string | null;
  recordInitialTab?: 'visao' | 'historico' | 'avaliacao' | 'evolucoes' | 'historico_clinico';
  initialEvolutionSessionId?: string | null;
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
    toDate?: string,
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
  professional,
  clinicalToken,
  clinicalDrafts,
  recordInitial,
  recordInitialTab,
  initialEvolutionSessionId,
  onSavePatient,
  onCreatePackage,
  onLoadHistoryAttendance,
  onSaveAssessment,
  onSaveEvolution,
}: PatientsWorkspaceProps) {
  const [query, setQuery] = useState('');
  const [idPatientSelected, setIdPatientSelected] = useState<string | null>(recordInitial ?? null);
  const [tab, setTab] = useState<'visao' | 'historico' | 'avaliacao' | 'evolucoes' | 'historico_clinico'>(
    recordInitial ? (recordInitialTab ?? 'avaliacao') : 'visao',
  );
  const [modeCertificate, setModeCertificate] = useState(true);
  const [dataStartCertificate, setDataStartCertificate] = useState('');
  const [dataEndCertificate, setDataEndCertificate] = useState('');
  const [pageAttendance, setPageAttendance] = useState(1);
  const [historyAttendanceApi, setHistoryAttendanceApi] =
    useState<ApiAttendanceHistoryResponse | null>(null);
  const [loadingAttendance, setLoadingAttendance] = useState(false);
  const [attendanceRetry, setAttendanceRetry] = useState(0);
  const [sessionHistoryFrom, setSessionHistoryFrom] = useState('');
  const [sessionHistoryTo, setSessionHistoryTo] = useState('');
  const [sessionHistoryStatus, setSessionHistoryStatus] = useState<SessionStatus | ''>('');
  const [sessionHistoryPage, setSessionHistoryPage] = useState(1);
  const [sessionHistoryApi, setSessionHistoryApi] = useState<ApiPatientSessionsResponse | null>(null);
  const [loadingSessionHistory, setLoadingSessionHistory] = useState(false);
  const [errorSessionHistory, setErrorSessionHistory] = useState('');
  const [sessionHistoryRetry, setSessionHistoryRetry] = useState(0);
  const [printingAttendance, setPrintingAttendance] = useState(false);
  const [printError, setPrintError] = useState('');
  const [printableAttendance, setPrintableAttendance] = useState<{
    items: ApiPatientAttendanceItem[];
    issuedAt: string;
  } | null>(null);
  const [printPending, setPrintPending] = useState(false);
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
  const [attendanceNotFound, setAttendanceNotFound] = useState(false);
  const [sessionHistoryNotFound, setSessionHistoryNotFound] = useState(false);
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

  useEffect(() => {
    let isActive = true;
    if (!idPatientSelected || tab !== 'historico' || !modeCertificate || !onLoadHistoryAttendance) {
      setHistoryAttendanceApi(null);
      setLoadingAttendance(false);
      return;
    }
    if (dataStartCertificate && dataEndCertificate && dataEndCertificate < dataStartCertificate) {
      setHistoryAttendanceApi(null);
      setLoadingAttendance(false);
      setErrorAttendance('A data final deve ser igual ou posterior à data inicial.');
      return;
    }
    setLoadingAttendance(true);
    setErrorAttendance('');
    setAttendanceNotFound(false);
    onLoadHistoryAttendance(
      idPatientSelected,
      pageAttendance,
      dataStartCertificate || undefined,
      dataEndCertificate || undefined,
    )
      .then((res) => {
        if (isActive) setHistoryAttendanceApi(res);
      })
      .catch((failure) => {
        if (!isActive) return;
        setHistoryAttendanceApi(null);
        if (failure instanceof ApiClientError && failure.status === 404) {
          setAttendanceNotFound(true);
        } else {
          setErrorAttendance('Não foi possível consultar o histórico no sistema.');
        }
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
    modeCertificate,
    pageAttendance,
    dataStartCertificate,
    dataEndCertificate,
    attendanceRetry,
    onLoadHistoryAttendance,
  ]);

  useEffect(() => {
    let isActive = true;
    if (!idPatientSelected || tab !== 'historico' || modeCertificate || !clinicalToken) {
      setSessionHistoryApi(null);
      setLoadingSessionHistory(false);
      setErrorSessionHistory('');
      return;
    }
    if (sessionHistoryFrom && sessionHistoryTo && sessionHistoryTo < sessionHistoryFrom) {
      setSessionHistoryApi(null);
      setLoadingSessionHistory(false);
      setErrorSessionHistory('A data final deve ser igual ou posterior à data inicial.');
      return;
    }
    setLoadingSessionHistory(true);
    setErrorSessionHistory('');
    setSessionHistoryNotFound(false);
    agendaApi
      .listPatientSessions(clinicalToken, idPatientSelected, {
        page: sessionHistoryPage,
        limit: 20,
        fromDate: sessionHistoryFrom || undefined,
        toDate: sessionHistoryTo || undefined,
        status: sessionHistoryStatus,
      })
      .then((res) => {
        if (isActive) setSessionHistoryApi(res);
      })
      .catch((failure) => {
        if (!isActive) return;
        setSessionHistoryApi(null);
        if (failure instanceof ApiClientError && failure.status === 404) {
          setSessionHistoryNotFound(true);
        } else {
          setErrorSessionHistory('Não foi possível consultar o histórico de sessões no sistema.');
        }
      })
      .finally(() => {
        if (isActive) setLoadingSessionHistory(false);
      });
    return () => {
      isActive = false;
    };
  }, [
    idPatientSelected,
    tab,
    modeCertificate,
    clinicalToken,
    sessionHistoryPage,
    sessionHistoryFrom,
    sessionHistoryTo,
    sessionHistoryStatus,
    sessionHistoryRetry,
  ]);

  useEffect(() => {
    if (!printPending || !printableAttendance) return;
    setPrintPending(false);
    window.print();
  }, [printPending, printableAttendance]);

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
    const patientEvolutions = evolutions
      .filter((ev) => ev.pid === selectedPatient.id)
      .sort((a, b) => b.date.localeCompare(a.date));
    const assessment = assessments[selectedPatient.id];

    const saveNewPackage = async () => {
      setErrorNewPackage('');
      if (!Number.isSafeInteger(totalNewPackage) || totalNewPackage < 1 || totalNewPackage > 200) {
        setErrorNewPackage('Informe uma quantidade inteira de sessões entre 1 e 200.');
        return;
      }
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

    const demoCompletedForPrint = patientSessions
      .filter((s) => {
        if (s.status !== 'COMPLETED') return false;
        const localDate = extractLocalCivilDate(s.startsAt, s.timeZone);
        if (dataStartCertificate && localDate < dataStartCertificate) return false;
        if (dataEndCertificate && localDate > dataEndCertificate) return false;
        return true;
      })
      .map<ApiPatientAttendanceItem>((s) => ({
        sessionId: s.id,
        patientId: s.patientId,
        attendanceDate: extractLocalCivilDate(s.startsAt, s.timeZone),
        startsAt: s.startsAt,
        endsAt: s.endsAt,
        timeZone: s.timeZone,
        status: 'COMPLETED',
        professional: { id: s.professionalId, name: professional.name },
        packageId: s.packageId,
      }));

    const demoFilteredSessions = patientSessions.filter((s) => {
      const localDate = extractLocalCivilDate(s.startsAt, s.timeZone);
      if (sessionHistoryFrom && localDate < sessionHistoryFrom) return false;
      if (sessionHistoryTo && localDate > sessionHistoryTo) return false;
      if (sessionHistoryStatus && s.status !== sessionHistoryStatus) return false;
      return true;
    });

    const canPrintAttendance = modeCertificate
      && !loadingAttendance
      && !printingAttendance
      && !errorAttendance
      && (clinicalToken
        ? Boolean(historyAttendanceApi && historyAttendanceApi.totalCompleted > 0)
        : demoCompletedForPrint.length > 0);

    const handlePrintAttendance = async () => {
      if (!canPrintAttendance) return;
      setPrintError('');
      if (clinicalToken) {
        setPrintingAttendance(true);
        try {
          const full = await agendaApi.loadAllAttendanceHistory(clinicalToken, selectedPatient.id, {
            fromDate: dataStartCertificate || undefined,
            toDate: dataEndCertificate || undefined,
          });
          setPrintableAttendance({ items: full.items, issuedAt: new Date().toISOString() });
          setPrintPending(true);
        } catch {
          setPrintError('Não foi possível carregar todas as páginas de comparecimento para impressão.');
        } finally {
          setPrintingAttendance(false);
        }
      } else {
        setPrintableAttendance({ items: demoCompletedForPrint, issuedAt: new Date().toISOString() });
        setPrintPending(true);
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
                Responsável:{' '}
                {selectedPatient.responsible || 'não informado'}
              </p>
            </div>
            <div className="inline-actions">
              {isClinicManager(roleUser) && (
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
                ['historico_clinico', 'Histórico clínico'],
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
              {packagesPatient.length === 0 ? (
                <p>Nenhum pacote cadastrado.</p>
              ) : packagesPatient.map((pkg, index) => (
                <div key={pkg.id} style={{ marginTop: 14 }}>
                  <div className="balance-box">
                    <b>Pacote {index + 1} · {pkg.coverageType === 'HEALTH_PLAN' ? 'Convênio' : 'Particular'}</b>
                    <strong>{pkg.usedSessions} <small>de {pkg.totalSessions} sessões consumidas</small></strong>
                    <div className="bar"><i style={{ width: `${Math.min(100, (pkg.usedSessions / Math.max(1, pkg.totalSessions)) * 100)}%` }} /></div>
                    <small>{pkg.remainingSessions} sessões restantes{pkg.remainingSessions <= 0 ? ' · Esgotado' : ''}</small>
                  </div>
                  <div className="detail-row"><span>Atendimentos realizados (presença)</span><b>{pkg.completedSessionsCount}</b></div>
                  <div className="detail-row"><span>Faltas contabilizadas no convênio</span><b>{pkg.healthPlanBillableAbsencesCount}</b></div>
                  {pkg.consumptions.length > 0 && (
                    <div className="status-history-box" style={{ marginTop: 12, marginBottom: 0 }}>
                      <b>Registros que abateram deste pacote</b>
                      <div className="status-history-list">
                        {pkg.consumptions.map((consumption) => (
                          <div key={consumption.id} className="status-history-row">
                            <span>{formatHumanDate(extractLocalCivilDate(consumption.sessionStartsAt))} · {formatTimeInterval(consumption.sessionStartsAt, consumption.sessionEndsAt)}</span>
                            <small>{consumption.reason === 'COMPLETED_ATTENDANCE' ? 'Presença realizada' : 'Falta sem aviso (convênio)'}</small>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}

              <p className="form-note" style={{ marginTop: 12, marginBottom: 0 }}>
                Atendimentos realizados abatem 1 sessão. Em convênio, faltas sem aviso contam no
                pacote sem serem marcadas como presença; desmarcações prévias não contam.
              </p>
            </div>
          </div>
        )}

        {tab === 'historico' && (
          <>
            <div className="panel detail-section no-print" style={{ marginTop: 18 }}>
              <div className="section-title">
                <div>
                  <h3>Histórico de presença e atendimentos</h3>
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
                      onClick={() => {
                        setModeCertificate(true);
                        setPrintError('');
                      }}
                    >
                      Atestado (somente presenças)
                    </button>
                    <button
                      type="button"
                      className={!modeCertificate ? 'active' : ''}
                      onClick={() => {
                        setModeCertificate(false);
                        setPrintError('');
                      }}
                    >
                      Todos os registros
                    </button>
                  </div>
                  {modeCertificate && (
                    <Button disabled={!canPrintAttendance} onClick={handlePrintAttendance}>
                      {printingAttendance ? 'Carregando todas as páginas…' : '↓ Imprimir relatório'}
                    </Button>
                  )}
                </div>
              </div>

              {printError && <p className="error" role="alert">{printError}</p>}

              {modeCertificate ? (
                <>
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
                    <div className="inline-actions" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                      <label
                        htmlFor="filtro-data-atestado"
                        style={{ fontSize: 13, fontWeight: 600, color: '#2b4c5b' }}
                      >
                        A partir do dia:
                      </label>
                      <input
                        id="filtro-data-atestado"
                        type="date"
                        className="input"
                        style={{ width: 'auto', minWidth: 155, padding: '6px 10px' }}
                        value={dataStartCertificate}
                        onChange={(event) => {
                          setDataStartCertificate(event.target.value);
                          setPageAttendance(1);
                          setPrintError('');
                        }}
                      />
                      <label
                        htmlFor="filtro-data-fim-atestado"
                        style={{ fontSize: 13, fontWeight: 600, color: '#2b4c5b' }}
                      >
                        Até o dia:
                      </label>
                      <input
                        id="filtro-data-fim-atestado"
                        type="date"
                        className="input"
                        style={{ width: 'auto', minWidth: 155, padding: '6px 10px' }}
                        value={dataEndCertificate}
                        onChange={(event) => {
                          setDataEndCertificate(event.target.value);
                          setPageAttendance(1);
                          setPrintError('');
                        }}
                      />
                      {(dataStartCertificate || dataEndCertificate) && (
                        <Button
                          onClick={() => {
                            setDataStartCertificate('');
                            setDataEndCertificate('');
                            setPageAttendance(1);
                            setPrintError('');
                          }}
                        >
                          Limpar período
                        </Button>
                      )}
                    </div>
                    <small style={{ color: '#53717f' }}>
                      {dataStartCertificate || dataEndCertificate
                        ? 'A impressão inclui todas as páginas do período selecionado.'
                        : 'Você também pode clicar em "Atestado a partir deste dia" em qualquer presença abaixo.'}
                    </small>
                  </div>

                  {attendanceNotFound ? (
                    <div className="notice" role="status">
                      {roleUser === 'PARTNER'
                        ? 'Histórico indisponível para este acesso: fisioterapeutas parceiros visualizam o histórico de presença apenas de pacientes com pelo menos um atendimento próprio não cancelado.'
                        : 'Histórico de presença não encontrado para este paciente.'}{' '}
                      <Button
                        type="button"
                        onClick={() => setAttendanceRetry((value) => value + 1)}
                      >
                        Verificar novamente
                      </Button>
                    </div>
                  ) : errorAttendance ? (
                    <p className="error" role="alert">
                      {errorAttendance}{' '}
                      <Button type="button" onClick={() => setAttendanceRetry((value) => value + 1)}>
                        Tentar novamente
                      </Button>
                    </p>
                  ) : (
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
                                      Apto para emissão de relatório de comparecimentos
                                      {dataStartCertificate
                                        ? ` (a partir de ${formatHumanDate(dataStartCertificate)})`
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
                              {dataStartCertificate || dataEndCertificate
                                ? 'Nenhuma presença realizada no período selecionado.'
                                : 'Nenhuma presença realizada registrada para este paciente.'}
                            </div>
                          )
                        ) : demoCompletedForPrint.length > 0 ? (
                          demoCompletedForPrint.map((item) => {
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
                                    Apto para emissão de relatório de comparecimentos
                                    {dataStartCertificate
                                      ? ` (a partir de ${formatHumanDate(dataStartCertificate)})`
                                      : ''}
                                  </p>
                                  <div className="inline-actions" style={{ marginTop: 6, gap: 8 }}>
                                    <StatusPill status="COMPLETED" />
                                    <Button
                                      variant="link"
                                      onClick={() => {
                                        setDataStartCertificate(isStartDate ? '' : item.attendanceDate);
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
                            {dataStartCertificate || dataEndCertificate
                              ? 'Nenhuma presença realizada no período selecionado.'
                              : 'Nenhuma presença realizada registrada para este paciente.'}
                          </div>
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
                  )}
                </>
              ) : (
                <>
                  <div className="filterbar no-print">
                    <FormField label="De" htmlFor="hist-sessoes-de">
                      <input
                        id="hist-sessoes-de"
                        type="date"
                        value={sessionHistoryFrom}
                        onChange={(e) => {
                          setSessionHistoryFrom(e.target.value);
                          setSessionHistoryPage(1);
                        }}
                      />
                    </FormField>
                    <FormField label="Até" htmlFor="hist-sessoes-ate">
                      <input
                        id="hist-sessoes-ate"
                        type="date"
                        value={sessionHistoryTo}
                        onChange={(e) => {
                          setSessionHistoryTo(e.target.value);
                          setSessionHistoryPage(1);
                        }}
                      />
                    </FormField>
                    <FormField label="Status" htmlFor="hist-sessoes-status">
                      <select
                        id="hist-sessoes-status"
                        value={sessionHistoryStatus}
                        onChange={(e) => {
                          setSessionHistoryStatus(e.target.value as SessionStatus | '');
                          setSessionHistoryPage(1);
                        }}
                      >
                        <option value="">Todos os status</option>
                        <option value="CONFIRMED">Confirmado</option>
                        <option value="COMPLETED">Realizado</option>
                        <option value="MISSED">Faltou</option>
                        <option value="CANCELLED">Desmarcado</option>
                      </select>
                    </FormField>
                    {(sessionHistoryFrom || sessionHistoryTo || sessionHistoryStatus) && (
                      <Button
                        type="button"
                        onClick={() => {
                          setSessionHistoryFrom('');
                          setSessionHistoryTo('');
                          setSessionHistoryStatus('');
                          setSessionHistoryPage(1);
                        }}
                      >
                        Limpar filtros
                      </Button>
                    )}
                  </div>

                  {sessionHistoryNotFound ? (
                    <div className="notice" role="status">
                      {roleUser === 'PARTNER'
                        ? 'Histórico indisponível para este acesso: fisioterapeutas parceiros visualizam os atendimentos apenas de pacientes com pelo menos um atendimento próprio não cancelado.'
                        : 'Histórico de atendimentos não encontrado para este paciente.'}{' '}
                      <Button
                        type="button"
                        onClick={() => setSessionHistoryRetry((value) => value + 1)}
                      >
                        Verificar novamente
                      </Button>
                    </div>
                  ) : errorSessionHistory ? (
                    <p className="error" role="alert">
                      {errorSessionHistory}{' '}
                      <Button type="button" onClick={() => setSessionHistoryRetry((value) => value + 1)}>
                        Tentar novamente
                      </Button>
                    </p>
                  ) : clinicalToken ? (
                    <>
                      <div className="timeline">
                        {loadingSessionHistory ? (
                          <div className="empty">Carregando histórico completo de atendimentos...</div>
                        ) : sessionHistoryApi && sessionHistoryApi.items.length > 0 ? (
                          sessionHistoryApi.items.map((item) => (
                            <div key={item.sessionId} className="timeline-item">
                              <div className="timeline-date">
                                {formatHumanDate(item.sessionDate)}
                                <br />
                                {formatTimeInterval(item.startsAt, item.endsAt, item.timeZone)}
                              </div>
                              <div className="timeline-main">
                                <b>Atendimento · {item.professional.name}</b>
                                <p>
                                  Local:{' '}
                                  {item.serviceLocation === 'CLINIC'
                                    ? 'Clínica'
                                    : item.serviceLocation === 'HOME'
                                      ? 'Domicílio'
                                      : 'Não informado'}
                                  {item.consumptionReason
                                    ? ` · Abateu 1 sessão (${
                                        item.consumptionReason === 'COMPLETED_ATTENDANCE'
                                          ? 'presença'
                                          : 'falta convênio'
                                      })`
                                    : item.status === 'CANCELLED'
                                      ? ' · Desmarcação prévia (não abateu pacote)'
                                      : ''}
                                </p>
                                <StatusPill status={item.status} />
                              </div>
                            </div>
                          ))
                        ) : (
                          <div className="empty">Nenhum atendimento encontrado com os filtros selecionados.</div>
                        )}
                      </div>
                      {sessionHistoryApi && (
                        <div
                          className="section-title"
                          style={{ marginTop: 14, marginBottom: 0, paddingTop: 12, borderTop: '1px solid #edf2f4' }}
                        >
                          <small style={{ color: '#8297a1' }}>
                            Total de atendimentos: <b>{sessionHistoryApi.totalSessions}</b> · Página{' '}
                            {sessionHistoryApi.page}
                          </small>
                          <div className="inline-actions">
                            <Button
                              disabled={sessionHistoryPage <= 1 || loadingSessionHistory}
                              onClick={() => setSessionHistoryPage((p) => Math.max(1, p - 1))}
                            >
                              ← Página anterior
                            </Button>
                            <Button
                              disabled={!sessionHistoryApi.hasMore || loadingSessionHistory}
                              onClick={() => setSessionHistoryPage((p) => p + 1)}
                            >
                              Próxima página →
                            </Button>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="timeline">
                      {demoFilteredSessions.length > 0 ? (
                        demoFilteredSessions.map((s) => {
                          const localDate = extractLocalCivilDate(s.startsAt, s.timeZone);
                          const consumptionLinked = packagesPatient.flatMap((pkg) => pkg.consumptions).find(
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
                                <b>Atendimento</b>
                                <p>
                                  Local:{' '}
                                  {s.serviceLocation === 'CLINIC'
                                    ? 'Clínica'
                                    : s.serviceLocation === 'HOME'
                                      ? 'Domicílio'
                                      : 'Não informado'}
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
                        <div className="empty">Nenhum atendimento encontrado com os filtros selecionados.</div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            {printableAttendance && (
              <AttendancePrintReport
                patientName={selectedPatient.name}
                birthDate={selectedPatient.birth}
                fromDate={dataStartCertificate || undefined}
                toDate={dataEndCertificate || undefined}
                items={printableAttendance.items}
                issuedAt={printableAttendance.issuedAt}
              />
            )}
          </>
        )}

        {clinicalToken && (tab === 'avaliacao' || tab === 'evolucoes' || tab === 'historico_clinico') && (
          <ConnectedMedicalRecord key={selectedPatient.id} token={clinicalToken} patientId={selectedPatient.id} tab={tab} drafts={clinicalDrafts} birthDate={selectedPatient.birth} professional={professional} initialSessionId={initialEvolutionSessionId} />
        )}
        {!clinicalToken && (tab === 'avaliacao' || tab === 'evolucoes' || tab === 'historico_clinico') && (
          <DemoMedicalRecord key={`${selectedPatient.id}-${professional.id}`} patientId={selectedPatient.id} tab={tab} drafts={clinicalDrafts} sessions={sessions} birthDate={selectedPatient.birth} initialSessionId={initialEvolutionSessionId}
            professional={professional} assessment={assessment} evolutions={patientEvolutions}
            onSaveAssessment={onSaveAssessment} onSaveEvolution={onSaveEvolution} />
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
        action={isClinicManager(roleUser) ? (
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
              const countPackages = packages.filter((pkg) => pkg.patientId === p.id).length;
              return (
                <div key={p.id} className="list-row">
                  <div className="avatar">{getInitials(p.name)}</div>
                  <div className="grow">
                    <b>{p.name}</b>
                    <p>
                      {p.responsible || 'Sem responsável informado'} · {countPackages} {countPackages === 1 ? 'pacote' : 'pacotes'}
                    </p>
                  </div>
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
