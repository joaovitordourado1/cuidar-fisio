'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  SessionFormData,
  ApiSession,
  ApiSessionPackageChange,
  AuthProfessional,
  PatientCatalogItem,
  ProfessionalCatalogItem,
  PackageCoverageType,
  ApiPackage,
  Role,
  SeriesEditScope,
  SessionStatus,
} from '../types/agenda';
import { saveAppointmentToApi } from '../lib/save-appointment';
import { saveLocalAppointment, changeLocalStatus, updateLocalPackageConsumption } from '../demo/local-agenda';
import { agendaApi, clinicalApi, expireSession, onSessionExpired } from '../lib/api';
import type { ClinicalDraftStore } from '../lib/clinical-drafts';
import {
  DEFAULT_TIME_ZONE,
  extractLocalCivilDate,
  generateLocalId,
  getMonday,
  toIsoDate,
} from '../lib/date-time';
import { AppShell, SectionNavigation } from './layout/AppShell';
import { AgendaView } from './agenda/AgendaView';
import { AuthModal } from './access/AuthModal';
import { LoginScreen } from './access/LoginScreen';
import { getJwtRemainingMs } from '../lib/jwt';
import { getManageableRoles, isClinicManager } from '../lib/roles';
import {
  readSectionFromUrl,
  resolvePermittedSection,
  writeSectionToUrl,
} from '../lib/section-url';
import { PatientsWorkspace } from './workspaces/PatientsWorkspace';
import type { ClinicalPatient } from '../types/clinical';
import { MedicalRecordsWorkspace } from './workspaces/MedicalRecordsWorkspace';
import { FinanceWorkspace } from './workspaces/FinanceWorkspace';
import { ConnectedFinanceWorkspace } from './workspaces/ConnectedFinanceWorkspace';
import { ReportsWorkspace } from './workspaces/ReportsWorkspace';
import { SettingsWorkspace } from './workspaces/SettingsWorkspace';
import { UsersWorkspace } from './workspaces/UsersWorkspace';
import type { ManagedUserApi } from '../types/agenda';
import type { DemoPatient, DemoAssessment, DemoEvolution } from '../types/demo';
import {
  DEMO_ADMIN,
  DEMO_USER,
  DEMO_PARTNER,
  INITIAL_PROFESSIONALS,
  INITIAL_SESSIONS,
  INITIAL_PACKAGES,
  INITIAL_ENTRIES,
  INITIAL_DEMO_PATIENTS,
} from '../demo/data';

function patientFromApi(p: ClinicalPatient): DemoPatient {
  return { id: p.id, name: p.name, birth: p.birthDate ?? '', cpf: p.cpf ?? '',
    phone: p.phone ?? '', responsible: p.guardian ?? '', address: p.address ?? '',
    plan: 'Particular', used: 0, total: 0, paid: false };
}

function initialSelectedDate() {
  const now = new Date();
  return toIsoDate(now.getDay() === 0 || now.getDay() === 6 ? getMonday(now) : now);
}

