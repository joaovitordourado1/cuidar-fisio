'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type {
  SessionFormData,
  ApiSession,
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
import { saveLocalAppointment, changeLocalStatus } from '../demo/local-agenda';
import { agendaApi, clinicalApi } from '../lib/api';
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
import { PatientsWorkspace } from './workspaces/PatientsWorkspace';
import type { ClinicalPatient } from '../types/clinical';
import { MedicalRecordsWorkspace } from './workspaces/MedicalRecordsWorkspace';
import { FinanceWorkspace } from './workspaces/FinanceWorkspace';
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

export function CuidarApp() {
  const [recordInitial, setRecordInitial] = useState<string | null>(null);
  const [sectionActive, setSectionActive] = useState<SectionNavigation>('Agenda');
  const [menuSidebarOpen, setMenuSidebarOpen] = useState(false);
  const [modalAuthOpen, setModalAuthOpen] = useState(false);
  const [messageNotice, setMessageNotice] = useState<string | null>(null);

  const [token, setToken] = useState<string | null>(null);
  const [tokenExpiresAt, setTokenExpiresAt] = useState<number | null>(null);
  const [apiOnline, setApiOnline] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [loginNotice, setLoginNotice] = useState<string | null>(null);
  const [loadingAgenda, setLoadingAgenda] = useState(false);
  const [userCurrent, setUserCurrent] = useState<AuthProfessional>(DEMO_ADMIN);

  const [dataSelected, setDataSelected] = useState<string>(() => {
    const now = new Date();
    const target = now.getDay() === 0 || now.getDay() === 6 ? getMonday(now) : now;
    return toIsoDate(target);
  });
  const [professionalFilter, setFilterProfessional] = useState<string>('');

  const [sessions, setSessions] = useState<ApiSession[]>(INITIAL_SESSIONS);
  const [packages, setPackages] = useState<ApiPackage[]>(INITIAL_PACKAGES);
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
      name: DEMO_ADMIN.name,
      username: DEMO_ADMIN.username || 'admin',
      email: 'admin@example.test',
      role: 'ADMIN',
      active: true,
    },
    {
      id: 'demo-acc-user',
      professionalId: DEMO_USER.id,
      name: DEMO_USER.name,
      username: DEMO_USER.username || 'paula',
      email: 'paula@example.test',
      role: 'USER',
      active: true,
    },
    {
      id: 'demo-acc-partner',
      professionalId: DEMO_PARTNER.id,
      name: DEMO_PARTNER.name,
      username: DEMO_PARTNER.username || 'parceira',
      email: 'parceira@example.test',
      role: 'PARTNER',
      active: true,
    },
  ]);

  const showToast = useCallback((message: string) => {
    setMessageNotice(message);
  }, []);

  useEffect(() => {
    if (!messageNotice) return;
    const timer = window.setTimeout(() => setMessageNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [messageNotice]);

  const fetchWeekFromApi = useCallback(
    async (tokenActive: string, weekDate: string, professionalFilter: string) => {
      setLoadingAgenda(true);
      try {
        const response = await agendaApi.listSessionsByWeek(
          tokenActive,
          weekDate,
          DEFAULT_TIME_ZONE,
          professionalFilter || undefined,
        );
        setSessions(response.items);
      } finally {
        setLoadingAgenda(false);
      }
    },
    [],
  );

  const resetClientSession = useCallback((notice?: string) => {
    setToken(null);
    setTokenExpiresAt(null);
    setApiOnline(false);
    setDemoMode(false);
    setModalAuthOpen(false);
    setUserCurrent(DEMO_ADMIN);
    setPatients(INITIAL_DEMO_PATIENTS);
    setPatientsFromApi([]);
    setSessions(INITIAL_SESSIONS);
    setPackages(INITIAL_PACKAGES);
    setRecordInitial(null);
    setFilterProfessional('');
    setSectionActive('Agenda');
    if (notice) setLoginNotice(notice);
  }, []);

  useEffect(() => {
    if (!token || !tokenExpiresAt) return;
    const remainingMs = tokenExpiresAt - Date.now();
    if (remainingMs <= 0) {
      resetClientSession('Sua sessão JWT expirou. Faça login novamente.');
      return;
    }
    const timer = window.setTimeout(() => {
      resetClientSession('Sua sessão JWT expirou. Faça login novamente.');
    }, remainingMs);
    return () => window.clearTimeout(timer);
  }, [token, tokenExpiresAt, resetClientSession]);

  const loginToApi = useCallback(
    async (username: string, password: string) => {
      const loginRes = await agendaApi.login(username, password);
      if (
        loginRes.professional.role === 'PARTNER' &&
        (sectionActive === 'Financeiro' || sectionActive === 'Usuários')
      ) {
        setSectionActive('Agenda');
      }

      const [patientsResponse, professionalsResponse, packagesResponse] = await Promise.all([
        agendaApi.listPatients(loginRes.accessToken),
        agendaApi.listProfessionals(loginRes.accessToken),
        agendaApi.listPackages(loginRes.accessToken).catch(() => ({ items: [] })),
      ]);
      const remainingMs = getJwtRemainingMs(loginRes.accessToken, loginRes.expiresIn);
      setPatientsFromApi(patientsResponse.items);
      setPackages(packagesResponse.items);
      setToken(loginRes.accessToken);
      setTokenExpiresAt(Date.now() + remainingMs);
      setUserCurrent(loginRes.professional);
      setApiOnline(true);
      setDemoMode(false);
      setLoginNotice(null);

      setPatients(patientsResponse.items.map((p) => patientFromApi({
        ...p, birthDate: null, cpf: null, phone: null, address: null, guardian: null,
      })));
      setRecordInitial(null);
      setSessions([]);
      setProfessionals(professionalsResponse.items);

      const appliedFilter = loginRes.professional.role === 'PARTNER' ? '' : professionalFilter;
      await fetchWeekFromApi(loginRes.accessToken, dataSelected, appliedFilter);
      showToast(`Conectada como ${loginRes.professional.name}.`);
    },
    [sectionActive, fetchWeekFromApi, professionalFilter, dataSelected, showToast],
  );

  const changeDataSelected = async (nextDate: string) => {
    setDataSelected(nextDate);
    if (token && apiOnline) {
      await fetchWeekFromApi(
        token,
        nextDate,
        userCurrent.role === 'PARTNER' ? '' : professionalFilter,
      ).catch(() => {
        showToast('Não foi possível consultar a semana na API.');
      });
    }
  };

  const changeFilterProfessional = async (professionalId: string) => {
    setFilterProfessional(professionalId);
    if (token && apiOnline) {
      await fetchWeekFromApi(token, dataSelected, professionalId).catch(() => {
        showToast('Falha ao filtrar agenda por profissional.');
      });
    }
  };

  const localAgendaState = { sessions, userCurrent, setSessions, setDataSelected, showToast };

  const createOrReschedule = async (data: SessionFormData) => {
    if (!token || !apiOnline) return saveLocalAppointment(data, localAgendaState);

    const { session, message } = await saveAppointmentToApi(token, data);
    const appointmentDate = extractLocalCivilDate(session.startsAt, session.timeZone);
    setDataSelected(appointmentDate);
    await fetchWeekFromApi(token, appointmentDate, userCurrent.role === 'PARTNER' ? '' : professionalFilter);
    showToast(message);
  };

  const handleUpdateStatus = async (
    sessionId: string,
    nextStatus: SessionStatus,
    scope: SeriesEditScope = 'SINGLE',
    correction = false,
  ) => {
    if (token && apiOnline) {
      const response = await agendaApi.updateStatusSession(
        token,
        sessionId,
        nextStatus,
        scope,
        correction,
      );
      await Promise.all([
        fetchWeekFromApi(
          token,
          dataSelected,
          userCurrent.role === 'PARTNER' ? '' : professionalFilter,
        ),
        agendaApi
          .listPackages(token)
          .then((res) => setPackages(res.items))
          .catch(() => undefined),
      ]);
      const count = response.updatedItems?.length || 1;
      showToast(
        correction
          ? 'Status corrigido e saldo do pacote atualizado.'
          : count > 1
            ? `${count} ocorrências da série atualizadas.`
            : 'Status atualizado.',
      );
      return;
    }

    changeLocalStatus(sessionId, nextStatus, scope, localAgendaState, correction);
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
    if (role === 'PARTNER') {
      setFilterProfessional('');
      if (sectionActive === 'Financeiro' || sectionActive === 'Usuários') {
        setSectionActive('Agenda');
      }
    }
    showToast(`Perfil alterado para ${nextUser.name}.`);
  };

  const catalogPatients: PatientCatalogItem[] = patients.map((p) => ({
    id: p.id,
    name: p.name,
  }));

  if (!apiOnline && !demoMode) {
    return (
      <LoginScreen
        initialNotice={loginNotice}
        onLogin={async (username, password) => {
          await loginToApi(username, password);
        }}
        onEnterDemoMode={() => {
          setDemoMode(true);
          setLoginNotice(null);
          showToast('Modo demonstração offline ativado.');
        }}
      />
    );
  }

  return (
    <>
      <AppShell
        sectionActive={sectionActive}
        onSelectSection={(section) => { setRecordInitial(null); setSectionActive(section); }}
        nameUser={userCurrent.name}
        roleUser={userCurrent.role}
        labelConnection={apiOnline ? 'CONECTADO À API (JWT)' : 'MODO DEMONSTRAÇÃO'}
        menuSidebarOpen={menuSidebarOpen}
        onToggleMenuSidebar={() => setMenuSidebarOpen((open) => !open)}
        onCloseMenuSidebar={() => setMenuSidebarOpen(false)}
        onOpenModalAuth={() => setModalAuthOpen(true)}
        onResetDemo={async () => {
          if (token && apiOnline) {
            await fetchWeekFromApi(
              token,
              dataSelected,
              userCurrent.role === 'PARTNER' ? '' : professionalFilter,
            );
            showToast('Agenda sincronizada com a API.');
          } else {
            setSessions(INITIAL_SESSIONS);
            setPatients(INITIAL_DEMO_PATIENTS);
            showToast('Dados de demonstração restaurados.');
          }
        }}
      >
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
            onCancelSession={cancelSession}
            onLoadHistoryStatus={async (sessionId) => {
              if (token && apiOnline) {
                const response = await agendaApi.listHistoryStatusSession(token, sessionId);
                return response.items;
              }
              return [];
            }}
          />
        )}

        {sectionActive === 'Pacientes' && (
          <PatientsWorkspace
            key={token ?? 'demonstracao'}
            clinicalToken={apiOnline ? token : null}
            recordInitial={recordInitial}
            patients={patients}
            sessions={sessions}
            packages={packages}
            assessments={assessments}
            evolutions={evolutions}
            roleUser={userCurrent.role}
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
                  ...previous.filter((p) => p.id !== saved.id), { id: saved.id, name: saved.name },
                ]);
              }
              showToast(apiOnline ? 'Paciente salvo na API.' : 'Paciente salvo no modo demonstração.');
            }}
            onCreatePackage={async (dataPackage) => {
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
            onLoadHistoryAttendance={async (patientId, pageNumber, fromDate) => {
              if (token && apiOnline) {
                return agendaApi.listHistoryAttendancePatient(
                  token,
                  patientId,
                  pageNumber,
                  10,
                  fromDate,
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
            connected={apiOnline}
            onOpenPatient={(id) => { setRecordInitial(id); setSectionActive('Pacientes'); }}
          />
        )}

        {sectionActive === 'Financeiro' && isClinicManager(userCurrent.role) && (
          <FinanceWorkspace ledger={INITIAL_ENTRIES} patients={patients} />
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
                items: demoUsers.filter((u) => manageable.includes(u.role)),
                allowedRolesToCreate: manageable,
              };
            }}
            onCreateUser={async (payload) => {
              if (token && apiOnline) {
                const created = await agendaApi.createUser(token, payload);
                agendaApi
                  .listProfessionals(token)
                  .then((res) => setProfessionals(res.items))
                  .catch(() => undefined);
                showToast(`Usuário @${created.username} criado com sucesso.`);
                return created;
              }
              const newLocalUser: ManagedUserApi = {
                id: generateLocalId(),
                professionalId: generateLocalId(),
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
            onLoadWeeklySummary={
              token && apiOnline
                ? (weekDate, professionalId) =>
                    agendaApi.getSummaryWeekly(
                      token,
                      weekDate,
                      DEFAULT_TIME_ZONE,
                      professionalId,
                    )
                : undefined
            }
            onLoadMonthlySummary={
              token && apiOnline
                ? (month, professionalId) =>
                    agendaApi.getSummaryMonthly(
                      token,
                      month,
                      DEFAULT_TIME_ZONE,
                      professionalId,
                    )
                : undefined
            }
          />
        )}

        {sectionActive === 'Configurações' && (
          <SettingsWorkspace
            userRole={userCurrent.role}
            apiOnline={apiOnline}
            onOpenAuth={() => setModalAuthOpen(true)}
            onReset={() => {
              setSessions(INITIAL_SESSIONS);
              showToast('Dados recarregados.');
            }}
          />
        )}
      </AppShell>

      {modalAuthOpen && (
        <AuthModal
          userCurrent={userCurrent}
          apiAvailable={apiOnline}
          tokenExpiresAt={tokenExpiresAt}
          onClose={() => setModalAuthOpen(false)}
          onLogin={async (username, password) => {
            await loginToApi(username, password);
          }}
          onLogout={async () => {
            if (token) {
              await agendaApi.logout(token).catch(() => undefined);
            }
            resetClientSession('Sessão encerrada com sucesso.');
          }}
          onToggleRoleDemo={toggleRoleDemo}
        />
      )}

      {messageNotice && (
        <div id="toast" role="status" style={{ display: 'block' }}>
          {messageNotice}
        </div>
      )}
    </>
  );
}
