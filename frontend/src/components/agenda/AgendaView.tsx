import React, { useMemo, useState } from 'react';
import { isClinicManager } from '../../lib/roles';
import type {
  ApiSession,
  ApiSessionStatusChange,
  ApiSessionPackageChange,
  PatientCatalogItem,
  ProfessionalCatalogItem,
  SessionFormData,
  ApiPackage,
  Role,
  SeriesEditScope,
  SessionStatus,
} from '../../types/agenda';
import {
  addDays,
  extractLocalCivilDate,
  formatHumanDate,
  formatShortDate,
  formatTimeInterval,
  getInitials,
  getMonday,
  getWeekDates,
  parseCivilDate,
  toIsoDate,
} from '../../lib/date-time';
import { STATUS_CLASSES, STATUS_LABELS } from '../../lib/status';
import { Button } from '../ui/Button';
import { PageHeader } from '../ui/PageHeader';
import { Panel } from '../ui/Panel';
import { StatCard } from '../ui/StatCard';
import { MobileDayAgenda } from './MobileDayAgenda';
import { SessionDetailModal } from './SessionDetailModal';
import { SessionFormModal } from './SessionFormModal';
import { WeekGrid } from './WeekGrid';

export interface AgendaViewProps {
  sessions: ApiSession[];
  patients: PatientCatalogItem[];
  professionals: ProfessionalCatalogItem[];
  packages?: ApiPackage[];
  idUserCurrent: string;
  roleUserCurrent: Role;
  dataSelected: string;
  professionalFilter: string;
  loading?: boolean;
  onChangeData: (nextDate: string) => void;
  onChangeFilterProfessional: (professionalId: string) => void;
  onCreateOrReschedule: (payload: SessionFormData) => Promise<void>;
  onUpdateStatus: (
    sessionId: string,
    nextStatus: SessionStatus,
    scope?: SeriesEditScope,
    correction?: boolean,
    reason?: string,
  ) => Promise<void>;
  onCancelSession: (sessionId: string, scope?: SeriesEditScope) => Promise<void>;
  onLoadHistoryStatus?: (sessionId: string) => Promise<ApiSessionStatusChange[]>;
  onReassignPackage: (sessionId: string, packageId: string | null, reason: string) => Promise<void>;
  onLoadPackageHistory: (sessionId: string) => Promise<ApiSessionPackageChange[]>;
  onOpenEvolution?: (patientId: string, sessionId: string) => void;
}

