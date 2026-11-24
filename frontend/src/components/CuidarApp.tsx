'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type {
  ApiSession,
  AuthProfessional,
  PatientCatalogItem,
  ProfessionalCatalogItem,
  Role,
  SessionStatus,
} from '../types/agenda';
import { agendaApi, ApiClientError } from '../lib/api';
import {
  DEFAULT_TIME_ZONE,
  extractLocalCivilDate,
  getMonday,
  hasHalfOpenOverlap,
  toIsoDate,
} from '../lib/date-time';
import { AppShell, NavSection } from './layout/AppShell';
import { AgendaView } from './agenda/AgendaView';
import { AuthModal } from './access/AuthModal';
import {
  ChartsWorkspace,
  DemoAssessment,
  DemoEvolution,
  DemoLedgerEntry,
  DemoPatient,
  FinanceWorkspace,
  INITIAL_DEMO_PATIENTS,
  PatientsWorkspace,
  ReportsWorkspace,
  SettingsWorkspace,
} from './workspaces/SecondaryWorkspaces';

const SEED_ADMIN: AuthProfessional = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Profissional Demo',
  role: 'ADMIN',
};

const SEED_PARTNER: AuthProfessional = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Parceira Demo',
  role: 'PARTNER',
};

const INITIAL_PROFESSIONALS: ProfessionalCatalogItem[] = [SEED_ADMIN, SEED_PARTNER];

const INITIAL_SESSIONS: ApiSession[] = [
  {
    id: '55555555-5555-4555-8555-555555555555',
    patientId: '33333333-3333-4333-8333-333333333333',
    professionalId: SEED_ADMIN.id,
    packageId: '44444444-4444-4444-8444-444444444444',
    startsAt: '2026-12-01T20:20:00.000Z',
    endsAt: '2026-12-01T20:50:00.000Z',
    timeZone: DEFAULT_TIME_ZONE,
    status: 'CONFIRMED',
  },
];

const INITIAL_LEDGER: DemoLedgerEntry[] = [
  {
    id: 'l1',
    date: '2026-12-01',
    description: 'Sessões de convênio — Paciente Exemplo',
    kind: 'Clínica / convênio',
    method: 'Repasse da clínica',
    value: 1200,
    status: 'Previsto',
    professional: SEED_ADMIN.name,
  },
  {
    id: 'l2',
    date: '2026-12-02',
    description: 'Repasse parcial da clínica',
    kind: 'Repasse da clínica',
    method: 'Repasse da clínica',
    value: 1000,
    status: 'Recebido',
    professional: SEED_ADMIN.name,
  },
  {
    id: 'l3',
    date: '2026-12-03',
    description: 'Pacote particular — Miguel Ferreira',
    kind: 'Particular / clínica',
    method: 'Pix',
    value: 800,
    status: 'Recebido',
    professional: SEED_ADMIN.name,
  },
];

