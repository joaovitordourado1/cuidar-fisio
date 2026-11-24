import React, { useMemo, useState } from 'react';
import type {
  ApiSession,
  ApiSessionStatusChange,
  PatientCatalogItem,
  ProfessionalCatalogItem,
  RepeatMonths,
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
  currentUserId: string;
  currentUserRole: Role;
  selectedDate: string;
  professionalFilter: string;
  loading?: boolean;
  onChangeDate: (nextDate: string) => void;
  onChangeProfessionalFilter: (professionalId: string) => void;
  onCreateOrReschedule: (payload: {
    sessionId?: string;
    patientId: string;
    professionalId: string;
    startsAt: string;
    endsAt: string;
    timeZone: string;
    repeatMonths?: RepeatMonths;
    scope?: SeriesEditScope;
  }) => Promise<void>;
  onUpdateStatus: (
    sessionId: string,
    nextStatus: SessionStatus,
    scope?: SeriesEditScope,
  ) => Promise<void>;
  onCancelSession: (sessionId: string, scope?: SeriesEditScope) => Promise<void>;
  onLoadStatusHistory?: (sessionId: string) => Promise<ApiSessionStatusChange[]>;
}

export function AgendaView({
  sessions,
  patients,
  professionals,
  currentUserId,
  currentUserRole,
  selectedDate,
  professionalFilter,
  loading = false,
  onChangeDate,
  onChangeProfessionalFilter,
  onCreateOrReschedule,
  onUpdateStatus,
  onCancelSession,
  onLoadStatusHistory,
}: AgendaViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<ApiSession | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('');

  const todayIso = useMemo(() => {
    const now = new Date();
    return toIsoDate(now);
  }, []);

  const referenceDate = useMemo(() => parseCivilDate(selectedDate), [selectedDate]);
  const weekDates = useMemo(() => getWeekDates(referenceDate), [referenceDate]);
  const firstDayIso = toIsoDate(weekDates[0]);
  const lastDayIso = toIsoDate(weekDates[4]);

  const patientMap = useMemo(
    () => new Map(patients.map((p) => [p.id, p.name])),
    [patients],
  );
  const professionalMap = useMemo(
    () => new Map(professionals.map((pro) => [pro.id, pro.name])),
    [professionals],
  );

  const getPatientName = (id: string) => patientMap.get(id) || 'Paciente';
  const getProfessionalName = (id: string) => professionalMap.get(id) || 'Profissional';

  const authorizedSessions = useMemo(
    () =>
      sessions.filter((session) => {
        if (currentUserRole === 'PARTNER' && session.professionalId !== currentUserId) {
          return false;
        }
        if (professionalFilter && session.professionalId !== professionalFilter) {
          return false;
        }
        if (statusFilter && session.status !== statusFilter) {
          return false;
        }
        return true;
      }),
    [sessions, currentUserRole, currentUserId, professionalFilter, statusFilter],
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
          (session) => extractLocalCivilDate(session.startsAt, session.timeZone) === selectedDate,
        )
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    [authorizedSessions, selectedDate],
  );

  const activeSession = useMemo(
    () => authorizedSessions.find((s) => s.id === activeSessionId) || null,
    [authorizedSessions, activeSessionId],
  );

  const moveWeek = (daysDelta: number) => {
    const next = addDays(parseCivilDate(selectedDate), daysDelta);
    onChangeDate(toIsoDate(next));
  };

  const goToday = () => {
    const now = new Date();
    const target = now.getDay() === 0 || now.getDay() === 6 ? getMonday(now) : now;
    onChangeDate(toIsoDate(target));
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
              setEditingSession(null);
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
          caption="ativos nesta semana"
          icon="▦"
        />
        <StatCard
          label="Realizados"
          value={weekSessions.filter((s) => s.status === 'COMPLETED').length}
          caption="sessões concluídas"
          icon="✓"
        />
        <StatCard
          label="Faltas"
          value={weekSessions.filter((s) => s.status === 'MISSED').length}
          caption="nesta semana"
          icon="◷"
        />
        <StatCard
          label="Cancelados"
          value={weekSessions.filter((s) => s.status === 'CANCELLED').length}
          caption="histórico preservado"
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
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">Todos os status</option>
                <option value="CONFIRMED">Confirmado</option>
                <option value="COMPLETED">Realizado</option>
                <option value="MISSED">Faltou</option>
                <option value="CANCELLED">Desmarcado</option>
              </select>
              {currentUserRole === 'ADMIN' && (
                <select
                  aria-label="Filtrar por profissional"
                  className="pro-filter-select"
                  value={professionalFilter}
                  onChange={(e) => onChangeProfessionalFilter(e.target.value)}
                >
                  <option value="">Todas as profissionais</option>
                  {professionals.map((pro) => (
                    <option key={pro.id} value={pro.id}>
                      {pro.name}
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
                {formatShortDate(weekDates[0])} — {formatShortDate(weekDates[4])}
              </span>
              <button
                type="button"
                onClick={() => moveWeek(7)}
                aria-label="Próxima semana"
              >
                ›
              </button>
              <button type="button" onClick={goToday} title="Hoje">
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
            onSelectSession={(s) => setActiveSessionId(s.id)}
          />

          <MobileDayAgenda
            weekDates={weekDates}
            selectedDate={selectedDate}
            onSelectDate={onChangeDate}
            daySessions={daySessions}
            getPatientName={getPatientName}
            getProfessionalName={getProfessionalName}
            onSelectSession={(s) => setActiveSessionId(s.id)}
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
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) onChangeDate(e.target.value);
              }}
            />
          </div>

          <div className="panel mini-panel">
            <h3>Atendimentos do dia</h3>
            <p>
              {formatHumanDate(selectedDate)} · {daySessions.length} registro(s)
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
                    onClick={() => setActiveSessionId(session.id)}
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
          initialSession={editingSession}
          defaultDate={selectedDate}
          patients={patients}
          professionals={professionals}
          currentUserId={currentUserId}
          currentUserRole={currentUserRole}
          onClose={() => {
            setFormOpen(false);
            setEditingSession(null);
          }}
          onSubmit={async (payload) => {
            await onCreateOrReschedule(payload);
            setFormOpen(false);
            setEditingSession(null);
          }}
        />
      )}

      {activeSession && (
        <SessionDetailModal
          session={activeSession}
          patientName={getPatientName(activeSession.patientId)}
          professionalName={getProfessionalName(activeSession.professionalId)}
          statusUpdatedByName={
            activeSession.statusUpdatedById
              ? getProfessionalName(activeSession.statusUpdatedById)
              : null
          }
          currentUserId={currentUserId}
          currentUserRole={currentUserRole}
          canModify={
            currentUserRole === 'ADMIN' || activeSession.professionalId === currentUserId
          }
          onLoadStatusHistory={onLoadStatusHistory}
          onClose={() => setActiveSessionId(null)}
          onEditSchedule={(session) => {
            setActiveSessionId(null);
            setEditingSession(session);
            setFormOpen(true);
          }}
          onUpdateStatus={async (sessionId, nextStatus, scope) => {
            await onUpdateStatus(sessionId, nextStatus, scope);
            setActiveSessionId(null);
          }}
          onCancelSession={async (sessionId, scope) => {
            await onCancelSession(sessionId, scope);
            setActiveSessionId(null);
          }}
        />
      )}
    </>
  );
}