export function CuidarApp() {
  const [showLogin, setShowLogin] = useState(true);
  const [restoringSession, setRestoringSession] = useState(true);
  const [recordInitial, setRecordInitial] = useState<string | null>(null);
  const [recordInitialTab, setRecordInitialTab] = useState<'visao' | 'historico' | 'avaliacao' | 'evolucoes' | 'historico_clinico'>('avaliacao');
  const [initialEvolutionSessionId, setInitialEvolutionSessionId] = useState<string | null>(null);
  const [sectionActive, setSectionActive] = useState<SectionNavigation>('Agenda');
  const [menuSidebarOpen, setMenuSidebarOpen] = useState(false);
  const [modalAuthOpen, setModalAuthOpen] = useState(false);
  const [messageNotice, setMessageNotice] = useState<string | null>(null);
  const [refreshWarning, setRefreshWarning] = useState<string | null>(null);

  const [token, setToken] = useState<string | null>(null);
  const activeToken = useRef<string | null>(null);
  const loginGeneration = useRef(0);
  const clinicalDrafts = useRef<ClinicalDraftStore>(new Map());
  const [sessionDeadline, setSessionDeadline] = useState<number | null>(null);
  const [sessionLocked, setSessionLocked] = useState(false);
  const [apiOnline, setApiOnline] = useState(false);
  const [loadingAgenda, setLoadingAgenda] = useState(false);
  const [userCurrent, setUserCurrent] = useState<AuthProfessional>(DEMO_ADMIN);

  const [dataSelected, setDataSelected] = useState<string>(initialSelectedDate);
  const [professionalFilter, setFilterProfessional] = useState<string>('');
  const selectedDateRef = useRef(dataSelected);
  const professionalFilterRef = useRef(professionalFilter);
  const agendaRequest = useRef(0);

  const [sessions, setSessions] = useState<ApiSession[]>(INITIAL_SESSIONS);
  const [packages, setPackages] = useState<ApiPackage[]>(INITIAL_PACKAGES);
  const [localPackageHistory, setLocalPackageHistory] = useState<ApiSessionPackageChange[]>([]);
  const [patients, setPatients] = useState<DemoPatient[]>(INITIAL_DEMO_PATIENTS);
  const [patientsFromApi, setPatientsFromApi] = useState<PatientCatalogItem[]>([]);
  const [professionals, setProfessionals] =
    useState<ProfessionalCatalogItem[]>(INITIAL_PROFESSIONALS);
  const [assessments, setAssessments] = useState<Record<string, DemoAssessment>>({});
  const [evolutions, setEvolutions] = useState<DemoEvolution[]>([]);
  const [demoUsers, setDemoUsers] = useState<ManagedUserApi[]>([
    {
      id: 'demo-acc-admin',
      professionalId: DEMO_ADMIN.id,
      clinicId: null,
      clinicName: null,
      name: DEMO_ADMIN.name,
      username: DEMO_ADMIN.username || 'admin',
      email: 'admin@example.test',
      role: 'ADMIN',
      active: true,
    },
    {
      id: 'demo-acc-user',
      professionalId: DEMO_USER.id,
      clinicId: DEMO_USER.id,
      clinicName: DEMO_USER.name,
      name: DEMO_USER.name,
      username: DEMO_USER.username || 'paula',
      email: 'paula@example.test',
      role: 'USER',
      active: true,
    },
    {
      id: 'demo-acc-partner',
      professionalId: DEMO_PARTNER.id,
      clinicId: DEMO_USER.id,
      clinicName: DEMO_USER.name,
      name: DEMO_PARTNER.name,
      username: DEMO_PARTNER.username || 'parceira',
      email: 'parceira@example.test',
      role: 'PARTNER',
      active: true,
    },
  ]);

  useEffect(() => onSessionExpired((expiredToken) => {
    if (activeToken.current !== expiredToken) return;
    setSessionLocked(true);
    setModalAuthOpen(false);
    setMessageNotice(null);
  }), []);

  useEffect(() => {
    if (!token || sessionDeadline === null || sessionLocked) return;
    const checkExpiration = () => {
      if (Date.now() >= sessionDeadline) expireSession(token);
    };
    const timer = window.setTimeout(checkExpiration, Math.max(0, sessionDeadline - Date.now()));
    document.addEventListener('visibilitychange', checkExpiration);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', checkExpiration);
    };
  }, [token, sessionDeadline, sessionLocked]);

  const showToast = useCallback((message: string) => {
    setMessageNotice(message);
  }, []);

  useEffect(() => {
    if (!messageNotice) return;
    const timer = window.setTimeout(() => setMessageNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [messageNotice]);

  useEffect(() => {
    if (showLogin || restoringSession) return;
    writeSectionToUrl(sectionActive);
  }, [sectionActive, showLogin, restoringSession]);

  const fetchWeekFromApi = useCallback(
    async (tokenActive: string, weekDate: string, professionalFilter: string) => {
      const request = ++agendaRequest.current;
      setLoadingAgenda(true);
      try {
        const response = await agendaApi.listSessionsByWeek(
          tokenActive,
          weekDate,
          DEFAULT_TIME_ZONE,
          professionalFilter || undefined,
        );
        if (request === agendaRequest.current && activeToken.current === tokenActive) {
          setSessions(response.items);
          return true;
        }
        return false;
      } catch (error) {
        if (request === agendaRequest.current && activeToken.current === tokenActive) throw error;
        return false;
      } finally {
        if (request === agendaRequest.current && activeToken.current === tokenActive) setLoadingAgenda(false);
      }
    },
    [],
  );

  const applyAuthenticatedSession = useCallback(
    async (
      loginRes: Awaited<ReturnType<typeof agendaApi.login>>,
      generation: number,
      loginStartedAt: number,
      options: { silent?: boolean } = {},
    ) => {
      const sameAccount = apiOnline && loginRes.professional.id === userCurrent.id;
      const appliedFilter =
        sameAccount && isClinicManager(loginRes.professional.role) ? professionalFilter : '';
      const appliedDate = sameAccount ? dataSelected : initialSelectedDate();
      let patientsResponse, professionalsResponse, packagesResponse, weekResponse;
      try {
        if (generation !== loginGeneration.current) throw new Error('Solicitação de acesso substituída.');
        [patientsResponse, professionalsResponse, packagesResponse, weekResponse] = loginRes.professional.role === 'ADMIN'
          ? [{ items: [] }, { items: [] }, { items: [] }, { items: [] }]
          : await Promise.all([
          agendaApi.listPatients(loginRes.accessToken),
          agendaApi.listProfessionals(loginRes.accessToken),
          agendaApi.listPackages(loginRes.accessToken),
          agendaApi.listSessionsByWeek(loginRes.accessToken, appliedDate, DEFAULT_TIME_ZONE, appliedFilter || undefined),
        ]);
        if (generation !== loginGeneration.current) throw new Error('Solicitação de acesso substituída.');
      } catch (error) {
        if (!options.silent) {
          await agendaApi.logout(loginRes.accessToken).catch(() => undefined);
        }
        throw error;
      }
      const previousToken = activeToken.current;
      activeToken.current = loginRes.accessToken;
      if (previousToken && previousToken !== loginRes.accessToken) expireSession(previousToken);
      const selectedFilter =
        sameAccount && isClinicManager(loginRes.professional.role) ? professionalFilterRef.current : '';
      const selectedDate = sameAccount ? selectedDateRef.current : appliedDate;
      const needsWeekRefresh = selectedFilter !== appliedFilter || selectedDate !== appliedDate;
      agendaRequest.current++;
      setLoadingAgenda(false);
      professionalFilterRef.current = selectedFilter;
      selectedDateRef.current = selectedDate;
      setFilterProfessional(selectedFilter);
      if (
        loginRes.professional.role === 'PARTNER' &&
        (sectionActive === 'Financeiro' || sectionActive === 'Usuários')
      ) {
        setSectionActive('Agenda');
      }
      if (!sameAccount) {
        clinicalDrafts.current = new Map();
        setRefreshWarning(null);
        setDataSelected(appliedDate);
        setLoadingAgenda(false);
        setMenuSidebarOpen(false);
        if (options.silent) {
          const permitted = resolvePermittedSection(
            readSectionFromUrl(),
            loginRes.professional.role,
          );
          setSectionActive(permitted);
          writeSectionToUrl(permitted);
        } else {
          const initialSection = loginRes.professional.role === 'ADMIN' ? 'Usuários' : 'Agenda';
          setSectionActive(initialSection);
          writeSectionToUrl(initialSection);
        }
        setRecordInitial(null);
        setAssessments({});
        setEvolutions([]);
      }
      const remainingMs = getJwtRemainingMs(loginRes.accessToken, loginRes.expiresIn);
      setPatientsFromApi(patientsResponse.items);
      setPackages(packagesResponse.items);
      setToken(loginRes.accessToken);
      setSessionDeadline(Math.min(loginStartedAt + loginRes.expiresIn * 1000, Date.now() + remainingMs));
      setSessionLocked(false);
      setUserCurrent(loginRes.professional);
      setApiOnline(true);
      setPatients(patientsResponse.items.map((p) => patientFromApi({
        ...p, birthDate: null, cpf: null, phone: null, address: null, guardian: p.guardian ?? null,
      })));
      setSessions(needsWeekRefresh ? [] : weekResponse.items);
      if (!needsWeekRefresh) setRefreshWarning(null);
      setProfessionals(professionalsResponse.items);
      setShowLogin(false);
      if (!options.silent) {
        showToast(`Conectada como ${loginRes.professional.name}.`);
      }
      if (needsWeekRefresh && loginRes.professional.role !== 'ADMIN') {
        void fetchWeekFromApi(loginRes.accessToken, selectedDate, selectedFilter).catch(() => {
          if (activeToken.current === loginRes.accessToken) showToast('Não foi possível consultar a semana.');
        });
      }
    },
    [apiOnline, userCurrent.id, professionalFilter, dataSelected, sectionActive, showToast, fetchWeekFromApi],
  );

  const loginToApi = useCallback(
    async (username: string, password: string) => {
      const generation = ++loginGeneration.current;
      const loginStartedAt = Date.now();
      const loginRes = await agendaApi.login(username, password);
      await applyAuthenticatedSession(loginRes, generation, loginStartedAt);
    },
    [applyAuthenticatedSession],
  );

  const initialRestoreStarted = useRef(false);
  useEffect(() => {
    if (initialRestoreStarted.current) return;
    initialRestoreStarted.current = true;
    const generation = ++loginGeneration.current;
    const startedAt = Date.now();
    agendaApi
      .restoreSession()
      .then((sessionRes) =>
        applyAuthenticatedSession(sessionRes, generation, startedAt, { silent: true }),
      )
      .catch(() => undefined)
      .finally(() => {
        setRestoringSession(false);
      });
  }, [applyAuthenticatedSession]);

  const changeDataSelected = async (nextDate: string) => {
    selectedDateRef.current = nextDate;
    setDataSelected(nextDate);
    if (token && apiOnline) {
      await fetchWeekFromApi(
        token,
        nextDate,
        userCurrent.role === 'PARTNER' ? '' : professionalFilter,
      ).catch(() => {
        if (activeToken.current === token) showToast('Não foi possível consultar a semana.');
      });
    }
  };

  const changeFilterProfessional = async (professionalId: string) => {
    professionalFilterRef.current = professionalId;
    setFilterProfessional(professionalId);
    if (token && apiOnline) {
      await fetchWeekFromApi(token, dataSelected, professionalId).catch(() => {
        if (activeToken.current === token) showToast('Falha ao filtrar agenda por profissional.');
      });
    }
  };

  const localAgendaState = { sessions, userCurrent, setSessions, setDataSelected, showToast };

  const createOrReschedule = async (data: SessionFormData) => {
    if (!token || !apiOnline) return saveLocalAppointment(data, localAgendaState);

    const { session, message } = await saveAppointmentToApi(token, data);
    const appointmentDate = extractLocalCivilDate(session.startsAt, session.timeZone);
    selectedDateRef.current = appointmentDate;
    setDataSelected(appointmentDate);
    try {
      const updated = await fetchWeekFromApi(token, appointmentDate, userCurrent.role === 'PARTNER' ? '' : professionalFilter);
      if (activeToken.current !== token) return;
      if (!updated) throw new Error('Atualização substituída.');
      showToast(message);
    } catch {
      if (activeToken.current === token) setRefreshWarning(`${message} Não foi possível atualizar os dados exibidos. Tente atualizar novamente.`);
    }
  };

  const handleUpdateStatus = async (
    sessionId: string,
    nextStatus: SessionStatus,
    scope: SeriesEditScope = 'SINGLE',
    correction = false,
    reason?: string,
  ) => {
    if (token && apiOnline) {
      const response = await agendaApi.updateStatusSession(
        token,
        sessionId,
        nextStatus,
        scope,
        correction,
        reason,
      );
      const count = response.updatedItems?.length || 1;
      const message = correction
        ? 'Status corrigido e saldo do pacote atualizado.'
        : count > 1
          ? `${count} ocorrências da série atualizadas.`
          : 'Status atualizado.';
      try {
        const [updated, refreshedPackages] = await Promise.all([
          fetchWeekFromApi(token, dataSelected, userCurrent.role === 'PARTNER' ? '' : professionalFilter),
          agendaApi.listPackages(token),
        ]);
        if (activeToken.current !== token) return;
        setPackages(refreshedPackages.items);
        if (!updated) throw new Error('Atualização substituída.');
        showToast(message);
      } catch {
        if (activeToken.current === token) setRefreshWarning(`${message} Não foi possível atualizar os dados exibidos. Tente atualizar novamente.`);
      }
      return;
    }

    const target = sessions.find((item) => item.id === sessionId);
    const updatedPackages = target && target.status !== nextStatus
      ? updateLocalPackageConsumption(packages, target, nextStatus, target.packageId, userCurrent) : packages;
    changeLocalStatus(sessionId, nextStatus, scope, localAgendaState, correction);
    setPackages(updatedPackages);
  };

  const reassignPackage = async (sessionId: string, packageId: string | null, reason: string) => {
    if (token && apiOnline) {
      await agendaApi.reassignSessionPackage(token, sessionId, packageId, reason);
      try {
        const [updated, refreshed] = await Promise.all([
          fetchWeekFromApi(token, dataSelected, userCurrent.role === 'PARTNER' ? '' : professionalFilter),
          agendaApi.listPackages(token),
        ]);
        if (activeToken.current !== token) return;
        setPackages(refreshed.items);
        if (!updated) throw new Error('Atualização substituída.');
        showToast('Pacote atualizado.');
      } catch {
        if (activeToken.current === token) setRefreshWarning('Pacote atualizado. Não foi possível atualizar os dados exibidos. Tente atualizar novamente.');
      }
      return;
    }
    const target = sessions.find((item) => item.id === sessionId);
    if (!target) throw new Error('Atendimento não encontrado.');
    if (userCurrent.role === 'PARTNER' && target.professionalId !== userCurrent.id) throw new Error('Acesso negado.');
    if (target.status !== 'CONFIRMED' && !isClinicManager(userCurrent.role)) throw new Error('Apenas a administradora pode corrigir atendimentos encerrados.');
    if (target.status !== 'CONFIRMED' && !reason.trim()) throw new Error('Informe a justificativa da correção.');
    if (target.packageId === packageId) return;
    const updated = updateLocalPackageConsumption(packages, target, target.status, packageId, userCurrent);
    setPackages(updated);
    setSessions((previous) => previous.map((item) => item.id === sessionId ? { ...item, packageId } : item));
    setLocalPackageHistory((previous) => [...previous, { id: generateLocalId(), sessionId, previousPackageId: target.packageId,
      newPackageId: packageId, reason: reason.trim() || null, changedAt: new Date().toISOString(), changedBy: userCurrent }]);
    showToast('Pacote atualizado.');
  };

  const cancelSession = async (
    sessionId: string,
    scope: SeriesEditScope = 'SINGLE',
  ) => {
    await handleUpdateStatus(sessionId, 'CANCELLED', scope);
  };

  const toggleRoleDemo = (role: Role) => {
    const nextUser =
      role === 'ADMIN' ? DEMO_ADMIN : role === 'USER' ? DEMO_USER : DEMO_PARTNER;
    setUserCurrent(nextUser);
    if (role === 'ADMIN') setSectionActive('Usuários');
    if (role === 'PARTNER') {
      professionalFilterRef.current = '';
      setFilterProfessional('');
      if (sectionActive === 'Financeiro' || sectionActive === 'Usuários') {
        setSectionActive('Agenda');
      }
    }
    showToast(`Perfil alterado para ${nextUser.name}.`);
  };

  const resetDemo = () => {
    loginGeneration.current++;
    agendaRequest.current++;
    clinicalDrafts.current = new Map();
    setRefreshWarning(null);
    const previousToken = activeToken.current;
    activeToken.current = null;
    if (previousToken) expireSession(previousToken);
    setToken(null);
    setSessionDeadline(null);
    setSessionLocked(false);
    setApiOnline(false);
    setUserCurrent(DEMO_USER);
    setPatients(INITIAL_DEMO_PATIENTS);
    setPatientsFromApi([]);
    setSessions(INITIAL_SESSIONS);
    setPackages(INITIAL_PACKAGES);
    setLocalPackageHistory([]);
    setProfessionals(INITIAL_PROFESSIONALS);
    setAssessments({});
    setEvolutions([]);
    setRecordInitial(null);
    setFilterProfessional('');
    professionalFilterRef.current = '';
    selectedDateRef.current = initialSelectedDate();
    setDataSelected(selectedDateRef.current);
    setLoadingAgenda(false);
    setMenuSidebarOpen(false);
    setSectionActive('Agenda');
    writeSectionToUrl('Agenda');
  };

  const reloadData = async () => {
    if (!token || !apiOnline) {
      resetDemo();
      showToast('Dados de demonstração restaurados.');
      return;
    }
    const request = ++agendaRequest.current;
    setLoadingAgenda(true);
    try {
      const [patientList, professionalList, packageList, week] = await Promise.all([
        agendaApi.listPatients(token),
        agendaApi.listProfessionals(token),
        agendaApi.listPackages(token),
        agendaApi.listSessionsByWeek(token, dataSelected, DEFAULT_TIME_ZONE,
          userCurrent.role === 'PARTNER' ? undefined : professionalFilter || undefined),
      ]);
      setPatientsFromApi(patientList.items);
      setPatients(patientList.items.map((p) => patientFromApi({
        ...p, birthDate: null, cpf: null, phone: null, address: null, guardian: p.guardian ?? null,
      })));
      setProfessionals(professionalList.items);
      setPackages(packageList.items);
      if (request === agendaRequest.current) setSessions(week.items);
      if (request === agendaRequest.current) setRefreshWarning(null);
      showToast('Dados atualizados.');
    } catch {
      if (activeToken.current === token) showToast('Não foi possível atualizar os dados.');
    } finally {
      if (request === agendaRequest.current && activeToken.current === token) setLoadingAgenda(false);
    }
  };

  const catalogPatients: PatientCatalogItem[] = patients.map((p) => ({
    id: p.id,
    name: p.name,
  }));

  const loadWeeklySummary = useCallback((weekDate: string, professionalId?: string) => {
    if (!token) return Promise.reject(new Error('Sessão indisponível.'));
    return agendaApi.getSummaryWeekly(token, weekDate, DEFAULT_TIME_ZONE, professionalId);
  }, [token]);
  const loadMonthlySummary = useCallback((month: string, professionalId?: string) => {
    if (!token) return Promise.reject(new Error('Sessão indisponível.'));
    return agendaApi.getSummaryMonthly(token, month, DEFAULT_TIME_ZONE, professionalId);
  }, [token]);

  if (showLogin) {
    if (restoringSession) {
      return (
        <main className="login-page login-screen">
          <section className="panel login-card login-panel" style={{ textAlign: 'center' }}>
            <div className="brand login-brand">
              <span className="brandmark">✳</span>
              <span>
                <b>
                  cuidar<span className="branddot">.</span>
                </b>
                <small>GESTÃO EM FISIOTERAPIA</small>
              </span>
            </div>
            <p role="status" style={{ margin: '12px 0 0' }}>
              Verificando sessão ativa…
            </p>
          </section>
        </main>
      );
    }
    return <LoginScreen onLogin={loginToApi} onDemo={() => { if (process.env.NODE_ENV !== 'production') { resetDemo(); setShowLogin(false); } }} />;
  }

  return (
    <>
      {sessionLocked && (
        <LoginScreen expired onLogin={loginToApi} onDemo={() => undefined} onExit={() => { resetDemo(); setShowLogin(true); }} />
      )}
      <div hidden={sessionLocked} inert={sessionLocked}>
      <AppShell
        key={apiOnline ? userCurrent.id : 'demonstracao'}
        sectionActive={sectionActive}
        onSelectSection={(section) => {
          setRecordInitial(null);
          setSectionActive(section);
        }}
        nameUser={userCurrent.name}
        roleUser={userCurrent.role}
        demoMode={!apiOnline}
        professionals={apiOnline ? professionals : INITIAL_PROFESSIONALS}
        professionalFilter={professionalFilter}
        onChangeProfessionalFilter={changeFilterProfessional}
        menuSidebarOpen={menuSidebarOpen}
        onToggleMenuSidebar={() => setMenuSidebarOpen((open) => !open)}
        onCloseMenuSidebar={() => setMenuSidebarOpen(false)}
        onLogout={() => {
          void (async () => {
            if (token) await agendaApi.logout(token).catch(() => undefined);
            resetDemo();
            setShowLogin(true);
          })();
        }}
        onResetDemo={() => { void reloadData(); }}
      >
        {refreshWarning && (
          <div className="notice" role="status">
            <p>{refreshWarning}</p>
            <button type="button" className="btn" onClick={() => { void reloadData(); }}>Atualizar dados</button>
          </div>
        )}
        {sectionActive === 'Agenda' && (
          <AgendaView
            key={apiOnline ? userCurrent.id : 'demonstracao'}
            sessions={sessions}
            patients={apiOnline ? patientsFromApi : catalogPatients}
            professionals={apiOnline ? professionals : INITIAL_PROFESSIONALS}
            packages={packages}
            idUserCurrent={userCurrent.id}
            roleUserCurrent={userCurrent.role}
            dataSelected={dataSelected}
            professionalFilter={professionalFilter}
            loading={loadingAgenda}
            onChangeData={changeDataSelected}
            onChangeFilterProfessional={changeFilterProfessional}
            onCreateOrReschedule={createOrReschedule}
            onUpdateStatus={handleUpdateStatus}
            onReassignPackage={reassignPackage}
            onLoadPackageHistory={async (sessionId) => token && apiOnline
              ? (await agendaApi.listSessionPackageHistory(token, sessionId)).items
              : localPackageHistory.filter((item) => item.sessionId === sessionId)}
            onCancelSession={cancelSession}
            onLoadHistoryStatus={async (sessionId) => {
              if (token && apiOnline) {
                const response = await agendaApi.listHistoryStatusSession(token, sessionId);
                return response.items;
              }
              return [];
            }}
            onOpenEvolution={(patientId, sessionId) => {
              setRecordInitial(patientId);
              setRecordInitialTab('evolucoes');
              setInitialEvolutionSessionId(sessionId);
              setSectionActive('Pacientes');
            }}
          />
        )}

        {sectionActive === 'Pacientes' && (
          <PatientsWorkspace
            key={`${apiOnline ? userCurrent.id : 'demonstracao'}-${recordInitial ?? 'list'}-${recordInitialTab}-${initialEvolutionSessionId ?? ''}`}
            clinicalDrafts={clinicalDrafts.current}
            clinicalToken={apiOnline ? token : null}
            recordInitial={recordInitial}
            recordInitialTab={recordInitialTab}
            initialEvolutionSessionId={initialEvolutionSessionId}
            patients={patients}
            sessions={sessions}
            packages={packages}
            assessments={assessments}
            evolutions={evolutions}
            roleUser={userCurrent.role}
            professional={userCurrent}
            onSavePatient={async (patient, idExistente) => {
              const saved = token && apiOnline ? patientFromApi(await clinicalApi.savePatient(token, {
                name: patient.name, birthDate: patient.birth, cpf: patient.cpf, phone: patient.phone,
                address: patient.address, guardian: patient.responsible.trim() || null,
              }, idExistente)) : patient;
              setPatients((previous) => previous.some((p) => p.id === saved.id)
                ? previous.map((p) => (p.id === saved.id ? saved : p))
                : [...previous, saved]);
              if (apiOnline) {
                setPatientsFromApi((previous) => [
                  ...previous.filter((p) => p.id !== saved.id), { id: saved.id, name: saved.name, guardian: saved.responsible || null },
                ]);
              }
              showToast(apiOnline ? 'Paciente salvo.' : 'Paciente salvo no modo demonstração.');
            }}
            onCreatePackage={async (dataPackage) => {
              if (!Number.isSafeInteger(dataPackage.totalSessions) || dataPackage.totalSessions < 1 || dataPackage.totalSessions > 200) {
                throw new Error('Informe uma quantidade inteira de sessões entre 1 e 200.');
              }
              if (token && apiOnline) {
                const newPackage = await agendaApi.createPackage(token, dataPackage);
                setPackages((previous) => [newPackage, ...previous]);
                showToast('Pacote de sessões criado.');
                return;
              }
              const newLocal: ApiPackage = {
                id: generateLocalId(),
                patientId: dataPackage.patientId,
                coverageType: dataPackage.coverageType,
                totalSessions: dataPackage.totalSessions,
                usedSessions: 0,
                remainingSessions: dataPackage.totalSessions,
                completedSessionsCount: 0,
                healthPlanBillableAbsencesCount: 0,
                consumptions: [],
              };
              setPackages((previous) => [newLocal, ...previous]);
              showToast('Pacote criado em modo demonstração.');
            }}
            onLoadHistoryAttendance={async (patientId, pageNumber, fromDate, toDate) => {
              if (token && apiOnline) {
                return agendaApi.listHistoryAttendancePatient(
                  token,
                  patientId,
                  pageNumber,
                  10,
                  fromDate,
                  toDate,
                );
              }
              return null;
            }}
            onSaveAssessment={(patientId, assessment) => {
              setAssessments((previous) => ({ ...previous, [patientId]: assessment }));
              showToast('Avaliação registrada.');
            }}
            onSaveEvolution={(evolution) => {
              setEvolutions((previous) => [...previous, evolution]);
              showToast('Evolução registrada.');
            }}
          />
        )}

        {sectionActive === 'Prontuários' && (
          <MedicalRecordsWorkspace
            patients={patients}
            evolutions={apiOnline ? [] : evolutions}
            sessions={sessions}
            professional={userCurrent}
            token={apiOnline ? token : null}
            connected={apiOnline}
            onOpenPatient={(id) => {
              setRecordInitial(id);
              setRecordInitialTab('avaliacao');
              setInitialEvolutionSessionId(null);
              setSectionActive('Pacientes');
            }}
            onOpenEvolution={(patientId, sessionId) => {
              setRecordInitial(patientId);
              setRecordInitialTab('evolucoes');
              setInitialEvolutionSessionId(sessionId);
              setSectionActive('Pacientes');
            }}
          />
        )}

        {sectionActive === 'Financeiro' && isClinicManager(userCurrent.role) && (
          apiOnline && token ? (
            <ConnectedFinanceWorkspace
              token={token}
              patients={patients}
              professionals={professionals}
              packages={packages}
            />
          ) : <FinanceWorkspace ledger={INITIAL_ENTRIES} patients={patients} />
        )}

        {sectionActive === 'Usuários' && isClinicManager(userCurrent.role) && (
          <UsersWorkspace
            currentUserId={userCurrent.id}
            userRole={userCurrent.role}
            apiOnline={apiOnline}
            onLoadUsers={async () => {
              if (token && apiOnline) {
                return agendaApi.listUsers(token);
              }
              const manageable = getManageableRoles(userCurrent.role);
              return {
                items: demoUsers.filter(
                  (u) =>
                    manageable.includes(u.role) &&
                    (userCurrent.role !== 'USER' || u.clinicId === userCurrent.id),
                ),
                allowedRolesToCreate: manageable,
              };
            }}
            onCreateUser={async (payload) => {
              if (token && apiOnline) {
                const created = await agendaApi.createUser(token, payload);
                if (userCurrent.role !== 'ADMIN') agendaApi
                  .listProfessionals(token)
                  .then((res) => setProfessionals(res.items))
                  .catch(() => undefined);
                showToast(`Usuário @${created.username} criado com sucesso.`);
                return created;
              }
              const newProfessionalId = generateLocalId();
              const resolvedClinicId =
                payload.role === 'USER'
                  ? newProfessionalId
                  : payload.role === 'PARTNER'
                    ? userCurrent.role === 'USER'
                      ? userCurrent.id
                      : payload.clinicId || null
                    : null;
              const clinicOwner = demoUsers.find((u) => u.professionalId === resolvedClinicId);
              const newLocalUser: ManagedUserApi = {
                id: generateLocalId(),
                professionalId: newProfessionalId,
                clinicId: resolvedClinicId,
                clinicName:
                  payload.role === 'USER'
                    ? payload.name.trim()
                    : clinicOwner?.name ?? null,
                name: payload.name.trim(),
                username: payload.username.trim().toLowerCase(),
                email: payload.email?.trim() || null,
                role: payload.role,
                active: true,
              };
              setDemoUsers((prev) => [...prev, newLocalUser]);
              showToast(`Usuário @${newLocalUser.username} criado (modo demonstração).`);
              return newLocalUser;
            }}
            onUpdateUser={async (userId, payload) => {
              if (token && apiOnline) {
                const updated = await agendaApi.updateUser(token, userId, payload);
                if (userCurrent.role !== 'ADMIN') agendaApi
                  .listProfessionals(token)
                  .then((res) => setProfessionals(res.items))
                  .catch(() => undefined);
                if (updated.professionalId === userCurrent.id) {
                  setUserCurrent((prev) => ({
                    ...prev,
                    name: updated.name,
                    username: updated.username,
                    email: updated.email,
                  }));
                }
                showToast(`Conta @${updated.username} atualizada com sucesso.`);
                return updated;
              }
              const normalizedUsername = payload.username.trim().toLowerCase();
              const normalizedEmail = payload.email?.trim().toLowerCase() || null;
              if (
                demoUsers.some(
                  (item) =>
                    item.id !== userId &&
                    (item.username === normalizedUsername ||
                      (normalizedEmail !== null && item.email === normalizedEmail)),
                )
              ) {
                throw new Error('Nome de usuário ou e-mail já está em uso.');
              }
              let updatedLocal: ManagedUserApi | undefined;
              setDemoUsers((prev) =>
                prev.map((item) => {
                  if (item.id === userId) {
                    updatedLocal = {
                      ...item,
                      name: payload.name.trim(),
                      username: normalizedUsername,
                      email: normalizedEmail,
                      role: payload.role,
                    };
                    return updatedLocal;
                  }
                  return item;
                }),
              );
              if (!updatedLocal) throw new Error('Usuário não encontrado.');
              const savedLocal = updatedLocal;
              setProfessionals((prev) =>
                prev.map((p) =>
                  p.id === savedLocal.professionalId
                    ? { ...p, name: savedLocal.name, role: savedLocal.role }
                    : p,
                ),
              );
              if (savedLocal.professionalId === userCurrent.id) {
                setUserCurrent((prev) => ({
                  ...prev,
                  name: savedLocal.name,
                  username: savedLocal.username,
                  email: savedLocal.email,
                }));
              }
              showToast(`Conta @${savedLocal.username} atualizada (modo demonstração).`);
              return savedLocal;
            }}
            onToggleUserStatus={async (userId, active) => {
              if (token && apiOnline) {
                const updated = await agendaApi.updateUserStatus(token, userId, active);
                showToast(
                  active
                    ? `Conta @${updated.username} reativada.`
                    : `Conta @${updated.username} desativada e sessões revogadas.`,
                );
                return updated;
              }
              let updatedLocal: ManagedUserApi | undefined;
              setDemoUsers((prev) =>
                prev.map((item) => {
                  if (item.id === userId) {
                    updatedLocal = { ...item, active };
                    return updatedLocal;
                  }
                  return item;
                }),
              );
              if (!updatedLocal) throw new Error('Usuário não encontrado.');
              showToast(
                active
                  ? `Conta @${updatedLocal.username} reativada.`
                  : `Conta @${updatedLocal.username} desativada.`,
              );
              return updatedLocal;
            }}
          />
        )}

        {sectionActive === 'Relatórios' && (
          <ReportsWorkspace
            sessions={sessions}
            patients={patients}
            professionals={apiOnline ? professionals : INITIAL_PROFESSIONALS}
            userRole={userCurrent.role}
            currentUserId={userCurrent.id}
            selectedWeekDate={dataSelected}
            onLoadWeeklySummary={token && apiOnline ? loadWeeklySummary : undefined}
            onLoadMonthlySummary={token && apiOnline ? loadMonthlySummary : undefined}
          />
        )}

        {sectionActive === 'Configurações' && (
          <SettingsWorkspace
            userRole={userCurrent.role}
            apiOnline={apiOnline}
            onOpenAuth={() => setModalAuthOpen(true)}
            onReset={() => { void reloadData(); }}
          />
        )}
      </AppShell>

      {modalAuthOpen && (
        <AuthModal
          userCurrent={userCurrent}
          apiAvailable={apiOnline}
          tokenExpiresAt={sessionDeadline}
          onClose={() => setModalAuthOpen(false)}
          onLogin={async (username, password) => {
            await loginToApi(username, password);
          }}
          onLogout={async () => {
            if (token) {
              await agendaApi.logout(token).catch(() => undefined);
            }
            resetDemo();
            setShowLogin(true);
            showToast('Sessão encerrada.');
          }}
          onToggleRoleDemo={toggleRoleDemo}
        />
      )}

      {messageNotice && (
        <div id="toast" role="status" style={{ display: 'block' }}>
          {messageNotice}
        </div>
      )}
      </div>
    </>
  );
}