export function CuidarApp() {
  const [activeSection, setActiveSection] = useState<NavSection>('Agenda');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [token, setToken] = useState<string | null>(null);
  const [apiOnline, setApiOnline] = useState(false);
  const [loadingAgenda, setLoadingAgenda] = useState(false);
  const [currentUser, setCurrentUser] = useState<AuthProfessional>(SEED_ADMIN);

  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const now = new Date();
    const target = now.getDay() === 0 || now.getDay() === 6 ? getMonday(now) : now;
    return toIsoDate(target);
  });
  const [professionalFilter, setProfessionalFilter] = useState<string>('');

  const [sessions, setSessions] = useState<ApiSession[]>(INITIAL_SESSIONS);
  const [patients, setPatients] = useState<DemoPatient[]>(INITIAL_DEMO_PATIENTS);
  const [professionals, setProfessionals] =
    useState<ProfessionalCatalogItem[]>(INITIAL_PROFESSIONALS);
  const [assessments, setAssessments] = useState<Record<string, DemoAssessment>>({});
  const [evolutions, setEvolutions] = useState<DemoEvolution[]>([]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const fetchWeekFromApi = useCallback(
    async (activeToken: string, weekDate: string, proFilter: string) => {
      setLoadingAgenda(true);
      try {
        const res = await agendaApi.listSessionsByWeek(
          activeToken,
          weekDate,
          DEFAULT_TIME_ZONE,
          proFilter || undefined,
        );
        setSessions(res.items);
      } finally {
        setLoadingAgenda(false);
      }
    },
    [],
  );

  const loginToApi = useCallback(
    async (email: string, password: string, silent = false) => {
      const loginRes = await agendaApi.login(email, password);
      setToken(loginRes.accessToken);
      setCurrentUser(loginRes.professional);
      setApiOnline(true);

      if (
        loginRes.professional.role === 'PARTNER' &&
        ['Financeiro', 'Relatórios'].includes(activeSection)
      ) {
        setActiveSection('Agenda');
      }

      const [patientsRes, prosRes] = await Promise.all([
        agendaApi.listPatients(loginRes.accessToken).catch(() => ({ items: [] })),
        agendaApi.listProfessionals(loginRes.accessToken).catch(() => ({ items: [] })),
      ]);

      if (patientsRes.items.length > 0) {
        setPatients((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const extra: DemoPatient[] = patientsRes.items
            .filter((p) => !existingIds.has(p.id))
            .map((p) => ({
              id: p.id,
              name: p.name,
              birth: '2019-05-10',
              cpf: '',
              phone: '',
              responsible: '',
              address: 'Irecê - BA',
              plan: 'Particular',
              used: 0,
              total: 10,
              paid: true,
            }));
          return [...prev, ...extra];
        });
      }
      if (prosRes.items.length > 0) {
        setProfessionals(prosRes.items);
      }

      const filterToUse = loginRes.professional.role === 'PARTNER' ? '' : professionalFilter;
      await fetchWeekFromApi(loginRes.accessToken, selectedDate, filterToUse);
      if (!silent) {
        showToast(`Conectada como ${loginRes.professional.name}.`);
      }
    },
    [activeSection, fetchWeekFromApi, professionalFilter, selectedDate, showToast],
  );

  // Auto-conecta na API local ao iniciar se o backend estiver rodando
  useEffect(() => {
    void loginToApi('admin@example.test', 'CuidarDemo123!', true).catch(() => {
      setApiOnline(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleChangeDate = async (nextDate: string) => {
    setSelectedDate(nextDate);
    if (token && apiOnline) {
      await fetchWeekFromApi(
        token,
        nextDate,
        currentUser.role === 'PARTNER' ? '' : professionalFilter,
      ).catch(() => {
        showToast('Não foi possível consultar a semana na API.');
      });
    }
  };

  const handleChangeProfessionalFilter = async (proId: string) => {
    setProfessionalFilter(proId);
    if (token && apiOnline) {
      await fetchWeekFromApi(token, selectedDate, proId).catch(() => {
        showToast('Falha ao filtrar agenda por profissional.');
      });
    }
  };

  const handleCreateOrReschedule = async (payload: {
    sessionId?: string;
    patientId: string;
    professionalId: string;
    startsAt: string;
    endsAt: string;
    timeZone: string;
  }) => {
    if (token && apiOnline) {
      try {
        const saved = payload.sessionId
          ? await agendaApi.rescheduleSession(token, payload.sessionId, {
              startsAt: payload.startsAt,
              endsAt: payload.endsAt,
              timeZone: payload.timeZone,
              professionalId: payload.professionalId,
            })
          : await agendaApi.createSession(token, {
              patientId: payload.patientId,
              professionalId: payload.professionalId,
              startsAt: payload.startsAt,
              endsAt: payload.endsAt,
              timeZone: payload.timeZone,
            });
        const nextDate = extractLocalCivilDate(saved.startsAt, saved.timeZone);
        setSelectedDate(nextDate);
        await fetchWeekFromApi(
          token,
          nextDate,
          currentUser.role === 'PARTNER' ? '' : professionalFilter,
        );
        showToast(payload.sessionId ? 'Horário remarcado.' : 'Agendamento criado.');
        return;
      } catch (err) {
        if (err instanceof ApiClientError) {
          throw new Error(err.message);
        }
        throw err;
      }
    }

    // Fallback local com a mesma regra de intervalo semiaberto [startsAt, endsAt)
    if (currentUser.role === 'PARTNER' && payload.professionalId !== currentUser.id) {
      throw new Error('Acesso negado: você só pode alterar a própria agenda.');
    }

    const startUtc = new Date(payload.startsAt).toISOString();
    const endUtc = new Date(payload.endsAt).toISOString();

    const conflict = sessions.find(
      (s) =>
        s.id !== payload.sessionId &&
        s.professionalId === payload.professionalId &&
        s.status !== 'CANCELLED' &&
        hasHalfOpenOverlap(startUtc, endUtc, s.startsAt, s.endsAt),
    );
    if (conflict) {
      throw new Error('Horário indisponível para a profissional.');
    }

    if (payload.sessionId) {
      setSessions((prev) =>
        prev.map((s) =>
          s.id === payload.sessionId
            ? {
                ...s,
                professionalId: payload.professionalId,
                startsAt: startUtc,
                endsAt: endUtc,
                timeZone: payload.timeZone,
              }
            : s,
        ),
      );
      showToast('Horário remarcado.');
    } else {
      const created: ApiSession = {
        id: crypto.randomUUID(),
        patientId: payload.patientId,
        professionalId: payload.professionalId,
        packageId: null,
        startsAt: startUtc,
        endsAt: endUtc,
        timeZone: payload.timeZone,
        status: 'CONFIRMED',
      };
      setSessions((prev) => [...prev, created]);
      showToast('Agendamento criado.');
    }
    setSelectedDate(extractLocalCivilDate(startUtc, payload.timeZone));
  };

  const handleUpdateStatus = async (sessionId: string, nextStatus: SessionStatus) => {
    if (token && apiOnline) {
      await agendaApi.updateSessionStatus(token, sessionId, nextStatus);
      await fetchWeekFromApi(
        token,
        selectedDate,
        currentUser.role === 'PARTNER' ? '' : professionalFilter,
      );
      showToast('Status atualizado.');
      return;
    }

    const target = sessions.find((s) => s.id === sessionId);
    if (!target) return;
    if (target.status === 'CANCELLED' && nextStatus !== 'CANCELLED') {
      const conflict = sessions.find(
        (s) =>
          s.id !== sessionId &&
          s.professionalId === target.professionalId &&
          s.status !== 'CANCELLED' &&
          hasHalfOpenOverlap(target.startsAt, target.endsAt, s.startsAt, s.endsAt),
      );
      if (conflict) {
        throw new Error('Horário indisponível para a profissional.');
      }
    }
    setSessions((prev) =>
      prev.map((s) => (s.id === sessionId ? { ...s, status: nextStatus } : s)),
    );
    showToast('Status atualizado.');
  };

  const handleCancelSession = async (sessionId: string) => {
    await handleUpdateStatus(sessionId, 'CANCELLED');
    showToast('Sessão cancelada e intervalo liberado.');
  };

  const handleSwitchDemoRole = (role: Role) => {
    const nextUser = role === 'ADMIN' ? SEED_ADMIN : SEED_PARTNER;
    setCurrentUser(nextUser);
    if (role === 'PARTNER') {
      setProfessionalFilter('');
      if (['Financeiro', 'Relatórios'].includes(activeSection)) {
        setActiveSection('Agenda');
      }
    }
    showToast(`Perfil alterado para ${nextUser.name}.`);
  };

  const patientCatalog: PatientCatalogItem[] = patients.map((p) => ({
    id: p.id,
    name: p.name,
  }));

  return (
    <>
      <AppShell
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        userName={currentUser.name}
        userRole={currentUser.role}
        connectionLabel={apiOnline ? 'CONECTADO À API' : 'MODO DEMONSTRAÇÃO'}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((open) => !open)}
        onCloseSidebar={() => setSidebarOpen(false)}
        onOpenAuthModal={() => setAuthModalOpen(true)}
        onResetDemo={async () => {
          if (token && apiOnline) {
            await fetchWeekFromApi(
              token,
              selectedDate,
              currentUser.role === 'PARTNER' ? '' : professionalFilter,
            );
            showToast('Agenda sincronizada com a API.');
          } else {
            setSessions(INITIAL_SESSIONS);
            setPatients(INITIAL_DEMO_PATIENTS);
            showToast('Dados de demonstração restaurados.');
          }
        }}
      >
        {activeSection === 'Agenda' && (
          <AgendaView
            sessions={sessions}
            patients={patientCatalog}
            professionals={professionals}
            currentUserId={currentUser.id}
            currentUserRole={currentUser.role}
            selectedDate={selectedDate}
            professionalFilter={professionalFilter}
            loading={loadingAgenda}
            onChangeDate={handleChangeDate}
            onChangeProfessionalFilter={handleChangeProfessionalFilter}
            onCreateOrReschedule={handleCreateOrReschedule}
            onUpdateStatus={handleUpdateStatus}
            onCancelSession={handleCancelSession}
          />
        )}

        {activeSection === 'Pacientes' && (
          <PatientsWorkspace
            patients={patients}
            sessions={sessions}
            assessments={assessments}
            evolutions={evolutions}
            userRole={currentUser.role}
            onSavePatient={(patient) => {
              setPatients((prev) => {
                const exists = prev.some((p) => p.id === patient.id);
                return exists
                  ? prev.map((p) => (p.id === patient.id ? patient : p))
                  : [...prev, patient];
              });
              showToast('Paciente salvo.');
            }}
            onSaveAssessment={(patientId, assessment) => {
              setAssessments((prev) => ({ ...prev, [patientId]: assessment }));
              showToast('Avaliação registrada.');
            }}
            onSaveEvolution={(evolution) => {
              setEvolutions((prev) => [...prev, evolution]);
              showToast('Evolução registrada.');
            }}
          />
        )}

        {activeSection === 'Prontuários' && (
          <ChartsWorkspace
            patients={patients}
            evolutions={evolutions}
            onOpenPatient={() => setActiveSection('Pacientes')}
          />
        )}

        {activeSection === 'Financeiro' && currentUser.role === 'ADMIN' && (
          <FinanceWorkspace ledger={INITIAL_LEDGER} patients={patients} />
        )}

        {activeSection === 'Relatórios' && currentUser.role === 'ADMIN' && (
          <ReportsWorkspace sessions={sessions} />
        )}

        {activeSection === 'Configurações' && (
          <SettingsWorkspace
            userRole={currentUser.role}
            apiOnline={apiOnline}
            onOpenAuth={() => setAuthModalOpen(true)}
            onReset={() => {
              setSessions(INITIAL_SESSIONS);
              showToast('Dados recarregados.');
            }}
          />
        )}
      </AppShell>

      {authModalOpen && (
        <AuthModal
          currentUser={currentUser}
          apiOnline={apiOnline}
          onClose={() => setAuthModalOpen(false)}
          onLogin={async (email, password) => {
            await loginToApi(email, password);
          }}
          onLogout={async () => {
            if (token) {
              await agendaApi.logout(token).catch(() => undefined);
            }
            setToken(null);
            setApiOnline(false);
            showToast('Sessão encerrada na API.');
          }}
          onSwitchDemoRole={handleSwitchDemoRole}
        />
      )}

      {toastMessage && (
        <div id="toast" role="status" style={{ display: 'block' }}>
          {toastMessage}
        </div>
      )}
    </>
  );
}