export function AgendaView({
  sessions,
  patients,
  professionals,
  packages = [],
  idUserCurrent,
  roleUserCurrent,
  dataSelected,
  professionalFilter,
  loading: loading = false,
  onChangeData,
  onChangeFilterProfessional,
  onCreateOrReschedule,
  onUpdateStatus,
  onCancelSession,
  onLoadHistoryStatus,
  onReassignPackage,
  onLoadPackageHistory,
  onOpenEvolution,
}: AgendaViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [sessionInEditing, setSessionInEditing] = useState<ApiSession | null>(null);
  const [idSessionActive, setIdSessionActive] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>('');

  const todayIso = useMemo(() => {
    const now = new Date();
    return toIsoDate(now);
  }, []);

  const referenceDate = useMemo(() => parseCivilDate(dataSelected), [dataSelected]);
  const weekDates = useMemo(() => getWeekDates(referenceDate), [referenceDate]);
  const firstDayIso = toIsoDate(weekDates[0]);
  const lastDayIso = toIsoDate(weekDates[6]);

  const patientMap = useMemo(
    () => new Map(patients.map((p) => [p.id, p.name])),
    [patients],
  );
  const mapProfessionals = useMemo(
    () => new Map(professionals.map((professional) => [professional.id, professional.name])),
    [professionals],
  );

  const getPatientName = (id: string) => patientMap.get(id) || 'Paciente';
  const getProfessionalName = (id: string) => mapProfessionals.get(id) || 'Profissional';
  const getSummaryPackage = (packageId: string | null) => {
    if (!packageId) return undefined;
    const pkg = packages.find((p) => p.id === packageId);
    if (!pkg) return undefined;
    const labelCoverageType = pkg.coverageType === 'HEALTH_PLAN' ? 'Convênio' : 'Particular';
    return `Pacote (${labelCoverageType}): ${pkg.usedSessions}/${pkg.totalSessions} sessões utilizadas (${pkg.remainingSessions} restantes · ${pkg.completedSessionsCount} realizadas${pkg.healthPlanBillableAbsencesCount > 0 ? ` · ${pkg.healthPlanBillableAbsencesCount} falta(s) convênio` : ''})`;
  };

  const authorizedSessions = useMemo(
    () =>
      sessions.filter((session) => {
        if (roleUserCurrent === 'PARTNER' && session.professionalId !== idUserCurrent) {
          return false;
        }
        if (professionalFilter && session.professionalId !== professionalFilter) {
          return false;
        }
        if (filterStatus && session.status !== filterStatus) {
          return false;
        }
        return true;
      }),
    [sessions, roleUserCurrent, idUserCurrent, professionalFilter, filterStatus],
  );

  const weekSessions = useMemo(
    () =>
      authorizedSessions.filter((session) => {
        const localDate = extractLocalCivilDate(session.startsAt, session.timeZone);
        return localDate >= firstDayIso && localDate <= lastDayIso;
      }),
    [authorizedSessions, firstDayIso, lastDayIso],
  );

  const daySessions = useMemo(
    () =>
      authorizedSessions
        .filter(
          (session) => extractLocalCivilDate(session.startsAt, session.timeZone) === dataSelected,
        )
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    [authorizedSessions, dataSelected],
  );

  const activeSession = useMemo(
    () => authorizedSessions.find((s) => s.id === idSessionActive) || null,
    [authorizedSessions, idSessionActive],
  );

  const moveWeek = (differenceDays: number) => {
    const next = addDays(parseCivilDate(dataSelected), differenceDays);
    onChangeData(toIsoDate(next));
  };

  const goToToday = () => {
    const now = new Date();
    const target = now.getDay() === 0 || now.getDay() === 6 ? getMonday(now) : now;
    onChangeData(toIsoDate(target));
  };

  return (
    <>
      <PageHeader
        eyebrow="Sua rotina, mais leve"
        title="Agenda"
        subtitle="Consulte a semana ou uma data e ajuste horários com duração flexível."
        action={
          <Button
            variant="primary"
            onClick={() => {
              setSessionInEditing(null);
              setFormOpen(true);
            }}
          >
            ＋ Novo agendamento
          </Button>
        }
      />

      <div className="stats">
        <StatCard
          label="Agendamentos"
          value={weekSessions.filter((s) => s.status !== 'CANCELLED').length}
          legend="ativos nesta semana"
          icon="▦"
        />
        <StatCard
          label="Realizados"
          value={weekSessions.filter((s) => s.status === 'COMPLETED').length}
          legend="sessões concluídas"
          icon="✓"
        />
        <StatCard
          label="Faltas"
          value={weekSessions.filter((s) => s.status === 'MISSED').length}
          legend="nesta semana"
          icon="◷"
        />
        <StatCard
          label="Cancelados"
          value={weekSessions.filter((s) => s.status === 'CANCELLED').length}
          legend="histórico preservado"
          icon="↺"
        />
      </div>

      <div className="agenda-layout">
        <Panel
          title="Agenda semanal"
          subtitle={`Segunda a sexta-feira${loading ? ' · Sincronizando...' : ''}`}
          actions={
            <div className="calendar-tools">
              <select
                aria-label="Filtrar por status"
                className="pro-filter-select"
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
              >
                <option value="">Todos os status</option>
                <option value="CONFIRMED">Confirmado</option>
                <option value="COMPLETED">Realizado</option>
                <option value="MISSED">Faltou</option>
                <option value="CANCELLED">Desmarcado</option>
              </select>
              {isClinicManager(roleUserCurrent) && (
                <select
                  aria-label="Filtrar por profissional"
                  className="pro-filter-select"
                  value={professionalFilter}
                  onChange={(e) => onChangeFilterProfessional(e.target.value)}
                >
                  <option value="">Todas as profissionais</option>
                  {professionals.map((professional) => (
                    <option key={professional.id} value={professional.id}>
                      {professional.name}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={() => moveWeek(-7)}
                aria-label="Semana anterior"
              >
                ‹
              </button>
              <span className="date-label">
                {formatShortDate(weekDates[0])} — {formatShortDate(weekDates[6])}
              </span>
              <button
                type="button"
                onClick={() => moveWeek(7)}
                aria-label="Próxima semana"
              >
                ›
              </button>
              <button type="button" onClick={goToToday} title="Hoje">
                •
              </button>
            </div>
          }
        >
          <WeekGrid
            weekDates={weekDates}
            todayIso={todayIso}
            sessions={weekSessions}
            getPatientName={getPatientName}
            getProfessionalName={getProfessionalName}
            onSelectSession={(s) => setIdSessionActive(s.id)}
          />

          <MobileDayAgenda
            weekDates={weekDates}
            dataSelected={dataSelected}
            onSelectData={onChangeData}
            daySessions={daySessions}
            getPatientName={getPatientName}
            getProfessionalName={getProfessionalName}
            onSelectSession={(s) => setIdSessionActive(s.id)}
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
        </Panel>

        <div className="right-col">
          <div className="panel mini-panel">
            <h3>Ir para uma data</h3>
            <p>Consulte a disponibilidade da agenda em qualquer data.</p>
            <input
              className="date-input"
              aria-label="Escolher data"
              type="date"
              value={dataSelected}
              onChange={(e) => {
                if (e.target.value) onChangeData(e.target.value);
              }}
            />
          </div>

          <div className="panel mini-panel">
            <h3>Atendimentos do dia</h3>
            <p>
              {formatHumanDate(dataSelected)} · {daySessions.length} registro(s)
            </p>
            {daySessions.length > 0 ? (
              daySessions.map((session) => {
                const patientName = getPatientName(session.patientId);
                const statusClass = STATUS_CLASSES[session.status];
                const dotClass =
                  session.status === 'COMPLETED'
                    ? 'dot green'
                    : session.status === 'MISSED'
                      ? 'dot orange'
                      : session.status === 'CANCELLED'
                        ? 'dot red'
                        : 'dot';
                return (
                  <div
                    key={session.id}
                    className={`schedule-item schedule-item-clickable ${statusClass}`.trim()}
                    onClick={() => setIdSessionActive(session.id)}
                  >
                    <div className="mini-avatar">{getInitials(patientName)}</div>
                    <div>
                      <b>
                        {patientName}
                        {session.seriesId ? ' ↻' : ''}
                      </b>
                      <small>
                        <i className={dotClass} />
                        {STATUS_LABELS[session.status]} ·{' '}
                        {getProfessionalName(session.professionalId)}
                      </small>
                    </div>
                    <time>
                      {formatTimeInterval(session.startsAt, session.endsAt, session.timeZone)}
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

      {formOpen && (
        <SessionFormModal
          sessionInitial={sessionInEditing}
          dataDefault={dataSelected}
          patients={patients}
          professionals={professionals}
          packages={packages}
          idUserCurrent={idUserCurrent}
          roleUserCurrent={roleUserCurrent}
          professionalFilter={professionalFilter}
          onClose={() => {
            setFormOpen(false);
            setSessionInEditing(null);
          }}
          onSubmit={async (payload) => {
            await onCreateOrReschedule(payload);
            setFormOpen(false);
            setSessionInEditing(null);
          }}
        />
      )}

      {activeSession && (
        <SessionDetailModal
          session={activeSession}
          patientName={getPatientName(activeSession.patientId)}
          nameProfessional={getProfessionalName(activeSession.professionalId)}
          nameGuardianStatus={
            activeSession.statusUpdatedById
              ? getProfessionalName(activeSession.statusUpdatedById)
              : null
          }
          summaryPackage={getSummaryPackage(activeSession.packageId)}
          packages={packages}
          onLoadPackageHistory={onLoadPackageHistory}
          onReassignPackage={async (sessionId, packageId, reason) => {
            await onReassignPackage(sessionId, packageId, reason);
            setIdSessionActive(null);
          }}
          idUserCurrent={idUserCurrent}
          roleUserCurrent={roleUserCurrent}
          canModify={
            isClinicManager(roleUserCurrent) || activeSession.professionalId === idUserCurrent
          }
          onLoadHistoryStatus={onLoadHistoryStatus}
          onClose={() => setIdSessionActive(null)}
          onEditTime={(session) => {
            setIdSessionActive(null);
            setSessionInEditing(session);
            setFormOpen(true);
          }}
          onUpdateStatus={async (sessionId, nextStatus, scope, correction, reason) => {
            await onUpdateStatus(sessionId, nextStatus, scope, correction, reason);
            setIdSessionActive(null);
          }}
          onCancelSession={async (sessionId, scope) => {
            await onCancelSession(sessionId, scope);
            setIdSessionActive(null);
          }}
          onOpenEvolution={onOpenEvolution}
        />
      )}
    </>
  );
}
